import { isConnected, loadIngestSettings, loadMaps, loadProfile, type Metric, type Reading } from '@sri/shared';
import { buildRegisterImage, startModbusServer, type ModbusServer } from '@sri/simulator';
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { ModbusInstallation, SourceState } from './connector.ts';
import { blockWordsByAddress, modbusReadings, planReadBlocks } from './modbus.ts';
import { createModbusTcpConnector, withTimeoutRetries } from './modbus-tcp.ts';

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

describe('lecturas por bloques (D-71)', () => {
  const spans = (gap: number, maxWords?: number) =>
    planReadBlocks(inverterMap.registers, gap, maxWords).map((block) => [block.address, block.wordCount]);

  it('sin hueco permitido solo une los registros contiguos', () => {
    expect(spans(0)).toEqual([
      [32008, 3],
      [32064, 2],
      [32080, 2],
      [32087, 1],
      [32089, 1],
      [32106, 2],
      [32114, 2],
      [37113, 2],
      [37119, 4],
    ]);
  });

  it('con 16 palabras de hueco, el mapa del Huawei se lee en 3 peticiones', () => {
    expect(spans(16)).toEqual([
      [32008, 3],
      [32064, 52],
      [37113, 10],
    ]);
  });

  it('no pasa del límite de palabras por petición', () => {
    expect(spans(16, 20)).toEqual([
      [32008, 3],
      [32064, 18],
      [32087, 3],
      [32106, 10],
      [37113, 10],
    ]);
  });

  it('reparte las palabras del bloque entre sus registros', () => {
    const [block] = planReadBlocks(inverterMap.registers, 16).filter((candidate) => candidate.address === 32064);
    const words = Array.from({ length: block!.wordCount }, (_, index) => index);
    const byAddress = blockWordsByAddress(block!, words);
    expect(byAddress.get(32064)).toEqual([0, 1]);
    expect(byAddress.get(32087)).toEqual([23]);
    expect(byAddress.get(32114)).toEqual([50, 51]);
  });
});

describe('reintento tras timeout (D-71)', () => {
  const timedOut = { name: 'TransactionTimedOutError', message: 'Timed out', errno: 'ETIMEDOUT' };

  it('repite la petición si no respondió a tiempo', async () => {
    const read = vi.fn().mockRejectedValueOnce(timedOut).mockResolvedValueOnce('ok');
    await expect(withTimeoutRetries(read, 1)).resolves.toBe('ok');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('se rinde tras agotar los reintentos', async () => {
    const read = vi.fn().mockRejectedValue(timedOut);
    await expect(withTimeoutRetries(read, 1)).rejects.toBe(timedOut);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('no repite otros errores', async () => {
    const refused = new Error('connect ECONNREFUSED');
    const read = vi.fn().mockRejectedValue(refused);
    await expect(withTimeoutRetries(read, 3)).rejects.toBe(refused);
    expect(read).toHaveBeenCalledTimes(1);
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

  it('si el equipo rechaza el hueco de un bloque, lo lee registro a registro (D-71)', async () => {
    // El simulador responde «Illegal data address» fuera del mapa, como el equipo real.
    const gappyMaps = {
      ...maps,
      modbusById: new Map(maps.modbusById).set(inverterMap.id, { ...inverterMap, maxReadGapWords: 16 }),
    };
    const blocky = createModbusTcpConnector(
      { profile, installations: [testInverter], maps: gappyMaps, settings: loadIngestSettings() },
      { settleMilliseconds: 0 },
    );
    const readings: Reading[] = [];
    await blocky.start({ reading: (reading) => readings.push(reading), raw: () => {} });
    expect(valueOf(readings, 'load_power')).toBe(2100);
    expect(blocky.health()).toMatchObject({ connected: true, errors: 0 });
    await blocky.stop();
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
