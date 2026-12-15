// El modelo canónico como entidades NGSI-LD (docs/interoperabilidad-ngsi-ld.md,
// apartado 1): Smart Data Models donde existen y el `@context` propio donde no.
// Funciones puras: el exportador solo las envía al broker.
import type { EstimateResponse } from '@sri/shared/api';
import { WHOLE_BUILDING, type Metric, type Profile, type Reading } from '@sri/shared';

const BUILDING_CONTEXT = 'https://raw.githubusercontent.com/smart-data-models/dataModel.Building/master/context.jsonld';
const DEVICE_CONTEXT = 'https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld';
const KPI_CONTEXT =
  'https://raw.githubusercontent.com/smart-data-models/dataModel.KeyPerformanceIndicator/master/context.jsonld';

/** Unidad canónica → código UN/CEFACT, como pide `DeviceMeasurement.unit`. */
const UNIT_CODES: Record<string, string> = {
  '°C': 'CEL',
  '%': 'P1',
  ppm: '59',
  lx: 'LUX',
  W: 'WTT',
  kWh: 'KWH',
  'W/m²': 'D54',
};

/** Unidades sin código UN/CEFACT: van como texto. */
const UNIT_TEXTS: Record<string, string> = { '€/kWh': 'EUR/kWh' };

/** Dos decimales (~1 km): la ubicación sale aproximada aunque el perfil sea más preciso. */
const approximate = (degrees: number) => Math.round(degrees * 100) / 100;

export interface Entity {
  id: string;
  type: string;
  '@context': unknown[];
  [attribute: string]: unknown;
}

const property = (value: unknown) => ({ type: 'Property', value });
const relationship = (object: string | string[]) => ({ type: 'Relationship', object });

export const buildingId = (building: string) => `urn:ngsi-ld:Building:${building}`;
export const zoneId = (building: string, zone: string) => `urn:ngsi-ld:Zone:${building}:${zone}`;
export const deviceId = (building: string, installation: string) => `urn:ngsi-ld:Device:${building}:${installation}`;
/** La de la base de simulación es otra entidad: nunca pisa la estimación real (D-28). */
export const kpiId = (building: string, database: string = 'sri_real') =>
  `urn:ngsi-ld:KeyPerformanceIndicator:${building}:sri${database === 'sri_sim' ? ':sim' : ''}`;

/**
 * El edificio, sus zonas y sus instalaciones, sin medidas. `metricsByInstallation`
 * son las métricas que da cada una (`controlledProperty`), ya sin las excluidas.
 * En `sri_sim` lo simulado lo marca la base, no el perfil: un backfill conserva
 * el `origin` del perfil, así que allí todas las instalaciones salen simuladas.
 */
export function staticEntities(
  profile: Profile,
  metricsByInstallation: ReadonlyMap<string, readonly Metric[]>,
  ownContext: Record<string, unknown>,
  database: 'sri_real' | 'sri_sim' = 'sri_real',
): Entity[] {
  const { building } = profile;
  const entities: Entity[] = [
    {
      id: buildingId(building),
      type: 'Building',
      '@context': [BUILDING_CONTEXT, ownContext],
      // Cualquier perfil: el sistema solo usa las ponderaciones residenciales.
      category: property(['residential']),
      // El nombre legible del perfil (D-108), para que un lector no tenga que enseñar el id.
      ...(profile.name === undefined ? {} : { name: property(profile.name) }),
      // La ubicación aproximada del perfil; nunca la dirección exacta (D-25).
      location: {
        type: 'GeoProperty',
        value: { type: 'Point', coordinates: [approximate(profile.location.lon), approximate(profile.location.lat)] },
      },
    },
  ];
  for (const zone of profile.zones) {
    entities.push({
      id: zoneId(building, zone.id),
      type: 'Zone',
      '@context': [ownContext],
      kind: property(zone.kind),
      ...(zone.floor === undefined ? {} : { floor: property(zone.floor) }),
      ...(zone.use === undefined ? {} : { use: property(zone.use) }),
      refBuilding: relationship(buildingId(building)),
    });
  }
  for (const installation of profile.installations) {
    entities.push({
      id: deviceId(building, installation.id),
      type: 'Device',
      '@context': [DEVICE_CONTEXT, ownContext],
      controlledProperty: property([...(metricsByInstallation.get(installation.id) ?? [])]),
      controlledAsset: relationship(buildingId(building)),
      installationType: property(installation.type),
      // `origin` viaja también aquí: lo simulado se distingue fuera del sistema.
      origin: property(database === 'sri_sim' ? 'simulated' : installation.origin),
      declarative: property('declarative' in installation ? installation.declarative : false),
      ...(installation.zone === WHOLE_BUILDING ? {} : { refZone: relationship(zoneId(building, installation.zone)) }),
      ...(installation.serves
        ? { servedZones: relationship(installation.serves.map((zone) => zoneId(building, zone))) }
        : {}),
    });
  }
  return entities;
}

/**
 * El último valor de cada métrica de cada instalación, como atributos de su
 * `Device`. Las métricas excluidas no salen (privacidad, D-25).
 */
export function deviceUpdates(
  readings: readonly Reading[],
  excluded: ReadonlySet<Metric>,
  ownContext: Record<string, unknown>,
): Entity[] {
  const latest = new Map<string, Reading>();
  for (const reading of readings) {
    if (excluded.has(reading.metric)) continue;
    const key = `${reading.building}|${reading.installation}|${reading.metric}`;
    const previous = latest.get(key);
    if (!previous || previous.ts <= reading.ts) latest.set(key, reading);
  }
  const byDevice = new Map<string, Entity>();
  for (const reading of latest.values()) {
    const id = deviceId(reading.building, reading.installation);
    let entity = byDevice.get(id);
    if (!entity) byDevice.set(id, (entity = { id, type: 'Device', '@context': [DEVICE_CONTEXT, ownContext] }));
    const unitCode = UNIT_CODES[reading.unit];
    const unitText = UNIT_TEXTS[reading.unit];
    entity[reading.metric] = {
      type: 'Property',
      value: reading.value,
      observedAt: reading.ts,
      ...(unitCode ? { unitCode } : {}),
      ...(unitText ? { unitText: property(unitText) } : {}),
      ...(reading.quality === 'suspect' ? { quality: property('suspect') } : {}),
    };
  }
  return [...byDevice.values()];
}

/**
 * La estimación del SRI como `KeyPerformanceIndicator`. Nunca un número
 * inventado (D-47): sin puntuación, sin `kpiValue`. Es siempre una estimación,
 * no un certificado.
 */
export function estimateEntity(
  building: string,
  estimate: EstimateResponse,
  ownContext: Record<string, unknown>,
): Entity {
  return {
    id: kpiId(building, estimate.database),
    type: 'KeyPerformanceIndicator',
    '@context': [KPI_CONTEXT, ownContext],
    process: property('Smart Readiness Indicator'),
    calculationMethod: property('automatic'),
    calculationPeriod: property({ from: estimate.from, to: estimate.to }),
    category: property(['quantitative']),
    ...(estimate.total === null ? {} : { kpiValue: property(estimate.total) }),
    estimateStatus: property(estimate.total === null ? 'not_scored' : 'estimate'),
    // Lo simulado se distingue también fuera del sistema (D-28).
    simulation: property(estimate.simulation),
    database: property(estimate.database),
    coverage: property(estimate.coverage),
    services: property(
      estimate.services.map((service) => ({
        serviceId: service.serviceId,
        status: service.status,
        levels: service.levels,
        usesSimulatedData: service.usesSimulatedData,
      })),
    ),
    refBuilding: relationship(buildingId(building)),
  };
}
