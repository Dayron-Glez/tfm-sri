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
import type { InstallationType, Metric, ZoneUse } from '@sri/shared';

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

/** El uso de una zona (modelo del perfil), para nombrar lugares: «Salón · planta baja». */
export const ZONE_USE_LABELS: Record<ZoneUse, string> = {
  living: 'Salón',
  kitchen: 'Cocina',
  bedroom: 'Dormitorio',
  bathroom: 'Baño',
  office: 'Despacho',
  other: 'Estancia',
};

/** El tipo de una instalación (modelo canónico): «Emisor de calor · Baño, planta 2». */
export const INSTALLATION_TYPE_LABELS: Record<InstallationType, string> = {
  environment_sensor: 'Sensor ambiental',
  heating_emitter: 'Emisor de calor',
  split_ac: 'Split',
  ducted_ac: 'Aire por conductos',
  heat_pump: 'Bomba de calor',
  dhw_heater: 'Agua caliente',
  ventilation_unit: 'Ventilación',
  lighting_circuit: 'Iluminación',
  pv_inverter: 'Inversor fotovoltaico',
  battery: 'Batería',
  ev_charger: 'Cargador del coche',
  circuit_meter: 'Medidor de circuito',
  weather_service: 'Meteorología',
  grid_tariff: 'Tarifa eléctrica',
};

/** 0 → «planta baja», 2 → «planta 2», −1 → «sótano 1». */
export function floorLabel(floor: number): string {
  if (floor === 0) return 'planta baja';
  return floor > 0 ? `planta ${floor}` : `sótano ${-floor}`;
}

/** El nombre de cada métrica del modelo canónico, para títulos de gráficas. */
export const METRIC_LABELS: Record<Metric, string> = {
  temperature: 'Temperatura',
  humidity: 'Humedad',
  co2: 'CO₂',
  illuminance: 'Iluminancia',
  occupancy: 'Ocupación',
  contact: 'Ventana',
  power: 'Potencia',
  energy: 'Energía',
  state: 'Encendido',
  brightness: 'Brillo',
  setpoint: 'Consigna',
  supply_temp: 'Temperatura de impulsión',
  return_temp: 'Temperatura de retorno',
  mode: 'Modo',
  pv_power: 'Producción fotovoltaica',
  grid_power: 'Potencia de red',
  load_power: 'Consumo',
  grid_import_energy: 'Energía importada',
  grid_export_energy: 'Energía exportada',
  battery_soc: 'Carga de la batería',
  battery_power: 'Potencia de la batería',
  solar_radiation: 'Radiación solar',
  price: 'Precio de la electricidad',
};

/**
 * Qué cuenta una serie de horas activas según su métrica: el motor cuenta las
 * de valor 1, salvo en `contact`, donde cuenta las de ventana abierta (D-104).
 * Siempre horas al día, nunca a qué horas.
 */
const HOURS_ACTIVE_LABELS: Partial<Record<Metric, string>> = {
  occupancy: 'Horas al día con la zona ocupada',
  contact: 'Horas al día con la ventana abierta',
  state: 'Horas al día encendido',
};

/**
 * El título y el metadato de una serie por días: «Temperatura» con «media
 * diaria · °C»; «Horas al día con la zona ocupada» con «total del día · h».
 */
export function dailyHeading(aggregate: DailyAggregate, unit: string, metric: Metric): { title: string; meta: string } {
  switch (aggregate) {
    case 'mean':
      return { title: METRIC_LABELS[metric], meta: `media diaria · ${unit}` };
    case 'hours_active':
      return { title: HOURS_ACTIVE_LABELS[metric] ?? 'Horas al día con valor 1', meta: 'total del día · h' };
    case 'daily_increase':
      return { title: METRIC_LABELS[metric], meta: `total del día · ${unit}` };
  }
}

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-ES', { ...options, timeZone: 'UTC' });
const SHORT_DAY = dayFormat({ day: 'numeric', month: 'short' });
const LONG_DAY = dayFormat({ weekday: 'long', day: 'numeric', month: 'short' });

/** Un día «AAAA-MM-DD» como fecha sin hora: en UTC, para que no se mueva con la zona del navegador. */
const asDay = (date: string) => new Date(`${date}T00:00:00Z`);

/** «2026-11-30» → «30 nov», para los ejes. */
export function formatDayShort(date: string): string {
  return SHORT_DAY.format(asDay(date)).replace('.', '');
}

/** «2026-11-30» → «lunes 30 nov», para los tooltips y las tablas. */
export function formatDayLong(date: string): string {
  return LONG_DAY.format(asDay(date)).replace(',', '').replace('.', '');
}

/** «Del 7/12/2026 al 14/12/2026 (sin incluirlo), 7 días.» */
export function windowLabel(window: { from: string; to: string; days: number }): string {
  return `Del ${formatDate(window.from)} al ${formatDate(window.to)} (sin incluirlo), ${formatDays(window.days)}.`;
}

/** «1 día», «7 días»; con `simulated`, «1 día simulado», «7 días simulados». */
export function formatDays(days: number, simulated = false): string {
  const one = days === 1;
  return `${days} ${one ? 'día' : 'días'}${simulated ? (one ? ' simulado' : ' simulados') : ''}`;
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

/**
 * La ventana en corto, con el último día incluido: «29 nov – 5 dic»; dentro
 * del mismo mes, «1 – 7 nov». `to` es el día siguiente al último.
 */
export function shortPeriodLabel({ from, to }: { from: string; to: string }): string {
  const last = addDays(to, -1);
  if (last === from) return formatDayShort(from);
  const sameMonth = from.slice(0, 7) === last.slice(0, 7);
  return `${sameMonth ? Number(from.slice(8)) : formatDayShort(from)} – ${formatDayShort(last)}`;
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

/**
 * Un día con menos de esto de datos es un hueco y no se dibuja: su media saldría
 * de unas pocas horas, y una suma tan corta parecería un cero.
 */
export const EMPTY_DAY_COVERAGE = 0.5;
