// Lectura de series (PLAN §9.1): el motor pide los puntos por capacidad, nunca
// por nombre de dispositivo ni de zona, y lee sus series. La única
// implementación es `CollectorSource`, sobre TimescaleDB: el motor nunca lee de
// un broker ni de una plataforma (D-44).
import type { StateChange } from '@sri/collector';
import { isHvac, type Timestamp } from '@sri/shared';
import { asList, type Capability } from '../capabilities.ts';
import type { SeriesPoint } from '../dataset/gaps.ts';
import type { Sample } from '../dataset/resample.ts';

/** Un punto de `points`: una instalación, una métrica y un origen (D-28). */
export interface StoredPoint extends SeriesPoint {
  id: number;
  unit: string;
}

export interface StoredSeries {
  /** Con su `origin`, que viaja hasta los resultados. */
  point: StoredPoint;
  /**
   * Ordenadas. La primera puede ser anterior a la ventana: el último valor
   * antes de `from`, para que el remuestreo conozca el valor inicial.
   */
  samples: Sample[];
}

/**
 * Dónde se buscan los puntos de una capacidad con ámbito `zone` o
 * `served_zones`: una unidad de la aplicabilidad. `serves` está en el perfil y
 * no en la base de datos, así que la unidad dice qué zonas cuentan.
 */
export interface PointScope {
  /** La zona, o las que sirve el equipo. */
  zones: readonly string[];
  /** Con `served_zones`: el equipo de climatización. Sus series solo cuentan para él (D-02). */
  equipment?: string;
}

export interface DataSource {
  /** Los puntos del edificio que cumplen la capacidad (tipo y métrica, con sus alternativas), de cualquier origen. */
  findPoints(building: string, capability: Capability, scope?: PointScope): Promise<StoredPoint[]>;
  /** Las muestras de `[from, to)`, más la última anterior a `from`. */
  getSeries(point: StoredPoint, from: Timestamp, to: Timestamp): Promise<StoredSeries>;
  /** Los cambios de estado de cada instalación (D-70) hasta `to`, desde el vigente en `from`. */
  getSourceStates(building: string, from: Timestamp, to: Timestamp): Promise<Map<string, StateChange[]>>;
}

/**
 * Si un punto cumple la capacidad en su ámbito. Sin `scope`, o con ámbito
 * `building`, vale cualquier zona del edificio.
 */
export function pointInScope(point: SeriesPoint, capability: Capability, scope?: PointScope): boolean {
  if (!asList(capability.installationType).includes(point.installationType)) return false;
  if (!asList(capability.metric).includes(point.metric)) return false;
  if (capability.scope === 'building' || !scope) return true;
  if (scope.equipment !== undefined && isHvac(point.installationType)) return point.installation === scope.equipment;
  return scope.zones.includes(point.zone);
}
