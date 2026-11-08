// Traducción de Modbus: palabras de los registros → lecturas canónicas, con el
// mapa del equipo (D-37), más las métricas derivadas. Función pura.
import { decodeRegister, registerWordCount, type Metric, type ModbusMap, type Reading } from '@sri/shared';
import { canonicalReading, type ModbusInstallation } from './connector.ts';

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
