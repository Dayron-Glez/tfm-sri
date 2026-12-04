// Integración con TimescaleDB (sri_test). Se salta si no hay Postgres (pnpm infra:up).
// Todas las pruebas con base de datos van en este fichero: comparten sri_test y
// Vitest ejecuta los ficheros en paralelo.
import { loadMaps, loadProfile, type Reading } from '@sri/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { currentDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { seriesStatus } from './series-status.ts';
import { TEST_DATABASE, openTestDatabase } from './test-database.ts';
import { MeasurementWriter } from './writer.ts';

const database = await openTestDatabase();
afterAll(() => database?.end());

const reading = (overrides: Partial<Reading>): Reading => ({
  ts: '2026-11-21T10:00:00.000Z',
  building: 'seville-house',
  zone: 'living_room',
  installation: 'living_room_environment',
  installationType: 'environment_sensor',
  metric: 'temperature',
  value: 21,
  unit: '°C',
  origin: 'simulated',
  quality: 'ok',
  ...overrides,
});

describe.skipIf(!database)('migraciones', () => {
  it('crean el esquema una sola vez', async () => {
    expect(await currentDatabase(database!)).toBe(TEST_DATABASE);
    expect(await migrate(database!)).toEqual(['001_esquema.sql', '002_estado_fuentes.sql']);
    expect(await migrate(database!)).toEqual([]);
  });

  it('measurements y raw_messages son hypertables', async () => {
    const result = await database!.query<{ hypertable_name: string }>(
      'SELECT hypertable_name FROM timescaledb_information.hypertables ORDER BY hypertable_name',
    );
    expect(result.rows.map((row) => row.hypertable_name)).toEqual(['measurements', 'raw_messages']);
  });
});

describe.skipIf(!database)('escritura', () => {
  const writer = database ? new MeasurementWriter(database, { flushMilliseconds: 60_000 }) : undefined;

  it('crea un punto por serie y escribe las medidas', async () => {
    writer!.add(reading({ value: 21 }));
    writer!.add(reading({ ts: '2026-11-21T10:05:00.000Z', value: 21.4, quality: 'suspect' }));
    writer!.add(reading({ metric: 'humidity', unit: '%', value: 50 }));
    await writer!.flush();
    expect(writer!.counts.measurements).toBe(3);
    const points = await database!.query('SELECT metric, origin FROM points ORDER BY metric');
    expect(points.rows).toEqual([
      { metric: 'humidity', origin: 'simulated' },
      { metric: 'temperature', origin: 'simulated' },
    ]);
  });

  it('una medida repetida no sobrescribe la primera', async () => {
    writer!.add(reading({ value: 99 }));
    await writer!.flush();
    const result = await database!.query<{ value: number }>(
      `SELECT value FROM measurements m JOIN points p ON p.id = m.point_id
       WHERE p.metric = 'temperature' AND m.ts = '2026-11-21T10:00:00Z'`,
    );
    expect(result.rows).toEqual([{ value: 21 }]);
    expect(writer!.counts.measurements).toBe(3);
  });

  it('el mismo sensor medido y simulado son dos puntos: el histórico no se mezcla (D-28)', async () => {
    writer!.add(reading({ origin: 'measured', value: 20.8 }));
    await writer!.flush();
    const result = await database!.query<{ origin: string }>(
      `SELECT origin FROM points WHERE installation = 'living_room_environment' AND metric = 'temperature' ORDER BY origin`,
    );
    expect(result.rows.map((row) => row.origin)).toEqual(['measured', 'simulated']);
  });

  it('guarda los mensajes crudos tal como llegaron', async () => {
    writer!.addRaw({
      receivedAt: '2026-11-21T10:00:00.000Z',
      connector: 'mqtt-z2m',
      source: 'zigbee2mqtt/living_room_co2',
      payload: { co2: 712, linkquality: 120 },
    });
    await writer!.close();
    const result = await database!.query<{ payload: unknown }>('SELECT payload FROM raw_messages');
    expect(result.rows).toEqual([{ payload: { co2: 712, linkquality: 120 } }]);
  });

  it('guarda los cambios de estado de las fuentes (D-70)', async () => {
    writer!.addSourceState({
      at: '2026-11-21T10:00:30.000Z',
      building: 'seville-house',
      installation: 'pv_inverter',
      connector: 'modbus-tcp',
      state: 'network-down',
    });
    await writer!.flush();
    const result = await database!.query<{ installation: string; state: string }>(
      'SELECT installation, state FROM source_states',
    );
    expect(result.rows).toEqual([{ installation: 'pv_inverter', state: 'network-down' }]);
  });
});

describe.skipIf(!database)('estado de las series (pnpm gaps y la API)', () => {
  it('da por serie esperada los datos, el último, los huecos y el estado de la fuente', async () => {
    const writer = new MeasurementWriter(database!, { flushMilliseconds: 60_000 });
    writer.addSourceState({
      at: '2026-11-21T10:01:00.000Z',
      building: 'seville-house',
      installation: 'inverter',
      connector: 'modbus-tcp',
      state: 'reading',
    });
    await writer.close();
    const { series: statuses, sourceStates } = await seriesStatus(database!, {
      profile: loadProfile('seville-house'),
      maps: loadMaps(),
      settings: { gapTolerance: 2, maxRecoverySeconds: 300 },
      from: Date.parse('2026-11-21T10:00:00Z'),
      to: Date.parse('2026-11-21T10:10:00Z'),
    });
    expect(sourceStates).toBe(true);
    const temperature = statuses.find(
      (item) => item.installation === 'living_room_environment' && item.metric === 'temperature',
    );
    // Las dos medidas simuladas de la sección «escritura»; la medida no cuenta: el perfil dice que es virtual.
    expect(temperature).toMatchObject({ origin: 'simulated', samples: 2, suspectSamples: 1 });
    expect(temperature?.lastAt).toBe(Date.parse('2026-11-21T10:05:00Z'));
    expect(statuses.find((item) => item.installation === 'inverter')?.sourceState).toBe('reading');
    // El inversor da un dato cada 30 s: sin ninguno, los 10 min son un hueco.
    const empty = statuses.find((item) => item.installation === 'inverter' && item.metric === 'pv_power');
    expect(empty).toMatchObject({ samples: 0, lastAt: null });
    expect(empty?.gaps).toHaveLength(1);
  });
});
