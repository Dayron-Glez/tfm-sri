// Las consultas al broker NGSI-LD: una por tipo de entidad, cada una con el
// contexto de su Smart Data Model en la cabecera `Link`, como haría cualquier
// cliente NGSI-LD. El histórico sale de la API temporal NGSI-LD
// (`/temporal/entities`), que Orion-LD sirve cuando guarda el histórico (TRoE).
import { EntityListSchema, historiesOf, networkView, type NetworkView, type NgsiEntity } from './network.ts';

const SMART_DATA_MODEL_CONTEXTS = {
  Building: 'https://raw.githubusercontent.com/smart-data-models/dataModel.Building/master/context.jsonld',
  Device: 'https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld',
  KeyPerformanceIndicator:
    'https://raw.githubusercontent.com/smart-data-models/dataModel.KeyPerformanceIndicator/master/context.jsonld',
} as const;
type EntityType = keyof typeof SMART_DATA_MODEL_CONTEXTS;

/** El máximo que Orion-LD devuelve en una consulta. */
const PAGE_LIMIT = 1000;

async function query(
  brokerUrl: string,
  path: string,
  type: EntityType,
  parameters: Record<string, string> = {},
): Promise<NgsiEntity[]> {
  const url = new URL(path, brokerUrl);
  url.searchParams.set('type', type);
  url.searchParams.set('limit', String(PAGE_LIMIT));
  for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
  const response = await fetch(url, {
    headers: {
      Link: `<${SMART_DATA_MODEL_CONTEXTS[type]}>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"`,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`El broker respondió ${response.status} a ${path} (${type})`);
  return EntityListSchema.parse(await response.json());
}

/** Los valores de cada equipo desde `since`, por su momento de medida (`observedAt`). */
function deviceHistory(brokerUrl: string, since: Date): Promise<NgsiEntity[]> {
  return query(brokerUrl, '/ngsi-ld/v1/temporal/entities', 'Device', {
    timerel: 'after',
    timeAt: since.toISOString(),
  });
}

/**
 * La red y, si el broker guarda el histórico, la evolución de las últimas
 * `historyHours`. Sin histórico, el visor sigue enseñando el último valor.
 */
export async function readNetwork(brokerUrl: string, historyHours: number, now = new Date()): Promise<NetworkView> {
  const since = new Date(now.getTime() - historyHours * 3_600_000);
  const [buildings, devices, indicators, temporal] = await Promise.all([
    query(brokerUrl, '/ngsi-ld/v1/entities', 'Building'),
    query(brokerUrl, '/ngsi-ld/v1/entities', 'Device'),
    query(brokerUrl, '/ngsi-ld/v1/entities', 'KeyPerformanceIndicator'),
    deviceHistory(brokerUrl, since).catch((error: unknown) => {
      console.warn(`[visor] sin histórico: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }),
  ]);
  return {
    ...networkView(buildings, devices, indicators, temporal === undefined ? undefined : historiesOf(temporal)),
    history: { hours: historyHours, available: temporal !== undefined },
  };
}
