// Integración con TimescaleDB (sri_test). Se salta si no hay Postgres (pnpm infra:up).
// Todas las pruebas con base de datos van en este fichero: comparten sri_test y
// Vitest ejecuta los ficheros en paralelo.
import ExcelJS from 'exceljs';
import { loadIngestSettings, loadMaps, loadProfile, type Reading } from '@sri/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { currentDatabase } from './db.ts';
import { importExports } from './file-import.ts';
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

describe.skipIf(!database)('importación de FusionSolar (D-97)', () => {
  // seville-house ya tiene el respaldo de FusionSolar en el inversor.
  const profile = loadProfile('seville-house');
  const withoutBackup = {
    ...profile,
    installations: profile.installations.map((installation) =>
      installation.id === 'inverter' ? { ...installation, fileBackup: undefined } : installation,
    ),
  };
  const modbus = (ts: string, metric: Reading['metric'], value: number): Reading =>
    reading({
      ts,
      zone: '*',
      installation: 'inverter',
      installationType: 'pv_inverter',
      metric,
      value,
      unit: 'W',
      origin: 'measured',
    });

  // Hora local de Madrid (UTC+1): de 11:00 a 11:20, una fila cada 5 min.
  function sheet(
    header: string[],
    device: string,
    row: (index: number) => number[],
    date = '2026-12-02',
  ): ExcelJS.Worksheet {
    const worksheet = new ExcelJS.Workbook().addWorksheet('5 minutes');
    worksheet.addRows([['Time range:'], ['Export time:'], ['N/A']]);
    worksheet.addRow(['Site Name', 'Management Domain', 'ManageObject', 'Start Time', ...header]);
    for (let index = 0; index <= 4; index++) {
      worksheet.addRow(['PLANTA', '/d', device, `${date} 11:${String(index * 5).padStart(2, '0')}:00`, ...row(index)]);
    }
    return worksheet;
  }
  const sheets = [
    {
      name: 'inversor.xlsx',
      worksheet: sheet(['Active power(kW)', 'Total yield(kWh)'], 'SN1', (index) => [1 + index / 10, 100 + index]),
    },
    {
      name: 'medidor.xlsx',
      worksheet: sheet(
        ['Active power(W)', 'Positive active energy(kWh)', 'Negative active energy(kWh)'],
        'SN1/Power Sensor',
        () => [-200, 50, 60],
      ),
    },
  ];
  const run = () =>
    importExports(database!, {
      profile,
      maps: loadMaps(),
      settings: loadIngestSettings(),
      installationId: 'inverter',
      sheets,
      importedAt: '2026-12-05T12:00:00.000Z',
    });

  it('rellena solo el hueco de Modbus, y reimportar no escribe nada', async () => {
    const writer = new MeasurementWriter(database!, { flushMilliseconds: 60_000 });
    // Modbus lee el inversor (no el medidor) hasta las 10:00:30 UTC y vuelve a las 10:20.
    for (const ts of ['2026-12-02T10:00:00.000Z', '2026-12-02T10:00:30.000Z', '2026-12-02T10:20:00.000Z']) {
      writer.add(modbus(ts, 'pv_power', 900));
      writer.add({ ...modbus(ts, 'energy', 100), unit: 'kWh' });
      writer.add(modbus(ts, 'load_power', 1100));
    }
    await writer.flush();

    const first = await run();
    // 5 filas × 6 métricas (2 del inversor, 3 del medidor y load_power).
    expect(first.read).toBe(30);
    const rows = await database!.query<{ metric: string; t: string; value: number }>(
      `SELECT p.metric, to_char(m.ts AT TIME ZONE 'UTC', 'HH24:MI') AS t, m.value FROM measurements m
       JOIN points p ON p.id = m.point_id WHERE p.installation = 'inverter' AND p.metric = 'pv_power' ORDER BY m.ts`,
    );
    // Las 10:00 y las 10:20 ya las tiene Modbus: se quedan como estaban.
    expect(rows.rows.map((row) => `${row.t}=${row.value}`)).toEqual([
      '10:00=900',
      '10:00=900',
      '10:05=1100',
      '10:10=1200',
      '10:15=1300',
      '10:20=900',
    ]);
    // pv_power, energy y load_power, solo las 3 filas del hueco; las del medidor, las 5.
    expect(first.written).toBe(3 * 3 + 3 * 5);
    const load = await database!.query(
      `SELECT m.value FROM measurements m JOIN points p ON p.id = m.point_id
       WHERE p.installation = 'inverter' AND p.metric = 'load_power' AND m.ts = '2026-12-02T10:05:00Z'`,
    );
    expect(load.rows).toEqual([{ value: 1300 }]);
    const raw = await database!.query("SELECT count(*)::int AS n FROM raw_messages WHERE connector = 'file-import'");
    // Las filas del inversor de las 10:00 y las 10:20 no aportan nada: sin su mensaje crudo.
    expect(raw.rows[0]).toEqual({ n: 3 + 5 });

    const second = await run();
    expect(second.written).toBe(0);
    const rawAgain = await database!.query(
      "SELECT count(*)::int AS n FROM raw_messages WHERE connector = 'file-import'",
    );
    expect(rawAgain.rows[0]).toEqual({ n: 3 + 5 });
  });

  it('si falla a medias no queda nada escrito: medidas y crudos van en una transacción', async () => {
    const otherDay = [
      {
        name: 'inversor-3.xlsx',
        worksheet: sheet(['Active power(kW)', 'Total yield(kWh)'], 'SN1', () => [1, 2], '2026-12-03'),
      },
    ];
    await database!.query('ALTER TABLE raw_messages RENAME TO raw_messages_off');
    try {
      await expect(
        importExports(database!, {
          profile,
          maps: loadMaps(),
          settings: loadIngestSettings(),
          installationId: 'inverter',
          sheets: otherDay,
          importedAt: '2026-12-05T12:00:00.000Z',
        }),
      ).rejects.toThrow();
    } finally {
      await database!.query('ALTER TABLE raw_messages_off RENAME TO raw_messages');
    }
    const written = await database!.query(
      "SELECT count(*)::int AS n FROM measurements WHERE ts >= '2026-12-03T00:00:00Z' AND ts < '2026-12-04T00:00:00Z'",
    );
    expect(written.rows[0]).toEqual({ n: 0 });
  });

  it('una instalación sin respaldo por ficheros no se importa', async () => {
    await expect(
      importExports(database!, {
        profile: withoutBackup,
        maps: loadMaps(),
        settings: loadIngestSettings(),
        installationId: 'inverter',
        sheets,
        importedAt: '2026-12-05T12:00:00.000Z',
      }),
    ).rejects.toThrow('no tiene respaldo por ficheros');
  });
});
