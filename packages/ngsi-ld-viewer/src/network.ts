// Lo que el visor entiende de la red: entidades NGSI-LD de los Smart Data Models
// Building, Device y KeyPerformanceIndicator, y los atributos propios de quien
// las publica por su nombre corto. No conoce el sistema que las publica: solo lo
// que viaja por el broker (#250, D-127), y su evolución si el broker guarda el
// histórico (#254).
import { z } from 'zod';

const EntitySchema = z.object({ id: z.string(), type: z.string() }).catchall(z.unknown());
export const EntityListSchema = z.array(EntitySchema);
export type NgsiEntity = z.infer<typeof EntitySchema>;

const PropertySchema = z.object({
  type: z.literal('Property'),
  value: z.unknown(),
  observedAt: z.string().optional(),
  unitCode: z.string().optional(),
});
const RelationshipSchema = z.object({
  type: z.literal('Relationship'),
  object: z.union([z.string(), z.array(z.string())]),
});
const GeoPointSchema = z.object({
  type: z.literal('GeoProperty'),
  value: z.object({ type: z.literal('Point'), coordinates: z.tuple([z.number(), z.number()]) }),
});
const PeriodSchema = z.object({ from: z.string(), to: z.string() });

/**
 * Un atributo sin contexto conocido llega con su IRI completo
 * (`https://…/ngsi-ld#origin`): el visor se queda con lo que va tras `#` o `/`.
 */
export function shortName(key: string): string {
  const cut = Math.max(key.lastIndexOf('#'), key.lastIndexOf('/'));
  return cut === -1 ? key : key.slice(cut + 1);
}

/** Los atributos de una entidad, por su nombre corto. */
function attributes(entity: NgsiEntity): Map<string, unknown> {
  return new Map(Object.entries(entity).map(([key, value]) => [shortName(key), value]));
}

function propertyValue(attributesByName: Map<string, unknown>, name: string): unknown {
  const parsed = PropertySchema.safeParse(attributesByName.get(name));
  return parsed.success ? parsed.data.value : undefined;
}

function relationshipObject(attributesByName: Map<string, unknown>, name: string): string | undefined {
  const parsed = RelationshipSchema.safeParse(attributesByName.get(name));
  if (!parsed.success) return undefined;
  return typeof parsed.data.object === 'string' ? parsed.data.object : parsed.data.object[0];
}

/** El último tramo de un URN (`urn:ngsi-ld:Zone:edificio:salon` → `salon`). */
const lastSegment = (urn: string) => urn.slice(urn.lastIndexOf(':') + 1);

export interface HistoryPoint {
  at: string;
  value: number;
}

export interface Measurement {
  name: string;
  value: number | string | boolean;
  unitCode?: string;
  observedAt: string;
  /** Sus valores en el tiempo, del más antiguo al último, si hay al menos dos. */
  history?: HistoryPoint[];
}

export interface DeviceView {
  id: string;
  installation: string;
  installationType?: string;
  zone?: string;
  simulated: boolean;
  measurements: Measurement[];
}

export interface EstimateView {
  /** Sin valor si quien publica no tiene con qué puntuar. */
  value: number | null;
  period?: { from: string; to: string };
  simulated: boolean;
}

export interface BuildingView {
  id: string;
  name: string;
  location?: { lat: number; lon: number };
  estimate?: EstimateView;
  devices: DeviceView[];
  simulated: boolean;
}

export interface NetworkView {
  buildings: BuildingView[];
  /** Las horas de histórico pedidas a la API temporal, y si respondió. */
  history?: { hours: number; available: boolean };
}

/** Por equipo y por métrica, sus valores en el tiempo. */
export type DeviceHistories = Map<string, Map<string, HistoryPoint[]>>;

const InstanceSchema = z.object({ value: z.unknown(), observedAt: z.string() });

/**
 * Lo que devuelve la API temporal NGSI-LD (`/temporal/entities`): cada atributo
 * es la lista de sus instancias, cada una con su valor y su `observedAt`. Con
 * una sola instancia, JSON-LD puede compactar la lista a un objeto. Solo cuentan
 * los valores numéricos; un booleano vale 0 o 1.
 */
export function historiesOf(temporalEntities: readonly NgsiEntity[]): DeviceHistories {
  const histories: DeviceHistories = new Map();
  for (const entity of temporalEntities) {
    const byMetric = new Map<string, HistoryPoint[]>();
    for (const [name, attribute] of attributes(entity)) {
      const instances = Array.isArray(attribute) ? attribute : [attribute];
      const points: HistoryPoint[] = [];
      for (const instance of instances) {
        const parsed = InstanceSchema.safeParse(instance);
        if (!parsed.success) continue;
        const { value, observedAt } = parsed.data;
        if (typeof value === 'number') points.push({ at: observedAt, value });
        else if (typeof value === 'boolean') points.push({ at: observedAt, value: Number(value) });
      }
      if (points.length > 0)
        byMetric.set(
          name,
          points.sort((left, right) => left.at.localeCompare(right.at)),
        );
    }
    if (byMetric.size > 0) histories.set(entity.id, byMetric);
  }
  return histories;
}

/** Las medidas de un `Device`: las propiedades con `observedAt`, que es cuando se midieron. */
function measurementsOf(entity: NgsiEntity, histories: DeviceHistories): Measurement[] {
  const measurements: Measurement[] = [];
  for (const [name, attribute] of attributes(entity)) {
    const parsed = PropertySchema.safeParse(attribute);
    if (!parsed.success || parsed.data.observedAt === undefined) continue;
    const { value, unitCode, observedAt } = parsed.data;
    if (typeof value !== 'number' && typeof value !== 'string' && typeof value !== 'boolean') continue;
    const history = histories.get(entity.id)?.get(name);
    measurements.push({
      name,
      value,
      observedAt,
      ...(unitCode === undefined ? {} : { unitCode }),
      ...(history !== undefined && history.length >= 2 ? { history } : {}),
    });
  }
  return measurements.sort((left, right) => left.name.localeCompare(right.name));
}

function deviceView(entity: NgsiEntity, histories: DeviceHistories): DeviceView {
  const byName = attributes(entity);
  const installationType = propertyValue(byName, 'installationType');
  const zone = relationshipObject(byName, 'refZone');
  return {
    id: entity.id,
    // urn:ngsi-ld:Device:{edificio}:{instalación}
    installation: lastSegment(entity.id),
    ...(typeof installationType === 'string' ? { installationType } : {}),
    ...(zone === undefined ? {} : { zone: lastSegment(zone) }),
    simulated: propertyValue(byName, 'origin') === 'simulated',
    measurements: measurementsOf(entity, histories),
  };
}

function estimateView(entity: NgsiEntity): EstimateView {
  const byName = attributes(entity);
  const value = propertyValue(byName, 'kpiValue');
  const period = PeriodSchema.safeParse(propertyValue(byName, 'calculationPeriod'));
  return {
    value: typeof value === 'number' ? value : null,
    ...(period.success ? { period: period.data } : {}),
    simulated: propertyValue(byName, 'simulation') === true,
  };
}

/**
 * La red tal como la cuenta el broker: cada edificio con sus equipos (por
 * `controlledAsset`) y su indicador (por `refBuilding`). Si un edificio tiene
 * varios indicadores, el de simulación solo cuenta si no hay otro. Con
 * `histories`, cada medida lleva además su evolución.
 */
export function networkView(
  buildings: readonly NgsiEntity[],
  devices: readonly NgsiEntity[],
  indicators: readonly NgsiEntity[],
  histories: DeviceHistories = new Map(),
): NetworkView {
  const views = buildings.map((entity): BuildingView => {
    const byName = attributes(entity);
    const name = propertyValue(byName, 'name');
    const location = GeoPointSchema.safeParse(byName.get('location'));
    const ownDevices = devices
      .filter((device) => relationshipObject(attributes(device), 'controlledAsset') === entity.id)
      .map((device) => deviceView(device, histories))
      .sort(
        (left, right) =>
          (left.zone ?? '').localeCompare(right.zone ?? '') || left.installation.localeCompare(right.installation),
      );
    const ownIndicators = indicators
      .filter((indicator) => relationshipObject(attributes(indicator), 'refBuilding') === entity.id)
      .map(estimateView)
      .sort((left, right) => Number(left.simulated) - Number(right.simulated));
    const estimate = ownIndicators[0];
    return {
      id: entity.id,
      name: typeof name === 'string' ? name : lastSegment(entity.id),
      ...(location.success
        ? { location: { lon: location.data.value.coordinates[0], lat: location.data.value.coordinates[1] } }
        : {}),
      ...(estimate === undefined ? {} : { estimate }),
      devices: ownDevices,
      simulated: (estimate?.simulated ?? false) || ownDevices.some((device) => device.simulated),
    };
  });
  return { buildings: views.sort((left, right) => left.name.localeCompare(right.name)) };
}
