// Las consultas al broker NGSI-LD: una por tipo de entidad, cada una con el
// contexto de su Smart Data Model en la cabecera `Link`, como haría cualquier
// cliente NGSI-LD.
import { EntityListSchema, networkView, type NetworkView, type NgsiEntity } from './network.ts';

const SMART_DATA_MODEL_CONTEXTS = {
  Building: 'https://raw.githubusercontent.com/smart-data-models/dataModel.Building/master/context.jsonld',
  Device: 'https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld',
  KeyPerformanceIndicator:
    'https://raw.githubusercontent.com/smart-data-models/dataModel.KeyPerformanceIndicator/master/context.jsonld',
} as const;
type EntityType = keyof typeof SMART_DATA_MODEL_CONTEXTS;

/** El máximo que Orion-LD devuelve en una consulta. */
const PAGE_LIMIT = 1000;

async function entitiesOfType(brokerUrl: string, type: EntityType): Promise<NgsiEntity[]> {
  const url = new URL('/ngsi-ld/v1/entities', brokerUrl);
  url.searchParams.set('type', type);
  url.searchParams.set('limit', String(PAGE_LIMIT));
  const response = await fetch(url, {
    headers: {
      Link: `<${SMART_DATA_MODEL_CONTEXTS[type]}>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`El broker respondió ${response.status} a la consulta de ${type}`);
  return EntityListSchema.parse(await response.json());
}

export async function readNetwork(brokerUrl: string): Promise<NetworkView> {
  const [buildings, devices, indicators] = await Promise.all([
    entitiesOfType(brokerUrl, 'Building'),
    entitiesOfType(brokerUrl, 'Device'),
    entitiesOfType(brokerUrl, 'KeyPerformanceIndicator'),
  ]);
  return networkView(buildings, devices, indicators);
}
