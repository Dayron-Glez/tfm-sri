// Traducción de Modbus: palabras de los registros → lecturas canónicas, con el
// mapa del equipo (D-37), más las métricas derivadas. Función pura.
import {
  decodeRegister,
  registerWordCount,
  type Metric,
  type ModbusMap,
  type ModbusRegister,
  type Reading,
} from '@sri/shared';
import { canonicalReading, type ModbusInstallation } from './connector.ts';

/** Límite de palabras por petición: el protocolo admite 125; muchos equipos, menos. */
export const MAX_BLOCK_WORDS = 64;

/** Una petición `readHoldingRegisters` que cubre uno o varios registros del mapa. */
export interface ReadBlock {
  address: number;
  wordCount: number;
  registers: ModbusRegister[];
}

/**
 * Agrupa los registros en el menor número de peticiones: se unen si entre uno y
 * el siguiente hay como mucho `maxGapWords` palabras sin mapear y el bloque no
 * pasa de `maxBlockWords` (D-71).
 */
export function planReadBlocks(
  registers: readonly ModbusRegister[],
  maxGapWords: number,
  maxBlockWords: number = MAX_BLOCK_WORDS,
): ReadBlock[] {
  const blocks: ReadBlock[] = [];
  const sorted = [...registers].sort((first, second) => first.address - second.address);
  for (const register of sorted) {
    const registerEnd = register.address + registerWordCount(register.type);
    const current = blocks.at(-1);
    if (current) {
      const gapWords = register.address - (current.address + current.wordCount);
      const mergedWordCount = registerEnd - current.address;
      if (gapWords <= maxGapWords && mergedWordCount <= maxBlockWords) {
        current.wordCount = mergedWordCount;
        current.registers.push(register);
        continue;
      }
    }
    blocks.push({ address: register.address, wordCount: registerEnd - register.address, registers: [register] });
  }
  return blocks;
}

/** Palabras de un bloque leído → palabras de cada registro, por su dirección. */
export function blockWordsByAddress(block: ReadBlock, words: readonly number[]): Map<number, number[]> {
  const wordsByAddress = new Map<number, number[]>();
  for (const register of block.registers) {
    const offset = register.address - block.address;
    wordsByAddress.set(register.address, words.slice(offset, offset + registerWordCount(register.type)));
  }
  return wordsByAddress;
}

export interface ModbusTranslationInput {
  building: string;
  installation: ModbusInstallation;
  map: ModbusMap;
  /** Dirección del registro → sus palabras de 16 bits, tal como se leyeron. */
  wordsByAddress: ReadonlyMap<number, readonly number[]>;
  /** ISO UTC de la lectura (los registros no traen hora). */
  timestamp: string;
}

export function modbusReadings(input: ModbusTranslationInput): Reading[] {
  const valueByMetric = new Map<Metric, number>();
  for (const register of input.map.registers) {
    if (register.metric === null) continue;
    const words = input.wordsByAddress.get(register.address);
    if (!words || words.length < registerWordCount(register.type)) continue;
    valueByMetric.set(register.metric, decodeRegister(register, words));
  }
  for (const derived of input.map.derived) {
    const parts = derived.sumOf.map((metric) => valueByMetric.get(metric));
    if (parts.every((part): part is number => part !== undefined)) {
      valueByMetric.set(
        derived.metric,
        parts.reduce((sum, part) => sum + part, 0),
      );
    }
  }
  return [...valueByMetric].map(([metric, value]) =>
    canonicalReading(input.building, input.installation, metric, value, input.timestamp),
  );
}
