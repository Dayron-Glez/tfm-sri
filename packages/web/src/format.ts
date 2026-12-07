// Textos en castellano de lo que da la API (D-96: la API da datos, la web pone
// los textos). Funciones puras, con tests.
import type {
  ApiDatabase,
  Confidence,
  DailyAggregate,
  DataOriginView,
  ServiceApplicabilityView,
  ServiceStatus,
  SourceState,
} from '@sri/shared/api';

const numberFormat = (decimals: number) =>
  new Intl.NumberFormat('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: decimals });

/** «7,8 %»; un guion si no hay valor. */
export function formatPercent(value: number | null, decimals = 1): string {
  return value === null ? '—' : `${numberFormat(decimals).format(value)} %`;
}

/** Una parte (0-1) como porcentaje: 0,83 → «83 %». */
export function formatShare(share: number): string {
  return formatPercent(share * 100, 0);
}

export function formatNumber(value: number | null, decimals = 1): string {
  return value === null ? '—' : numberFormat(decimals).format(value);
}

/** «2026-12-07» → «7/12/2026». */
export function formatDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${Number(day)}/${Number(month)}/${year}`;
}

/** Un instante ISO en la hora local del edificio: «4/12/2026 11:40». */
export function formatDateTime(isoTimestamp: string, timeZone: string): string {
  return new Intl.DateTimeFormat('es-ES', {
    timeZone,
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(isoTimestamp));
}

/** Un nivel inferido: el número o «desconocido». */
export function formatLevel(level: number | 'desconocido'): string {
  return typeof level === 'number' ? String(level) : 'desconocido';
}

/** `*` es el edificio entero (una unidad de E-4, por ejemplo). */
export function placeLabel(unitId: string): string {
  return unitId === '*' ? 'edificio' : unitId;
}

export const DATABASE_LABELS: Record<ApiDatabase, string> = {
  sri_real: 'Vivienda (sri_real)',
  sri_sim: 'Simulación (sri_sim)',
};

export const ORIGIN_LABELS: Record<DataOriginView, string> = {
  measured: 'medidos',
  simulated: 'simulados',
  mixed: 'mixtos',
};

export const APPLICABILITY_LABELS: Record<ServiceApplicabilityView['state'], string> = {
  not_applicable: 'no aplica',
  not_present: 'no presente',
  absent_scored_zero: 'ausente (cuenta 0)',
  declarative: 'declarativo',
  rule: 'con regla',
  missing_data: 'faltan datos',
  inferable_no_rule: 'inferible sin regla',
  partial: 'parcial',
};

export const SERVICE_STATUS_LABELS: Record<ServiceStatus, string> = {
  inferred: 'inferido',
  declared: 'declarado',
  absent_scored_zero: 'ausente (nivel 0)',
  not_evaluable: 'no evaluable',
  excluded: 'fuera por el triaje',
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = { alta: 'alta', media: 'media', baja: 'baja' };

export const SOURCE_STATE_LABELS: Record<SourceState, string> = {
  reading: 'leyendo',
  'network-down': 'sin red',
  'device-down': 'el equipo no responde',
  'unknown-down': 'sin datos (causa desconocida)',
};

export const KEY_FUNCTIONALITY_LABELS: Record<string, string> = {
  energy_performance_operation: 'Rendimiento energético y funcionamiento',
  response_to_user_needs: 'Respuesta a las necesidades de los usuarios',
  energy_flexibility: 'Flexibilidad energética',
};

/** Qué es cada valor de una serie por días, con su unidad: «media diaria (°C)». */
export function dailyAggregateLabel(aggregate: DailyAggregate, unit: string): string {
  switch (aggregate) {
    case 'mean':
      return `media diaria (${unit})`;
    case 'hours_active':
      return 'horas al día con valor 1 (h)';
    case 'daily_increase':
      return `aumento diario (${unit})`;
  }
}

/** «Del 7/12/2026 al 14/12/2026 (sin incluirlo), 7 días.» */
export function windowLabel(window: { from: string; to: string; days: number }): string {
  return `Del ${formatDate(window.from)} al ${formatDate(window.to)} (sin incluirlo), ${window.days} días.`;
}

/** Suma días a una fecha «AAAA-MM-DD» (sin horas: no le afectan los cambios de hora). */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + days)).toISOString().slice(0, 10);
}

/**
 * El periodo elegido, con el último día incluido: «29/11/2026 – 5/12/2026».
 * `to` es el día siguiente al último, como lo pide la API.
 */
export function periodLabel({ from, to }: { from?: string | undefined; to?: string | undefined }): string {
  const last = to === undefined ? undefined : formatDate(addDays(to, -1));
  if (from !== undefined && last !== undefined) return `${formatDate(from)} – ${last}`;
  if (from !== undefined) return `Desde el ${formatDate(from)}`;
  if (last !== undefined) return `Hasta el ${last}`;
  return 'Últimos 7 días';
}

/** Segundos transcurridos como en un cronómetro: 37 → «0:37», 125 → «2:05». */
export function formatElapsed(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/**
 * Si algo se ve con la etiqueta «simulado»: en la base de simulación todo lo
 * es; en la real, solo lo que viene de instalaciones virtuales (D-28).
 */
export function isSimulated(databaseIsSimulation: boolean, origin: DataOriginView): boolean {
  return databaseIsSimulation || origin !== 'measured';
}

/** Un día con menos de esto de datos se marca como parcial en las gráficas. */
export const PARTIAL_DAY_COVERAGE = 0.9;
