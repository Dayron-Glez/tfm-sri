// Modelo canónico (PLAN.md §8.1). Cada lista `as const` da a la vez el tipo y
// el esquema zod: sin `enum` de TypeScript (D-29).
import { z } from 'zod';

export const INSTALLATION_TYPES = [
  'environment_sensor',
  'heating_emitter',
  'split_ac',
  'ducted_ac',
  'heat_pump',
  'dhw_heater',
  'ventilation_unit',
  'lighting_circuit',
  'pv_inverter',
  'battery',
  'ev_charger',
  'circuit_meter',
  'weather_service',
  'grid_tariff',
] as const;
export const InstallationTypeSchema = z.enum(INSTALLATION_TYPES);
export type InstallationType = z.infer<typeof InstallationTypeSchema>;

/** Deben declarar las zonas que sirven (`serves`, D-02). */
export const HVAC_INSTALLATION_TYPES = [
  'heating_emitter',
  'split_ac',
  'ducted_ac',
  'heat_pump',
] as const satisfies readonly InstallationType[];

export function isHvac(type: InstallationType): boolean {
  return (HVAC_INSTALLATION_TYPES as readonly InstallationType[]).includes(type);
}

export const METRICS = [
  'temperature',
  'humidity',
  'co2',
  'illuminance',
  'occupancy',
  'contact',
  'power',
  'energy',
  'state',
  'brightness',
  'setpoint',
  'supply_temp',
  'return_temp',
  'mode',
  'pv_power',
  'grid_power',
  'load_power',
  'grid_import_energy',
  'grid_export_energy',
  'battery_soc',
  'battery_power',
  'solar_radiation',
  'price',
] as const;
export const MetricSchema = z.enum(METRICS);
export type Metric = z.infer<typeof MetricSchema>;

/**
 * Unidad canónica de cada métrica: los mapas convierten a ella y el motor nunca
 * convierte unidades (D-37). Convenios de las métricas 0/1:
 * `contact` 1 = ventana cerrada (como Zigbee2MQTT); `grid_power` positivo = importación;
 * `battery_power` positivo = carga (D-46). `energy`, `grid_import_energy` y
 * `grid_export_energy` son contadores acumulados: la energía de un intervalo es una resta.
 */
export const METRIC_UNITS = {
  temperature: '°C',
  humidity: '%',
  co2: 'ppm',
  illuminance: 'lx',
  occupancy: '',
  contact: '',
  power: 'W',
  energy: 'kWh',
  state: '',
  brightness: '%',
  setpoint: '°C',
  supply_temp: '°C',
  return_temp: '°C',
  mode: '',
  pv_power: 'W',
  grid_power: 'W',
  load_power: 'W',
  grid_import_energy: 'kWh',
  grid_export_energy: 'kWh',
  battery_soc: '%',
  battery_power: 'W',
  solar_radiation: 'W/m²',
  price: '€/kWh',
} as const satisfies Record<Metric, string>;

/**
 * Cómo se remuestrea cada métrica (D-75). Los sensores envían al cambiar o con
 * un latido, así que entre dos lecturas vale la anterior:
 * - `continuous`: media ponderada en el tiempo;
 * - `step`: estados, consignas y precios; vale el último valor del intervalo;
 * - `counter`: contador acumulado; el valor del intervalo es la resta.
 */
export const METRIC_KINDS = ['continuous', 'step', 'counter'] as const;
export type MetricKind = (typeof METRIC_KINDS)[number];

export const METRIC_KIND = {
  temperature: 'continuous',
  humidity: 'continuous',
  co2: 'continuous',
  illuminance: 'continuous',
  occupancy: 'step',
  contact: 'step',
  power: 'continuous',
  energy: 'counter',
  state: 'step',
  brightness: 'step',
  setpoint: 'step',
  supply_temp: 'continuous',
  return_temp: 'continuous',
  mode: 'step',
  pv_power: 'continuous',
  grid_power: 'continuous',
  load_power: 'continuous',
  grid_import_energy: 'counter',
  grid_export_energy: 'counter',
  battery_soc: 'continuous',
  battery_power: 'continuous',
  solar_radiation: 'continuous',
  price: 'step',
} as const satisfies Record<Metric, MetricKind>;

/**
 * En la evidencia por días, una métrica de estado se resume en las horas en que
 * está activa (D-96). Pensado para estados binarios: activa es el valor 1 (desde
 * 0,5), salvo en `contact`, cuyo 1 es la ventana cerrada; ahí cuenta el tiempo
 * abierta (D-104).
 */
const ACTIVE_WHEN_ZERO: ReadonlySet<Metric> = new Set<Metric>(['contact']);

export function isStepActive(metric: Metric, value: number): boolean {
  const isOne = value >= 0.5;
  return ACTIVE_WHEN_ZERO.has(metric) ? !isOne : isOne;
}

export const ORIGINS = ['measured', 'simulated'] as const;
export const OriginSchema = z.enum(ORIGINS);
export type Origin = z.infer<typeof OriginSchema>;

export const QUALITIES = ['ok', 'suspect'] as const;
export const QualitySchema = z.enum(QUALITIES);
export type Quality = z.infer<typeof QualitySchema>;

export const WHOLE_BUILDING = '*';

const IdSchema = z.string().min(1);

export const ReadingSchema = z
  .object({
    ts: z.iso.datetime(),
    building: IdSchema,
    zone: IdSchema,
    installation: IdSchema,
    installationType: InstallationTypeSchema,
    metric: MetricSchema,
    value: z.number().finite(),
    unit: z.string(),
    origin: OriginSchema,
    quality: QualitySchema.optional(),
  })
  .strict()
  .refine((reading) => reading.unit === METRIC_UNITS[reading.metric], {
    message: 'La unidad no es la canónica de la métrica',
    path: ['unit'],
  });
export type Reading = z.infer<typeof ReadingSchema>;

export function canonicalTopic(reading: Pick<Reading, 'building' | 'zone' | 'installation' | 'metric'>): string {
  return `sri/${reading.building}/${reading.zone}/${reading.installation}/${reading.metric}`;
}
