import { decodeRegister, encodeRegister, registerWordCount, type Metric, type ModbusMap } from '@sri/shared';
import Modbus from 'modbus-serial';

/** Dirección → palabra de 16 bits. */
export type RegisterImage = Map<number, number>;

const ILLEGAL_DATA_ADDRESS = 0x02;

export function buildRegisterImage(map: ModbusMap, valueOf: (metric: Metric) => number | undefined): RegisterImage {
  const image: RegisterImage = new Map();
  for (const register of map.registers) {
    const words =
      register.metric === null
        ? encodeRegister({ ...register, gain: 1, sign: 1 }, register.example ?? 0)
        : encodeRegister(register, requireValue(map, register.name, register.metric, valueOf));
    words.forEach((word, offset) => image.set(register.address + offset, word));
  }
  return image;
}

function requireValue(
  map: ModbusMap,
  registerName: string,
  metric: Metric,
  valueOf: (metric: Metric) => number | undefined,
): number {
  const value = valueOf(metric);
  if (value === undefined) throw new Error(`${map.id}: el simulador no da «${metric}» para ${registerName}`);
  return value;
}

/** Lo mismo que hará el adaptador modbus-tcp: registros → valores con nombre. */
export function decodeAllRegisters(
  map: ModbusMap,
  readWords: (address: number, length: number) => number[],
): Record<string, number> {
  const valuesByName: Record<string, number> = {};
  for (const register of map.registers) {
    valuesByName[register.name] = decodeRegister(
      register,
      readWords(register.address, registerWordCount(register.type)),
    );
  }
  return valuesByName;
}

export interface ModbusServer {
  update(image: RegisterImage): void;
  close(): Promise<void>;
}

/** Fuera del mapa responde «Illegal data address», como el equipo real. */
export function startModbusServer(host: string, port: number, initialImage: RegisterImage): Promise<ModbusServer> {
  let image = initialImage;
  const readWords = (startAddress: number, length: number): number[] => {
    const words: number[] = [];
    for (let address = startAddress; address < startAddress + length; address++) {
      const word = image.get(address);
      if (word === undefined) {
        throw Object.assign(new Error(`Dirección ${address} fuera del mapa`), {
          modbusErrorCode: ILLEGAL_DATA_ADDRESS,
        });
      }
      words.push(word);
    }
    return words;
  };
  return new Promise((resolve, reject) => {
    const server = new Modbus.ServerTCP(
      {
        getHoldingRegister: (address: number) => readWords(address, 1)[0] ?? 0,
        getMultipleHoldingRegisters: (address: number, length: number) => readWords(address, length),
      },
      { host, port },
    );
    server.on('error', reject);
    server.on('serverError', reject);
    server.on('initialized', () =>
      resolve({
        update: (nextImage) => {
          image = nextImage;
        },
        close: () => new Promise((done) => server.close(() => done())),
      }),
    );
  });
}
