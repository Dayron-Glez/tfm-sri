// Backfill: semanas de simulación en segundos, escritas en canónico. Reproduce
// la cadencia irregular de Zigbee2MQTT y el sondeo de Modbus y HTTP, y pasa por
// las mismas funciones de traducción que los adaptadores, así que también
// prueba los mapas.
import {
  httpReadings,
  modbusReadings,
  z2mReadings,
  type HttpPollInstallation,
  type ModbusInstallation,
  type ReadingSink,
  type Z2mInstallation,
} from '@sri/connectors';
import {
  durationToMilliseconds,
  isConnected,
  registerWordCount,
  type DiaryEntry,
  type HttpMap,
  type IngestSettings,
  type Maps,
  type Metric,
  type ModbusMap,
  type Profile,
  type Scenario,
  type Z2mModelMap,
} from '@sri/shared';
import {
  BuildingSimulation,
  buildRegisterImage,
  createRandom,
  messagesDue,
  type SimulatedDevice,
} from '@sri/simulator';

/** El backfill solo escribe en sri_sim (D-11), lo diga o no PGDATABASE. */
export const BACKFILL_DATABASE = 'sri_sim';

export function assertBackfillDatabase(databaseName: string): void {
  if (databaseName !== BACKFILL_DATABASE) {
    throw new Error(`El backfill solo escribe en ${BACKFILL_DATABASE}, y la conexión es a «${databaseName}» (D-11)`);
  }
}

export interface BackfillSink extends ReadingSink {
  /** Se llama cada hora simulada: el escritor vacía su lote. */
  flush(): Promise<void>;
}

export interface BackfillOptions {
  profile: Profile;
  scenario: Scenario;
  /** Obligatorio si el escenario sigue el diario (`diary: true`). */
  diary?: readonly DiaryEntry[];
  maps: Maps;
  settings: IngestSettings;
  from: Date;
  to: Date;
  stepSeconds: number;
  seed?: number;
  /** Guardar también los mensajes nativos (por defecto no: ocupan y no aportan en simulación). */
  includeRaw?: boolean;
}

interface Poller<I, M> {
  installation: I;
  map: M;
  everyMilliseconds: number;
  nextAt: number;
}

const HOUR_MILLISECONDS = 3_600_000;

export async function runBackfill(options: BackfillOptions, sink: BackfillSink): Promise<{ readings: number }> {
  const { profile, maps } = options;
  const building = profile.building;
  const start = options.from.getTime();
  const simulation = new BuildingSimulation({
    profile,
    scenario: options.scenario,
    ...(options.diary === undefined ? {} : { diary: options.diary }),
    startTime: start,
    ...(options.seed === undefined ? {} : { seed: options.seed }),
  });
  const random = createRandom((options.seed ?? options.scenario.seed) + 1);
  const valueOf = (installationId: string, metric: Metric) => simulation.value(installationId, metric);
  const connected = profile.installations.filter(isConnected);

  const deviceByTopic = new Map<string, { installation: Z2mInstallation; map: Z2mModelMap }>();
  const devices: SimulatedDevice[] = [];
  for (const installation of connected) {
    if (installation.connector !== 'mqtt-z2m') continue;
    for (const device of installation.source.devices) {
      const map = requireMap(maps.z2mByModel.get(device.model), `${installation.id}/${device.id}`, device.model);
      devices.push({ id: device.id, installationId: installation.id, map, linkQuality: 120 });
      deviceByTopic.set(`zigbee2mqtt/${device.id}`, { installation, map });
    }
  }
  const modbusPollers: Poller<ModbusInstallation, ModbusMap>[] = connected
    .filter((installation): installation is ModbusInstallation => installation.connector === 'modbus-tcp')
    .map((installation) => ({
      installation,
      map: requireMap(maps.modbusById.get(installation.source.map), installation.id, installation.source.map),
      everyMilliseconds: durationToMilliseconds(installation.source.every),
      nextAt: start,
    }));
  const httpPollers: Poller<HttpPollInstallation, HttpMap>[] = connected
    .filter((installation): installation is HttpPollInstallation => installation.connector === 'http-poll')
    .map((installation) => {
      const everyMilliseconds = durationToMilliseconds(installation.source.every);
      return {
        installation,
        map: requireMap(maps.httpById.get(installation.source.provider), installation.id, installation.source.provider),
        everyMilliseconds,
        // Como la API, a horas redondas del periodo (cada 15 min: :00, :15…).
        nextAt: Math.ceil(start / everyMilliseconds) * everyMilliseconds,
      };
    });

  let readingCount = 0;
  const emit = (readings: ReturnType<typeof z2mReadings>) => {
    for (const reading of readings) sink.reading(reading);
    readingCount += readings.length;
  };
  let nextFlushAt = start + HOUR_MILLISECONDS;

  while (simulation.time < options.to.getTime()) {
    simulation.step(options.stepSeconds);
    const now = simulation.time;
    const timestamp = new Date(now).toISOString();

    for (const message of messagesDue(devices, valueOf, now, random.next)) {
      const device = deviceByTopic.get(message.topic);
      if (!device) continue;
      if (options.includeRaw) {
        sink.raw({ receivedAt: timestamp, connector: 'mqtt-z2m', source: message.topic, payload: message.payload });
      }
      emit(
        z2mReadings({
          building,
          installation: device.installation,
          map: device.map,
          payload: message.payload,
          receivedAt: timestamp,
          linkqualitySuspectBelow: options.settings.linkqualitySuspectBelow,
        }),
      );
    }

    for (const poller of modbusPollers) {
      if (now < poller.nextAt) continue;
      poller.nextAt += poller.everyMilliseconds;
      const image = buildRegisterImage(poller.map, (metric) => valueOf(poller.installation.id, metric));
      const wordsByAddress = new Map(
        poller.map.registers.map((register) => [
          register.address,
          Array.from(
            { length: registerWordCount(register.type) },
            (_, offset) => image.get(register.address + offset) ?? 0,
          ),
        ]),
      );
      emit(modbusReadings({ building, installation: poller.installation, map: poller.map, wordsByAddress, timestamp }));
    }

    for (const poller of httpPollers) {
      if (now < poller.nextAt) continue;
      const observedAt = new Date(poller.nextAt).toISOString().slice(0, 16); // «2026-11-08T17:30», como la API
      poller.nextAt += poller.everyMilliseconds;
      const body = simulatedHttpBody(poller.map, poller.installation, observedAt, valueOf);
      emit(httpReadings({ building, installation: poller.installation, map: poller.map, body, receivedAt: timestamp }));
    }

    if (now >= nextFlushAt) {
      nextFlushAt += HOUR_MILLISECONDS;
      await sink.flush();
    }
  }
  await sink.flush();
  return { readings: readingCount };
}

function requireMap<M>(map: M | undefined, owner: string, mapId: string): M {
  if (!map) throw new Error(`${owner}: no hay mapa «${mapId}»`);
  return map;
}

/** Lo que respondería la API con los valores simulados: las rutas del mapa, en su sitio. */
function simulatedHttpBody(
  map: HttpMap,
  installation: HttpPollInstallation,
  observedAt: string,
  valueOf: (installationId: string, metric: Metric) => number | undefined,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  setAtPath(body, map.timePath, observedAt);
  for (const field of map.fields) {
    if (!installation.source.vars.includes(field.var)) continue;
    const value = valueOf(installation.id, field.metric);
    if (value !== undefined) setAtPath(body, field.path, value);
  }
  return body;
}

function setAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let current = target;
  for (const key of keys.slice(0, -1)) {
    const next = current[key];
    if (typeof next === 'object' && next !== null) current = next as Record<string, unknown>;
    else current = current[key] = {};
  }
  current[keys.at(-1) ?? path] = value;
}
