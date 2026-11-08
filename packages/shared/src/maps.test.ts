import { describe, expect, it } from 'vitest';
import { ModbusMapSchema, decodeRegister, encodeRegister, loadMaps, type ModbusRegister } from './maps.ts';

const registerOf = (type: ModbusRegister['type'], gain = 1, sign: 1 | -1 = 1): ModbusRegister => ({
  name: 'r',
  address: 0,
  type,
  gain,
  unit: 'W',
  metric: 'power',
  sign,
});

describe('registros Modbus', () => {
  it.each([
    ['u16', 1, 1, 1234],
    ['i16', 1, 1, -1234],
    ['u32', 100, 1, 12345.67],
    ['i32', 1, 1, -3500],
    ['i32', 1, -1, 2100],
  ] as const)('%s con ganancia %d y signo %d: codifica y decodifica %d', (type, gain, sign, value) => {
    const register = registerOf(type, gain, sign);
    expect(decodeRegister(register, encodeRegister(register, value))).toBeCloseTo(value, 2);
  });

  it('usa big-endian con la palabra alta primero', () => {
    expect(encodeRegister(registerOf('i32'), -2)).toEqual([0xffff, 0xfffe]);
    expect(encodeRegister(registerOf('u32'), 70000)).toEqual([1, 4464]);
  });

  it('el signo invierte el convenio (medidor de Huawei: positivo = exportación)', () => {
    expect(encodeRegister(registerOf('i32', 1, -1), 1500)).toEqual(encodeRegister(registerOf('i32'), -1500));
  });

  it('rechaza registros que se solapan', () => {
    const result = ModbusMapSchema.safeParse({
      id: 'x',
      description: 'x',
      source: { reference: 'x', verified: false },
      function: 'holding',
      registers: [
        { name: 'a', address: 100, type: 'i32', gain: 1, unit: 'W', metric: 'power' },
        { name: 'b', address: 101, type: 'u16', gain: 1, unit: '', metric: null },
      ],
    });
    expect(result.success).toBe(false);
  });
});

describe('config/mapas', () => {
  it('todos los mapas validan', () => {
    const maps = loadMaps();
    expect(maps.z2mByModel.size).toBeGreaterThan(0);
    expect(maps.modbusById.has('huawei-sun2000-l1')).toBe(true);
  });
});
