import { describe, expect, it } from 'vitest';
import {
  FileMapSchema,
  ModbusMapSchema,
  decodeRegister,
  encodeRegister,
  fileMapMetrics,
  httpUrl,
  loadMaps,
  readHttpFields,
  type ModbusRegister,
} from './maps.ts';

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
    expect(maps.httpById.has('open-meteo')).toBe(true);
    expect(maps.fileById.has('fusionsolar')).toBe(true);
  });
});

describe('mapa HTTP de Open-Meteo', () => {
  const openMeteo = loadMaps().httpById.get('open-meteo')!;
  const vars = ['temperature_2m', 'shortwave_radiation'];
  // Respuesta real del 08/11/2026 (anexo L).
  const response = {
    latitude: 37.364082,
    longitude: -5.956622,
    timezone: 'GMT',
    current_units: { time: 'iso8601', interval: 'seconds', temperature_2m: '°C', shortwave_radiation: 'W/m²' },
    current: { time: '2026-11-08T17:30', interval: 900, temperature_2m: 22.8, shortwave_radiation: 0.0 },
  };

  it('forma la URL con la ubicación y las variables del perfil', () => {
    expect(httpUrl(openMeteo, { lat: 37.39, lon: -5.98 }, vars)).toBe(
      'https://api.open-meteo.com/v1/forecast?latitude=37.39&longitude=-5.98&current=temperature_2m,shortwave_radiation&timezone=UTC',
    );
  });

  it('lee los valores en canónico y la hora en UTC', () => {
    expect(readHttpFields(openMeteo, response, vars)).toEqual({
      observedAt: '2026-11-08T17:30:00.000Z',
      values: [
        { metric: 'temperature', value: 22.8 },
        { metric: 'solar_radiation', value: 0 },
      ],
    });
  });

  it('solo lee las variables pedidas y descarta las que no son números', () => {
    const partial = { current: { time: '2026-11-08T17:30', temperature_2m: null, shortwave_radiation: 12 } };
    expect(readHttpFields(openMeteo, partial, vars).values).toEqual([{ metric: 'solar_radiation', value: 12 }]);
    expect(readHttpFields(openMeteo, response, ['temperature_2m']).values).toHaveLength(1);
    expect(readHttpFields(openMeteo, 'no es JSON', vars)).toEqual({ observedAt: null, values: [] });
  });
});

describe('mapas de ficheros exportados', () => {
  const base = {
    id: 'export',
    description: 'Exportación de prueba',
    source: { reference: 'prueba', verified: false },
    format: 'xlsx',
    sheet: '5 minutes',
    headerRow: 4,
    timeColumn: 'Start Time',
    deviceColumn: 'ManageObject',
    intervalSeconds: 300,
    devices: [
      { id: 'inverter', match: '^[^/]+$', columns: [{ header: 'Active power(kW)', metric: 'pv_power', factor: 1000 }] },
      {
        id: 'meter',
        match: '/Power Sensor$',
        columns: [{ header: 'Active power(W)', metric: 'grid_power', sign: -1 }],
      },
    ],
    derived: [{ metric: 'load_power', sumOf: ['pv_power', 'grid_power'] }],
  };

  it('valida y da las métricas de todas las columnas y las derivadas', () => {
    const map = FileMapSchema.parse(base);
    expect(map.devices[1]?.columns[0]).toMatchObject({ factor: 1, sign: -1 });
    expect(fileMapMetrics(map).sort()).toEqual(['grid_power', 'load_power', 'pv_power']);
  });

  it('rechaza una derivada sin columna y un match que no es una expresión regular', () => {
    expect(() =>
      FileMapSchema.parse({ ...base, derived: [{ metric: 'load_power', sumOf: ['pv_power', 'energy'] }] }),
    ).toThrow('ninguna columna da');
    expect(() =>
      FileMapSchema.parse({ ...base, devices: [{ id: 'x', match: '(', columns: base.devices[0]!.columns }] }),
    ).toThrow('expresión regular');
  });
});
