// Integración con TimescaleDB (sri_test). Se salta si no hay Postgres (pnpm infra:up).
// Todas las pruebas con base de datos van en este fichero: comparten sri_test y
// Vitest ejecuta los ficheros en paralelo.
import { afterAll, describe, expect, it } from 'vitest';
import { currentDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { TEST_DATABASE, openTestDatabase } from './test-database.ts';

const database = await openTestDatabase();

describe.skipIf(!database)('migraciones', () => {
  afterAll(() => database?.end());

  it('crean el esquema una sola vez', async () => {
    expect(await currentDatabase(database!)).toBe(TEST_DATABASE);
    expect(await migrate(database!)).toEqual(['001_esquema.sql']);
    expect(await migrate(database!)).toEqual([]);
  });

  it('measurements y raw_messages son hypertables', async () => {
    const result = await database!.query<{ hypertable_name: string }>(
      'SELECT hypertable_name FROM timescaledb_information.hypertables ORDER BY hypertable_name',
    );
    expect(result.rows.map((row) => row.hypertable_name)).toEqual(['measurements', 'raw_messages']);
  });
});
