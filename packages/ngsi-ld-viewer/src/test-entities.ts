// Entidades como las devuelve Orion-LD a una consulta con el contexto del Smart
// Data Model en `Link`: sus atributos, con el nombre corto; los propios de quien
// publica, con su IRI completo.
import type { NgsiEntity } from './network.ts';

const OWN = 'https://example.org/vocabulario#';

const property = (value: unknown, extra: Record<string, unknown> = {}) => ({ type: 'Property', value, ...extra });
const relationship = (object: string) => ({ type: 'Relationship', object });

export const buildings: NgsiEntity[] = [
  {
    id: 'urn:ngsi-ld:Building:piso',
    type: 'Building',
    category: property(['residential']),
    name: property('Piso de <Madrid>'),
    location: { type: 'GeoProperty', value: { type: 'Point', coordinates: [-3.7, 40.42] } },
  },
  {
    id: 'urn:ngsi-ld:Building:casa',
    type: 'Building',
    category: property(['residential']),
    location: { type: 'GeoProperty', value: { type: 'Point', coordinates: [-5.98, 37.39] } },
  },
];

export const devices: NgsiEntity[] = [
  {
    id: 'urn:ngsi-ld:Device:piso:living_room_environment',
    type: 'Device',
    controlledAsset: relationship('urn:ngsi-ld:Building:piso'),
    controlledProperty: property(['temperature', 'contact']),
    [`${OWN}installationType`]: property('environment_sensor'),
    [`${OWN}origin`]: property('simulated'),
    [`${OWN}refZone`]: relationship('urn:ngsi-ld:Zone:piso:living_room'),
    temperature: property(21.34, { observedAt: '2026-12-15T10:00:00.000Z', unitCode: 'CEL' }),
    [`${OWN}contact`]: property(0, { observedAt: '2026-12-15T10:00:05.000Z' }),
  },
  {
    id: 'urn:ngsi-ld:Device:piso:weather',
    type: 'Device',
    controlledAsset: relationship('urn:ngsi-ld:Building:piso'),
    [`${OWN}installationType`]: property('weather_service'),
    [`${OWN}origin`]: property('simulated'),
  },
  {
    id: 'urn:ngsi-ld:Device:casa:inverter',
    type: 'Device',
    controlledAsset: relationship('urn:ngsi-ld:Building:casa'),
    [`${OWN}installationType`]: property('pv_inverter'),
    [`${OWN}origin`]: property('measured'),
    [`${OWN}pv_power`]: property(1200, { observedAt: '2026-12-15T09:59:00.000Z', unitCode: 'WTT' }),
    [`${OWN}grid_export_energy`]: property(3.2, { observedAt: '2026-12-15T09:59:00.000Z', unitCode: 'KWH' }),
    [`${OWN}energy`]: property(0.024, { observedAt: '2026-12-15T09:59:00.000Z', unitCode: 'KWH' }),
  },
];

export const indicators: NgsiEntity[] = [
  {
    id: 'urn:ngsi-ld:KeyPerformanceIndicator:piso:sri:sim',
    type: 'KeyPerformanceIndicator',
    kpiValue: property(16.08),
    calculationPeriod: property({ from: '2026-12-08', to: '2026-12-15' }),
    [`${OWN}simulation`]: property(true),
    [`${OWN}refBuilding`]: relationship('urn:ngsi-ld:Building:piso'),
  },
  {
    id: 'urn:ngsi-ld:KeyPerformanceIndicator:casa:sri:sim',
    type: 'KeyPerformanceIndicator',
    kpiValue: property(30),
    [`${OWN}simulation`]: property(true),
    [`${OWN}refBuilding`]: relationship('urn:ngsi-ld:Building:casa'),
  },
  {
    id: 'urn:ngsi-ld:KeyPerformanceIndicator:casa:sri',
    type: 'KeyPerformanceIndicator',
    calculationPeriod: property({ from: '2026-12-08', to: '2026-12-15' }),
    [`${OWN}simulation`]: property(false),
    [`${OWN}refBuilding`]: relationship('urn:ngsi-ld:Building:casa'),
  },
];

/**
 * Como las devuelve la API temporal NGSI-LD (`/temporal/entities`): cada
 * atributo, la lista de sus instancias; con una sola, compactada a un objeto.
 */
export const temporalDevices: NgsiEntity[] = [
  {
    id: 'urn:ngsi-ld:Device:piso:living_room_environment',
    type: 'Device',
    temperature: [
      property(21.34, { observedAt: '2026-12-15T10:00:00.000Z', unitCode: 'CEL' }),
      property(20.5, { observedAt: '2026-12-15T09:40:00.000Z', unitCode: 'CEL' }),
      property(21, { observedAt: '2026-12-15T09:50:00.000Z', unitCode: 'CEL' }),
    ],
    [`${OWN}contact`]: property(false, { observedAt: '2026-12-15T10:00:05.000Z' }),
  },
  {
    id: 'urn:ngsi-ld:Device:casa:inverter',
    type: 'Device',
    [`${OWN}pv_power`]: [
      property(1100, { observedAt: '2026-12-15T09:58:00.000Z', unitCode: 'WTT' }),
      property(1200, { observedAt: '2026-12-15T09:59:00.000Z', unitCode: 'WTT' }),
    ],
    [`${OWN}grid_export_energy`]: [property('n/d', { observedAt: '2026-12-15T09:59:00.000Z' })],
  },
];
