// Simulador en tiempo real: dispositivos Zigbee2MQTT en `zigbee2mqtt/<id>` (en el
// broker de pruebas, salvo en hybrid; D-66) e
// inversor como servidor Modbus TCP.
//
//   node src/cli.ts --building seville-house --scenario basic_house --mode full --simulate-measured
//
// full: todas las instalaciones con adaptador; si el perfil tiene instalaciones
// reales, exige --simulate-measured (D-41). hybrid: solo las `origin: simulated`,
// con el tiempo exterior real de Open-Meteo (D-28).
import { parseArgs } from 'node:util';
import {
  checkProfileMaps,
  durationToMilliseconds,
  httpUrl,
  isConnected,
  loadMaps,
  readHttpFields,
  loadProfile,
  loadScenario,
  loadScenarioDiary,
  type Metric,
  type ModbusInstallation,
  type ModbusMap,
} from '@sri/shared';
import mqtt from 'mqtt';
import { BuildingSimulation, type OutdoorConditions } from './building.ts';
import { buildRegisterImage, startModbusServer, type ModbusServer } from './modbus.ts';
import { createRandom } from './random.ts';
import { messagesDue, type SimulatedDevice } from './z2m.ts';

const BRIDGE_STATE_TOPIC = 'zigbee2mqtt/bridge/state';

const { values: options } = parseArgs({
  // pnpm 10 reenvía el «--» de `pnpm sim -- …` como argumento.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'seville-house' },
    scenario: { type: 'string', default: 'basic_house' },
    mode: { type: 'string', default: 'full' },
    mqtt: { type: 'string' },
    'modbus-host': { type: 'string', default: '127.0.0.1' },
    'step-seconds': { type: 'string', default: '5' },
    seed: { type: 'string' },
    'simulate-measured': { type: 'boolean', default: false },
  },
});

if (options.mode !== 'full' && options.mode !== 'hybrid') {
  throw new Error(`--mode debe ser full o hybrid (es ${options.mode})`);
}
// full inventa también las instalaciones reales: va al broker de pruebas, que la
// ingesta de la vivienda no escucha. hybrid solo publica las virtuales (origin:
// simulated), que sí van a sri_real, así que va al broker de la vivienda (D-66).
const mqttUrl =
  options.mqtt ??
  (options.mode === 'hybrid'
    ? (process.env.MQTT_URL ?? 'mqtt://localhost:1883')
    : (process.env.MQTT_TEST_URL ?? 'mqtt://localhost:1884'));
const stepSeconds = Number(options['step-seconds']);

const profile = loadProfile(options.building);
const scenario = loadScenario(options.scenario);
const maps = loadMaps();
const missingMaps = checkProfileMaps(profile, maps);
if (missingMaps.length > 0) throw new Error(`Faltan mapas:\n${missingMaps.join('\n')}`);

const simulatedInstallations = profile.installations
  .filter(isConnected)
  .filter((installation) => options.mode === 'full' || installation.origin === 'simulated');
const measuredIds = simulatedInstallations
  .filter((installation) => installation.origin === 'measured')
  .map((installation) => installation.id);
if (measuredIds.length > 0 && !options['simulate-measured']) {
  throw new Error(
    `--mode full publicaría datos inventados en los topics de instalaciones reales (${measuredIds.join(', ')}). ` +
      'Si el Zigbee2MQTT y el inversor reales no están en marcha y la ingesta escribe en sri_sim, añade ' +
      '--simulate-measured; si no, usa --mode hybrid (D-41).',
  );
}

// Modo híbrido: el tiempo exterior es el real (Open-Meteo), para que las
// instalaciones virtuales respondan al tiempo que hace de verdad (D-28).
let realOutdoor: OutdoorConditions | undefined;
let weatherTimer: ReturnType<typeof setInterval> | undefined;
const weather = profile.installations
  .filter(isConnected)
  .find((installation) => installation.connector === 'http-poll' && installation.type === 'weather_service');
if (options.mode === 'hybrid') {
  if (weather?.connector === 'http-poll') {
    const map = maps.httpById.get(weather.source.provider)!;
    const url = httpUrl(map, profile.location, weather.source.vars);
    const refreshWeather = async (): Promise<void> => {
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const { values } = readHttpFields(map, await response.json(), weather.source.vars);
        const temperature = values.find((value) => value.metric === 'temperature')?.value;
        const solarRadiation = values.find((value) => value.metric === 'solar_radiation')?.value;
        if (temperature === undefined || solarRadiation === undefined)
          throw new Error('faltan temperatura o radiación');
        realOutdoor = { temperature, solarRadiation };
        console.log(`[sim] tiempo exterior real: ${temperature} °C, ${solarRadiation} W/m²`);
      } catch (error) {
        console.warn(`[sim] ${map.id} no responde (${(error as Error).message}): sigue el último dato o el sintético`);
      }
    };
    await refreshWeather();
    weatherTimer = setInterval(() => void refreshWeather(), durationToMilliseconds(weather.source.every));
  } else {
    console.warn('[sim] modo híbrido sin servicio meteorológico en el perfil: tiempo exterior sintético');
  }
}

const simulation = new BuildingSimulation({
  profile,
  scenario,
  ...(scenario.diary ? { diary: loadScenarioDiary() } : {}),
  startTime: Date.now(),
  ...(options.seed ? { seed: Number(options.seed) } : {}),
  ...(options.mode === 'hybrid' ? { outdoor: () => realOutdoor } : {}),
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

// En full el simulador hace de Zigbee2MQTT y anuncia su puente. En hybrid el
// puente es el del Zigbee2MQTT real: si el simulador lo tocara, al cerrarse
// dejaría «offline» encima del real (D-68).
const ownsBridgeState = options.mode === 'full';
const client = mqtt.connect(
  mqttUrl,
  ownsBridgeState
    ? { will: { topic: BRIDGE_STATE_TOPIC, payload: Buffer.from('{"state":"offline"}'), retain: true, qos: 1 } }
    : {},
);
client.on('connect', () => {
  console.log(`[sim] MQTT conectado a ${mqttUrl}: ${devices.length} dispositivos`);
  if (ownsBridgeState) client.publish(BRIDGE_STATE_TOPIC, '{"state":"online"}', { retain: true, qos: 1 });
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
  clearInterval(weatherTimer);
  await Promise.all(inverters.map((inverter) => inverter.server.close()));
  if (ownsBridgeState) {
    client.publish(BRIDGE_STATE_TOPIC, '{"state":"offline"}', { retain: true, qos: 1 }, () => client.end());
  } else {
    client.end();
  }
  console.log('[sim] parado');
}
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
