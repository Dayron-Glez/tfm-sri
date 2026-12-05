// Del `DataSource` a los datos de cada unidad de una regla (D-85). El dataset se
// carga una vez por edificio y ventana: la causa de un hueco depende de las
// demás series y de los cortes de luz, que no estarían si se cargaran solo las
// de una unidad. Cada unidad es después una vista pura sobre ese dataset.
import { expectedSeries, usableIntervalSeconds } from '@sri/collector';
import {
  WHOLE_BUILDING,
  type DatasetThresholds,
  type DiaryEntry,
  type IngestSettings,
  type Maps,
  type Origin,
  type Profile,
  type Timestamp,
} from '@sri/shared';
import type { RuleUnit } from '../applicability.ts';
import type { Capability } from '../capabilities.ts';
import { buildDataset, type Dataset, type DatasetSeries } from '../dataset/dataset.ts';
import type { RawSeries } from '../dataset/gaps.ts';
import { pointInScope, type DataSource, type PointScope, type StoredPoint } from './datasource.ts';

/** `buildDataset` saca los cortes de luz de `load_power` (D-13): se carga aunque ninguna regla la pida. */
const POWER_CUT_CAPABILITY: Capability = { installationType: 'pv_inverter', metric: 'load_power', scope: 'building' };

export interface LoadDatasetInput {
  building: string;
  timeZone: string;
  from: Timestamp;
  to: Timestamp;
  /** Las de las reglas que se van a evaluar. */
  capabilities: readonly Capability[];
  /** Intervalo máximo esperado de cada serie, con clave `instalación/métrica` (`seriesIntervals`). */
  maxIntervalSeconds: ReadonlyMap<string, number>;
  thresholds: DatasetThresholds;
  ingest: Pick<IngestSettings, 'gapTolerance' | 'maxRecoverySeconds'>;
  diary?: readonly DiaryEntry[];
}

/**
 * El intervalo máximo esperado de cada serie del perfil, que sale de los mapas.
 * Con respaldo por ficheros, el de la exportación: donde faltó la fuente en
 * directo, la serie llega rellenada a ese paso y no es un hueco (D-97).
 */
export function seriesIntervals(profile: Profile, maps: Maps): Map<string, number> {
  return new Map(
    expectedSeries(profile, maps).map((item) => [
      `${item.installation.id}/${item.metric}`,
      usableIntervalSeconds(item),
    ]),
  );
}

/**
 * Las series del edificio que cumplen alguna de las capacidades, cada una una
 * sola vez. Un punto que ya no está en el perfil no tiene intervalo esperado, y
 * sin él no se pueden buscar sus huecos: se deja fuera.
 */
export async function loadDataset(source: DataSource, input: LoadDatasetInput): Promise<Dataset> {
  const points = new Map<number, StoredPoint>();
  for (const capability of [...input.capabilities, POWER_CUT_CAPABILITY]) {
    for (const point of await source.findPoints(input.building, capability)) points.set(point.id, point);
  }
  const series: RawSeries[] = [];
  for (const point of points.values()) {
    const maxIntervalSeconds = input.maxIntervalSeconds.get(`${point.installation}/${point.metric}`);
    if (maxIntervalSeconds === undefined) continue;
    const { samples } = await source.getSeries(point, input.from, input.to);
    series.push({ point, samples, maxIntervalSeconds });
  }
  return buildDataset({
    building: input.building,
    timeZone: input.timeZone,
    from: input.from,
    to: input.to,
    series,
    stateChanges: await source.getSourceStates(input.building, input.from, input.to),
    thresholds: input.thresholds,
    ingest: input.ingest,
    diary: input.diary,
  });
}

/**
 * Las series de una unidad para cada capacidad de la regla, en el mismo orden.
 * Una unidad que se puede evaluar con datos medidos solo usa series medidas, y
 * una simulada solo simuladas: no se mezclan si no hace falta (D-28).
 */
export function unitSeries(dataset: Dataset, capabilities: readonly Capability[], unit: RuleUnit): DatasetSeries[][] {
  const scope: PointScope | undefined =
    unit.id === WHOLE_BUILDING ? undefined : { zones: unit.zones, equipment: unit.equipment };
  const origins: readonly Origin[] = unit.origin === 'mixed' ? ['measured', 'simulated'] : [unit.origin];
  return capabilities.map((capability) =>
    dataset.series.filter(
      (series) => origins.includes(series.point.origin) && pointInScope(series.point, capability, scope),
    ),
  );
}
