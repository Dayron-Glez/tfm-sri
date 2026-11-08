// Simulador en tiempo real: dispositivos Zigbee2MQTT en `zigbee2mqtt/<id>` e
// inversor como servidor Modbus TCP.
//
//   node src/cli.ts --building vivienda-sevilla --scenario casa_basica --mode full
//
// full: todas las instalaciones con adaptador. hybrid: solo las `origin: simulated` (D-28, D-41).
import { parseArgs } from 'node:util';
import {
  checkProfileMaps,
  isConnected,
  loadMaps,
  loadProfile,
  loadScenario,
  type Metric,
  type ModbusInstallation,
  type ModbusMap,
} from '@sri/shared';
import mqtt from 'mqtt';
import { BuildingSimulation } from './building.ts';
import { buildRegisterImage, startModbusServer, type ModbusServer } from './modbus.ts';
import { createRandom } from './random.ts';
import { messagesDue, type SimulatedDevice } from './z2m.ts';

const BRIDGE_STATE_TOPIC = 'zigbee2mqtt/bridge/state';

const { values: options } = parseArgs({
  // pnpm 10 reenvía el «--» de `pnpm sim -- …` como argumento.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'vivienda-sevilla' },
    scenario: { type: 'string', default: 'casa_basica' },
    mode: { type: 'string', default: 'full' },
    mqtt: { type: 'string', default: process.env.MQTT_URL ?? 'mqtt://localhost:1883' },
    'modbus-host': { type: 'string', default: '127.0.0.1' },
    'step-seconds': { type: 'string', default: '5' },
    seed: { type: 'string' },
  },
});

if (options.mode !== 'full' && options.mode !== 'hybrid') {
  throw new Error(`--mode debe ser full o hybrid (es ${options.mode})`);
}
const stepSeconds = Number(options['step-seconds']);

const profile = loadProfile(options.building);
const scenario = loadScenario(options.scenario);
const maps = loadMaps();
const missingMaps = checkProfileMaps(profile, maps);
if (missingMaps.length > 0) throw new Error(`Faltan mapas:\n${missingMaps.join('\n')}`);

const simulatedInstallations = profile.installations
  .filter(isConnected)
  .filter((installation) => options.mode === 'full' || installation.origin === 'simulated');
if (options.mode === 'hybrid') {
  console.warn('[sim] modo híbrido: el tiempo exterior es sintético hasta tener Open-Meteo (fase 2)');
}

const simulation = new BuildingSimulation({
  profile,
  scenario,
  startTime: Date.now(),
  ...(options.seed ? { seed: Number(options.seed) } : {}),
});
const random = createRandom(scenario.seed + 1);

const devices: SimulatedDevice[] = simulatedInstallations.flatMap((installation) =>
  installation.connector === 'mqtt-z2m'
    ? installation.source.devices.map((device) => ({
        id: device.id,
        installationId: installation.id,
        map: maps.z2mByModel.get(device.model)!,
        linkQuality: 120,
      }))
    : [],
);

const client = mqtt.connect(options.mqtt, {
  will: { topic: BRIDGE_STATE_TOPIC, payload: Buffer.from('{"state":"offline"}'), retain: true, qos: 1 },
});
client.on('connect', () => {
  console.log(`[sim] MQTT conectado a ${options.mqtt}: ${devices.length} dispositivos`);
  client.publish(BRIDGE_STATE_TOPIC, '{"state":"online"}', { retain: true, qos: 1 });
});
client.on('error', (error) => console.error(`[sim] MQTT: ${error.message}`));

interface SimulatedInverter {
  installation: ModbusInstallation;
  map: ModbusMap;
  server: ModbusServer;
}

const inverters: SimulatedInverter[] = [];
for (const installation of simulatedInstallations) {
  if (installation.connector !== 'modbus-tcp') continue;
  const map = maps.modbusById.get(installation.source.map)!;
  const image = buildRegisterImage(map, (metric) => simulation.value(installation.id, metric));
  const server = await startModbusServer(options['modbus-host'], installation.source.port, image);
  inverters.push({ installation, map, server });
  console.log(
    `[sim] Modbus TCP de «${installation.id}» en ${options['modbus-host']}:${installation.source.port} (mapa ${map.id})`,
  );
}

const timer = setInterval(() => {
  simulation.step(stepSeconds);
  for (const { installation, map, server } of inverters) {
    server.update(buildRegisterImage(map, (metric) => simulation.value(installation.id, metric)));
  }
  if (!client.connected) return;
  const valueOf = (installationId: string, metric: Metric) => simulation.value(installationId, metric);
  for (const message of messagesDue(devices, valueOf, simulation.time, random.next)) {
    client.publish(message.topic, JSON.stringify(message.payload));
  }
}, stepSeconds * 1000);

async function stop(): Promise<void> {
  clearInterval(timer);
  await Promise.all(inverters.map((inverter) => inverter.server.close()));
  client.publish(BRIDGE_STATE_TOPIC, '{"state":"offline"}', { retain: true, qos: 1 }, () => client.end());
  console.log('[sim] parado');
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
