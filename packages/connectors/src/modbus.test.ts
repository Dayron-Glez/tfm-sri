import { isConnected, loadIngestSettings, loadMaps, loadProfile, type Metric, type Reading } from '@sri/shared';
import { buildRegisterImage, startModbusServer, type ModbusServer } from '@sri/simulator';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ModbusInstallation, SourceState } from './connector.ts';
import { modbusReadings } from './modbus.ts';
import { createModbusTcpConnector } from './modbus-tcp.ts';

const maps = loadMaps();
const profile = loadProfile('seville-house');
const inverter = profile.installations
  .filter(isConnected)
  .find((installation): installation is ModbusInstallation => installation.connector === 'modbus-tcp')!;
const inverterMap = maps.modbusById.get(inverter.source.map)!;

// Canónico: grid_power positivo = importación (el medidor de Huawei lo da al revés).
const simulatedValues: Partial<Record<Metric, number>> = {
  pv_power: 1800,
  grid_power: 300,
  energy: 1234.56,
  grid_import_energy: 24707.33,
  grid_export_energy: 23611,
};
const image = buildRegisterImage(inverterMap, (metric) => simulatedValues[metric]);
const wordsByAddress = new Map(
  inverterMap.registers.map((register) => [
    register.address,
    [image.get(register.address) ?? 0, image.get(register.address + 1) ?? 0],
  ]),
);

const valueOf = (readings: Reading[], metric: Metric) => readings.find((reading) => reading.metric === metric)?.value;

describe('traducción de Modbus', () => {
  const readings = modbusReadings({
    building: profile.building,
    installation: inverter,
    map: inverterMap,
    wordsByAddress,
    timestamp: '2026-11-21T12:00:00.000Z',
  });

  it('recupera los valores canónicos que expone el simulador, con el signo del medidor corregido', () => {
    expect(valueOf(readings, 'pv_power')).toBe(1800);
    expect(valueOf(readings, 'grid_power')).toBe(300);
    expect(valueOf(readings, 'energy')).toBeCloseTo(1234.56, 2);
    expect(valueOf(readings, 'grid_import_energy')).toBeCloseTo(24707.33, 2);
    expect(valueOf(readings, 'grid_export_energy')).toBeCloseTo(23611, 2);
  });

  it('los registros sin métrica (alarmas, temperatura) no generan lecturas', () => {
    expect(readings.map((reading) => reading.metric).sort()).toEqual([
      'energy',
      'grid_export_energy',
      'grid_import_energy',
      'grid_power',
      'load_power',
      'pv_power',
    ]);
  });

  it('calcula las métricas derivadas: consumo = FV + red', () => {
    expect(valueOf(readings, 'load_power')).toBe(2100);
  });

  it('sin un registro no hay su métrica ni las derivadas que dependen de él', () => {
    const withoutMeter = new Map(wordsByAddress);
    withoutMeter.delete(37113);
    const partial = modbusReadings({
      building: profile.building,
      installation: inverter,
      map: inverterMap,
      wordsByAddress: withoutMeter,
      timestamp: '2026-11-21T12:00:00.000Z',
    });
    expect(partial.map((reading) => reading.metric).sort()).toEqual([
      'energy',
      'grid_export_energy',
      'grid_import_energy',
      'pv_power',
    ]);
  });
});

describe('adaptador modbus-tcp con el servidor del simulador', () => {
  const testPort = 15_020;
  let server: ModbusServer | undefined;
  const testInverter: ModbusInstallation = {
    ...inverter,
    source: { ...inverter.source, host: '127.0.0.1', port: testPort, every: '1s' },
  };
  const connector = createModbusTcpConnector(
    { profile, installations: [testInverter], maps, settings: loadIngestSettings() },
    { settleMilliseconds: 0 },
  );

  afterAll(async () => {
    await connector.stop();
    await server?.close();
  });

  it('lee el inversor y guarda los registros crudos', async () => {
    server = await startModbusServer('127.0.0.1', testPort, image);
    const readings: Reading[] = [];
    const sources: string[] = [];
    await connector.start({ reading: (reading) => readings.push(reading), raw: (raw) => sources.push(raw.source) });
    expect(valueOf(readings, 'load_power')).toBe(2100);
    expect(readings.every((reading) => reading.origin === 'measured' && reading.zone === '*')).toBe(true);
    expect(sources).toContain(`127.0.0.1:${testPort}/0`);
    expect(connector.health()).toMatchObject({ connected: true, errors: 0 });
  });

  it('si el equipo no responde, cuenta el error y no se cae', async () => {
    const unreachable = createModbusTcpConnector(
      {
        profile,
        installations: [{ ...testInverter, source: { ...testInverter.source, port: testPort + 1 } }],
        maps,
        settings: loadIngestSettings(),
      },
      { settleMilliseconds: 0 },
    );
    const states: SourceState[] = [];
    await unreachable.start({ reading: () => {}, raw: () => {}, sourceState: (change) => states.push(change.state) });
    expect(unreachable.health()).toMatchObject({ connected: false, errors: 1 });
    // 127.0.0.1 está en la interfaz de bucle local: hay red, falla el equipo.
    expect(states).toEqual(['device-down']);
    await unreachable.stop();
  });

  it('si desaparece la red del equipo, no intenta conectar y lee en cuanto vuelve (D-70)', async () => {
    let networkUp = true;
    const loopback = { address: '127.0.0.1', netmask: '255.0.0.0' };
    const flaky = createModbusTcpConnector(
      { profile, installations: [testInverter], maps, settings: loadIngestSettings() },
      { settleMilliseconds: 0, localAddresses: () => (networkUp ? [loopback] : []) },
    );
    const states: SourceState[] = [];
    await flaky.start({ reading: () => {}, raw: () => {}, sourceState: (change) => states.push(change.state) });
    networkUp = false;
    await vi.waitFor(() => expect(states).toEqual(['reading', 'network-down']), { timeout: 3_000 });
    expect(flaky.health()).toMatchObject({ connected: false, errors: 0 });
    networkUp = true;
    await vi.waitFor(() => expect(states).toEqual(['reading', 'network-down', 'reading']), { timeout: 3_000 });
    await flaky.stop();
  });
});
