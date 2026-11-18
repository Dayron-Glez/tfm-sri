// Ingesta en un solo proceso (D-52): arranca los adaptadores del perfil,
// escribe lecturas y mensajes crudos en la base de datos de PGDATABASE y
// publica cada lectura canónica en sri/{edificio}/{zona}/{instalación}/{métrica}.
//
//   pnpm ingest -- --building seville-house
import { parseArgs } from 'node:util';
import { createConnectors } from '@sri/connectors';
import { canonicalTopic, checkProfileMaps, isConnected, loadIngestSettings, loadMaps, loadProfile } from '@sri/shared';
import mqtt from 'mqtt';
import { currentDatabase, openDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { MeasurementWriter } from './writer.ts';

const { values: options } = parseArgs({
  // pnpm 10 reenvía el «--» de `pnpm ingest -- …` como argumento.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'seville-house' },
    mqtt: { type: 'string', default: process.env.MQTT_URL ?? 'mqtt://localhost:1883' },
    // Solo para pruebas: leer los equipos Modbus en otra dirección (el simulador, 127.0.0.1).
    'modbus-host': { type: 'string' },
  },
});

const modbusHost = options['modbus-host'];
const profileAsConfigured = loadProfile(options.building);
const profile = modbusHost
  ? {
      ...profileAsConfigured,
      installations: profileAsConfigured.installations.map((installation) =>
        isConnected(installation) && installation.connector === 'modbus-tcp'
          ? { ...installation, source: { ...installation.source, host: modbusHost } }
          : installation,
      ),
    }
  : profileAsConfigured;
if (modbusHost) console.warn(`[ingest] --modbus-host: los equipos Modbus se leen en ${modbusHost}, no en el perfil`);
const maps = loadMaps();
const settings = loadIngestSettings();
const missingMaps = checkProfileMaps(profile, maps);
if (missingMaps.length > 0) throw new Error(`Faltan mapas:\n${missingMaps.join('\n')}`);

const database = openDatabase();
const databaseName = await currentDatabase(database);
const applied = await migrate(database);
console.log(
  `[ingest] ${profile.building} → ${databaseName}${applied.length > 0 ? ` (migraciones: ${applied.join(', ')})` : ''}`,
);
if (databaseName === 'sri_real') {
  console.warn('[ingest] sri_real: solo datos de la vivienda real y sus instalaciones virtuales (D-11, D-28)');
}

const writer = new MeasurementWriter(database, {
  flushMilliseconds: settings.flushSeconds * 1_000,
  maxBatchRows: 5_000,
});
writer.start();
const publisher = mqtt.connect(options.mqtt, { reconnectPeriod: 5_000 });
publisher.on('error', (error) => console.error(`[ingest] MQTT (publicación): ${error.message}`));

const { connectors, skipped } = createConnectors(profile, maps, settings, { mqttUrl: options.mqtt });
for (const installation of skipped) {
  console.warn(`[ingest] ${installation.installation} (${installation.connector}): sin leer, ${installation.reason}`);
}
const sink = {
  reading: (reading: Parameters<MeasurementWriter['add']>[0]) => {
    writer.add(reading);
    if (publisher.connected) publisher.publish(canonicalTopic(reading), JSON.stringify(reading));
  },
  raw: (message: Parameters<MeasurementWriter['addRaw']>[0]) => writer.addRaw(message),
  sourceState: (change: Parameters<MeasurementWriter['addSourceState']>[0]) => {
    writer.addSourceState(change);
    console.log(`[ingest] ${change.installation} (${change.connector}): ${change.state}`);
  },
};
await Promise.all(connectors.map((connector) => connector.start(sink)));

function logHealth(): void {
  const now = Date.now();
  for (const connector of connectors) {
    const health = connector.health();
    const age = health.lastReadingAt ? `${Math.round((now - Date.parse(health.lastReadingAt)) / 1000)} s` : 'nunca';
    const error = health.lastError ? `, último error: ${health.lastError}` : '';
    const detail = health.detail ? `, ${health.detail}` : '';
    console.log(
      `[ingest] ${health.type}: ${health.connected ? 'conectado' : 'DESCONECTADO'}, último dato hace ${age}, ` +
        `${health.readings} lecturas, ${health.errors} errores${detail}${error}`,
    );
  }
  const { measurements, rawMessages, dropped } = writer.counts;
  const writeError = writer.error ? `, error de escritura: ${writer.error}` : '';
  console.log(
    `[ingest] escritas ${measurements} medidas y ${rawMessages} mensajes crudos (${dropped} descartados)${writeError}`,
  );
}
logHealth();
const healthTimer = setInterval(logHealth, settings.healthLogSeconds * 1_000);

async function stop(): Promise<void> {
  clearInterval(healthTimer);
  await Promise.all(connectors.map((connector) => connector.stop()));
  await writer.close();
  await publisher.endAsync();
  await database.end();
  console.log('[ingest] parado');
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
