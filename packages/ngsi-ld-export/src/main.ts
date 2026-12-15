// Exportador NGSI-LD (fase 5b, D-48, D-49): una salida más, como la web. Lee
// los topics canónicos (último estado de cada instalación) y la estimación de
// la API del motor, y los publica en el context broker. Desactivado por
// defecto: con `enabled: false` no hace nada.
//
//   pnpm fiware:up && pnpm ngsi-ld
import { expectedSeries } from '@sri/collector';
import { EstimateResponseSchema } from '@sri/shared/api';
import { ReadingSchema, loadMaps, loadProfile, type Metric, type Reading } from '@sri/shared';
import mqtt from 'mqtt';
import { setTimeout as sleep } from 'node:timers/promises';
import { brokerAvailable, upsertEntities } from './broker.ts';
import { loadExporterConfig, loadOwnContext } from './config.ts';
import { deviceUpdates, estimateEntity, staticEntities } from './entities.ts';

// NGSI_LD_CONFIG apunta a otra configuración (para probarlo sin tocar la del repositorio).
const config = loadExporterConfig(process.env['NGSI_LD_CONFIG']);
if (!config.enabled) {
  console.log('[ngsi-ld] desactivado (config/ngsi-ld/exportador.yaml, enabled: false): no se exporta nada');
  process.exit(0);
}

const profile = loadProfile(config.building);
const ownContext = loadOwnContext();
const excluded = new Set<Metric>(config.excludedMetrics);
const metricsByInstallation = new Map<string, Metric[]>();
for (const series of expectedSeries(profile, loadMaps())) {
  if (excluded.has(series.metric)) continue;
  const list = metricsByInstallation.get(series.installation.id) ?? [];
  list.push(series.metric);
  metricsByInstallation.set(series.installation.id, list);
}

// Escucha antes de esperar al broker: una métrica que llega una vez al arrancar
// (la meteorología, cada 15 min) no se pierde: sale en el primer envío.
let pending: Reading[] = [];
const client = mqtt.connect(config.mqttUrl);
client.on('connect', () => client.subscribe(`sri/${profile.building}/#`));
client.on('message', (_topic, payload) => {
  let message: unknown;
  try {
    message = JSON.parse(payload.toString());
  } catch {
    return; // un mensaje que no es JSON no es una lectura canónica
  }
  const parsed = ReadingSchema.safeParse(message);
  if (parsed.success) pending.push(parsed.data);
});

// `pnpm fiware:up` no espera a que el broker acepte peticiones.
while (!(await brokerAvailable(config.brokerUrl))) {
  console.log(`[ngsi-ld] esperando al broker en ${config.brokerUrl}…`);
  await sleep(2000);
}
await upsertEntities(config.brokerUrl, staticEntities(profile, metricsByInstallation, ownContext, config.database));
console.log(`[ngsi-ld] ${profile.building}: edificio, zonas e instalaciones en ${config.brokerUrl}`);

let flushing = false;
async function flush(): Promise<void> {
  // Un envío lento no se solapa con el siguiente.
  if (flushing) return;
  flushing = true;
  const readings = pending;
  pending = [];
  try {
    const updates = deviceUpdates(readings, excluded, ownContext);
    if (updates.length === 0) return;
    await upsertEntities(config.brokerUrl, updates, config.flushSeconds * 1000);
    console.log(`[ngsi-ld] último estado de ${updates.length} instalaciones`);
  } catch (error) {
    // Vuelven a la cola: una métrica que solo llega al cambiar se quedaría vieja en el broker.
    pending = readings.concat(pending);
    throw error;
  } finally {
    flushing = false;
  }
}

async function exportEstimate(): Promise<void> {
  const url = new URL(`/api/buildings/${profile.building}/estimate`, config.apiUrl);
  url.searchParams.set('database', config.database);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`La API del motor respondió ${response.status}`);
  const estimate = EstimateResponseSchema.parse(await response.json());
  await upsertEntities(config.brokerUrl, [estimateEntity(profile.building, estimate, ownContext)]);
  console.log(`[ngsi-ld] estimación del SRI del ${estimate.from} al ${estimate.to}`);
}

const report = (error: unknown) => console.error(`[ngsi-ld] ${(error as Error).message}`);
setInterval(() => flush().catch(report), config.flushSeconds * 1000);
setInterval(() => exportEstimate().catch(report), config.estimateEverySeconds * 1000);
exportEstimate().catch(report);
