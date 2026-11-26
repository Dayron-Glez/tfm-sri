// Capacidades que necesita cada una de las 8 reglas (PLAN §3.2 y §9.2): tipo de
// instalación + métrica + ámbito, nunca nombres de dispositivo ni de zona. Las
// usan `applicability` (fase 3) y las reglas (fase 4).
import { HVAC_INSTALLATION_TYPES, type InstallationType, type Metric } from '@sri/shared';

export const CAPABILITY_SCOPES = ['zone', 'building', 'served_zones'] as const;
export type CapabilityScope = (typeof CAPABILITY_SCOPES)[number];

export interface Capability {
  /** Alternativas: basta una. */
  installationType: InstallationType | readonly InstallationType[];
  /** Alternativas: basta una. */
  metric: Metric | readonly Metric[];
  /**
   * - `building`: en cualquier parte del edificio.
   * - `zone`: en una misma zona interior, junto con las demás capacidades `zone` de la regla.
   * - `served_zones`: en las zonas que sirve un mismo equipo de climatización (`serves`, D-02).
   *   Las series de un equipo de climatización solo cuentan para él mismo.
   */
  scope: CapabilityScope;
  /** Con `served_zones`: en cuántas zonas servidas distintas tiene que estar (1 por defecto). */
  minZones?: number;
  /** La regla la usa si está, pero no la necesita. */
  optional?: boolean;
}

export const RULE_CAPABILITIES = {
  // Solo compara zonas servidas por el mismo equipo.
  'H-1a': [{ installationType: 'environment_sensor', metric: 'temperature', scope: 'served_zones', minZones: 2 }],
  // Arranques del propio equipo; si no los da, la temperatura de las zonas que sirve.
  'MC-3': [
    {
      installationType: [...HVAC_INSTALLATION_TYPES, 'environment_sensor'],
      metric: ['power', 'state', 'temperature'],
      scope: 'served_zones',
    },
  ],
  'V-1a': [
    { installationType: 'environment_sensor', metric: 'co2', scope: 'zone' },
    { installationType: 'environment_sensor', metric: 'occupancy', scope: 'zone' },
  ],
  // La luz encendida sale del circuito o, si no, de la iluminancia.
  'L-1a': [
    { installationType: 'environment_sensor', metric: 'occupancy', scope: 'zone' },
    {
      installationType: ['lighting_circuit', 'environment_sensor'],
      metric: ['state', 'power', 'illuminance'],
      scope: 'zone',
    },
  ],
  'L-2': [
    { installationType: 'environment_sensor', metric: 'illuminance', scope: 'zone' },
    {
      installationType: ['weather_service', 'pv_inverter'],
      metric: ['solar_radiation', 'pv_power'],
      scope: 'building',
    },
    // La iluminancia que interesa es la de la zona ocupada.
    { installationType: 'environment_sensor', metric: 'occupancy', scope: 'zone', optional: true },
  ],
  'DE-2': [
    { installationType: 'environment_sensor', metric: 'contact', scope: 'served_zones' },
    { installationType: HVAC_INSTALLATION_TYPES, metric: ['power', 'state'], scope: 'served_zones' },
  ],
  // Cargar con excedente y descargar sin sol: hace falta saber cuándo sobra la FV.
  'E-3': [
    { installationType: 'battery', metric: 'battery_soc', scope: 'building' },
    { installationType: 'battery', metric: 'battery_power', scope: 'building' },
    { installationType: 'pv_inverter', metric: ['pv_power', 'grid_power'], scope: 'building' },
  ],
  'E-4': [
    { installationType: 'pv_inverter', metric: 'pv_power', scope: 'building' },
    { installationType: 'pv_inverter', metric: 'grid_power', scope: 'building' },
    { installationType: 'pv_inverter', metric: 'load_power', scope: 'building' },
    // Las cargas desplazables medidas, si las hay.
    { installationType: 'circuit_meter', metric: 'power', scope: 'building', optional: true },
  ],
} as const satisfies Record<string, readonly Capability[]>;

export type RuleServiceId = keyof typeof RULE_CAPABILITIES;

export function ruleCapabilities(serviceId: string): readonly Capability[] | undefined {
  return Object.hasOwn(RULE_CAPABILITIES, serviceId) ? RULE_CAPABILITIES[serviceId as RuleServiceId] : undefined;
}

export const asList = <Item>(value: Item | readonly Item[]): readonly Item[] =>
  Array.isArray(value) ? (value as readonly Item[]) : [value as Item];
