// Adaptador modbus-tcp: sondea los registros del mapa cada `every` y se
// reconecta solo, con espera creciente, si el equipo deja de responder. Si lo
// que falta es la red del equipo, no intenta conectar: la vigila en cada
// sondeo y lee en cuanto vuelve (D-70).
import { durationToMilliseconds, registerWordCount, type ModbusMap } from '@sri/shared';
import Modbus from 'modbus-serial';
import {
  HealthTracker,
  type Connector,
  type ConnectorContext,
  type ModbusInstallation,
  type ReadingSink,
  type SourceState,
} from './connector.ts';
import { blockWordsByAddress, modbusReadings, planReadBlocks, type ReadBlock } from './modbus.ts';
import { localIpv4Addresses, onLocalNetwork, type LocalAddress } from './network.ts';

// modbus-serial es CommonJS: desde ESM, la clase cliente está en `.default` (D-40).
type ModbusClient = InstanceType<typeof Modbus.default>;

const RECONNECT_FIRST_WAIT_SECONDS = 5;
const RECONNECT_MAX_WAIT_SECONDS = 300;

interface Poller {
  installation: ModbusInstallation;
  map: ModbusMap;
  /** Peticiones de cada sondeo; un bloque que el equipo rechaza se parte en registros sueltos. */
  blocks: ReadBlock[];
  client?: ModbusClient;
  busy: boolean;
  failures: number;
  nextAttemptAt: number;
  timer?: ReturnType<typeof setInterval>;
  state?: SourceState;
  /** Si alguna vez hubo una interfaz local en la red del equipo. */
  networkSeen: boolean;
  wasOnNetwork: boolean | null;
}

export interface ModbusTcpOptions {
  /**
   * Sustituye la espera tras conectar del mapa (`connectSettleSeconds`). Solo
   * para las pruebas contra el simulador, que responde al instante.
   */
  settleMilliseconds?: number;
  /** Sustituye las interfaces del PC (pruebas). */
  localAddresses?: () => LocalAddress[];
}

/** modbus-serial da `TransactionTimedOutError` con `errno: 'ETIMEDOUT'` si la respuesta no llega a tiempo. */
function isTimeout(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { errno?: unknown }).errno === 'ETIMEDOUT';
}

/** Repite `read` hasta `retries` veces si no responde a tiempo; cualquier otro error sale al momento (D-71). */
export async function withTimeoutRetries<T>(read: () => Promise<T>, retries: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (!isTimeout(error) || attempt >= retries) throw error;
    }
  }
}

const ILLEGAL_DATA_ADDRESS = 2;

/**
 * El equipo contestó «Illegal data address». Otras excepciones (p. ej. «equipo
 * ocupado») no parten el bloque: con un equipo lento, más peticiones es peor.
 */
function isIllegalDataAddress(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { modbusCode?: unknown }).modbusCode === ILLEGAL_DATA_ADDRESS
  );
}

/** Por qué no se pudo leer, según haya o no una interfaz local en la red del equipo. */
export function downState(onNetwork: boolean | null, networkSeen: boolean): SourceState {
  if (onNetwork === true) return 'device-down';
  // Sin haber visto nunca la red, el equipo podría estar tras un router: no se sabe.
  if (onNetwork === false && networkSeen) return 'network-down';
  return 'unknown-down';
}

export function createModbusTcpConnector(context: ConnectorContext, options: ModbusTcpOptions = {}): Connector {
  const now = context.now ?? (() => new Date());
  const localAddresses = options.localAddresses ?? localIpv4Addresses;
  const pollers: Poller[] = context.installations
    .filter((installation): installation is ModbusInstallation => installation.connector === 'modbus-tcp')
    .map((installation) => {
      const map = context.maps.modbusById.get(installation.source.map);
      if (!map) throw new Error(`${installation.id}: no hay mapa Modbus «${installation.source.map}»`);
      return {
        installation,
        map,
        blocks: planReadBlocks(map.registers, map.maxReadGapWords),
        busy: false,
        failures: 0,
        nextAttemptAt: 0,
        networkSeen: false,
        wasOnNetwork: null,
      };
    });
  const health = new HealthTracker(
    'modbus-tcp',
    pollers.map((poller) => poller.installation.id),
  );

  async function connect(poller: Poller): Promise<ModbusClient> {
    const { host, port, unitId } = poller.installation.source;
    const client = new Modbus.default();
    // Sin límite, conectar con un equipo apagado tarda lo que diga el sistema (≈ 20 s en Windows).
    const timeoutMilliseconds = context.settings.modbusTimeoutSeconds * 1_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        client.connectTCP(host, { port }),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`${host}:${port} no responde en ${context.settings.modbusTimeoutSeconds} s`)),
            timeoutMilliseconds,
          );
        }),
      ]);
    } catch (error) {
      client.close(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
    client.setID(unitId);
    client.setTimeout(context.settings.modbusTimeoutSeconds * 1_000);
    const settleMilliseconds = options.settleMilliseconds ?? poller.map.connectSettleSeconds * 1_000;
    await new Promise((resolve) => setTimeout(resolve, settleMilliseconds));
    return client;
  }

  function disconnect(poller: Poller, error: unknown): void {
    health.recordError(error);
    poller.client?.close(() => {});
    poller.client = undefined;
    poller.failures += 1;
    const waitSeconds = Math.min(RECONNECT_MAX_WAIT_SECONDS, RECONNECT_FIRST_WAIT_SECONDS * 2 ** (poller.failures - 1));
    poller.nextAttemptAt = Date.now() + waitSeconds * 1_000;
  }

  function setState(poller: Poller, sink: ReadingSink, state: SourceState): void {
    if (poller.state === state) return;
    poller.state = state;
    sink.sourceState?.({
      at: now().toISOString(),
      building: context.profile.building,
      installation: poller.installation.id,
      connector: 'modbus-tcp',
      state,
    });
  }

  async function poll(poller: Poller, sink: ReadingSink): Promise<void> {
    if (poller.busy) return;
    const onNetwork = onLocalNetwork(poller.installation.source.host, localAddresses());
    // La red acaba de volver: no hay que esperar al reintento con espera creciente.
    if (onNetwork === true && poller.wasOnNetwork === false) poller.nextAttemptAt = 0;
    poller.wasOnNetwork = onNetwork;
    if (onNetwork === true) poller.networkSeen = true;
    if (downState(onNetwork, poller.networkSeen) === 'network-down') {
      poller.client?.close(() => {});
      poller.client = undefined;
      health.connected = false;
      setState(poller, sink, 'network-down');
      return;
    }
    if (!poller.client && Date.now() < poller.nextAttemptAt) return;
    poller.busy = true;
    try {
      const client = (poller.client ??= await connect(poller));
      const read = (address: number, wordCount: number) =>
        withTimeoutRetries(() => client.readHoldingRegisters(address, wordCount), context.settings.modbusRetries);
      const wordsByAddress = new Map<number, number[]>();
      const blocks: ReadBlock[] = [];
      for (const block of poller.blocks) {
        try {
          const response = await read(block.address, block.wordCount);
          for (const [address, words] of blockWordsByAddress(block, response.data)) wordsByAddress.set(address, words);
          blocks.push(block);
        } catch (error) {
          // Alguna dirección del hueco no existe en el equipo: ese bloque se lee a
          // partir de ahora registro a registro.
          if (!isIllegalDataAddress(error) || block.registers.length === 1) throw error;
          const singles = block.registers.map((register) => ({
            address: register.address,
            wordCount: registerWordCount(register.type),
            registers: [register],
          }));
          for (const single of singles) {
            const response = await read(single.address, single.wordCount);
            wordsByAddress.set(single.address, response.data);
          }
          blocks.push(...singles);
        }
      }
      poller.blocks = blocks;
      poller.failures = 0;
      const timestamp = now().toISOString();
      const { host, port, unitId } = poller.installation.source;
      sink.raw({
        receivedAt: timestamp,
        connector: 'modbus-tcp',
        source: `${host}:${port}/${unitId}`,
        payload: { map: poller.map.id, registers: Object.fromEntries(wordsByAddress) },
      });
      const readings = modbusReadings({
        building: context.profile.building,
        installation: poller.installation,
        map: poller.map,
        wordsByAddress,
        timestamp,
      });
      for (const reading of readings) sink.reading(reading);
      health.recordReadings(readings.length, timestamp);
      setState(poller, sink, 'reading');
    } catch (error) {
      disconnect(poller, error);
      setState(poller, sink, downState(onNetwork, poller.networkSeen));
    } finally {
      health.connected = pollers.every((candidate) => candidate.client !== undefined);
      poller.busy = false;
    }
  }

  return {
    type: 'modbus-tcp',
    start: async (sink) => {
      for (const poller of pollers) {
        await poll(poller, sink);
        poller.timer = setInterval(
          () => void poll(poller, sink),
          durationToMilliseconds(poller.installation.source.every),
        );
      }
    },
    stop: async () => {
      for (const poller of pollers) {
        clearInterval(poller.timer);
        poller.client?.close(() => {});
        poller.client = undefined;
      }
      health.connected = false;
    },
    health: () => health.snapshot(),
  };
}
