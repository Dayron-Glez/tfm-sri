import { decodeRegister, loadMaps, type Metric } from '@sri/shared';
import Modbus from 'modbus-serial';
import { describe, expect, it } from 'vitest';
import { buildRegisterImage, decodeAllRegisters, startModbusServer } from './modbus.ts';

const maps = loadMaps();

describe('inversor Modbus TCP', () => {
  const inverterMap = maps.modbusById.get('huawei-sun2000-l1')!;
  const canonicalValues: Partial<Record<Metric, number>> = {
    pv_power: 3200,
    grid_power: -2650,
    energy: 8123.45,
    grid_import_energy: 24707.33,
    grid_export_energy: 23611,
  };
  const valueOf = (metric: Metric) => canonicalValues[metric];

  it('la imagen de registros se decodifica a los valores canónicos', () => {
    const image = buildRegisterImage(inverterMap, valueOf);
    const values = decodeAllRegisters(inverterMap, (address, length) =>
      Array.from({ length }, (_, offset) => image.get(address + offset) ?? 0),
    );
    expect(values.active_power).toBe(3200);
    expect(values.meter_active_power).toBe(-2650);
    expect(values.accumulated_yield_energy).toBeCloseTo(8123.45, 2);
    expect(values.grid_accumulated_energy).toBeCloseTo(24707.33, 2);
    expect(values.grid_exported_energy).toBeCloseTo(23611, 2);
    expect(values.internal_temperature).toBe(35);
  });

  it('un cliente Modbus lee el servidor simulado', async () => {
    const port = 15_000 + Math.floor(Math.random() * 1000);
    const server = await startModbusServer('127.0.0.1', port, buildRegisterImage(inverterMap, valueOf));
    const client = new Modbus.default();
    try {
      await client.connectTCP('127.0.0.1', { port });
      client.setID(0);
      const activePower = inverterMap.registers.find((register) => register.name === 'active_power')!;
      const response = await client.readHoldingRegisters(activePower.address, 2);
      expect(decodeRegister(activePower, response.data)).toBe(3200);
      await expect(client.readHoldingRegisters(40000, 1)).rejects.toThrow();
    } finally {
      client.close(() => {});
      await server.close();
    }
  });
});
