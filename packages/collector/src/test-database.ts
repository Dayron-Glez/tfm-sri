// Para las pruebas de integración: una base `sri_test` propia, vacía en cada
// ejecución. Nunca se usan sri_real ni sri_sim. Si no hay Postgres, devuelve
// null y las pruebas se saltan (en la CI, el compose lo levanta).
import { openDatabase, type Database } from './db.ts';

export const TEST_DATABASE = 'sri_test';

export async function openTestDatabase(): Promise<Database | null> {
  const maintenance = openDatabase('postgres');
  try {
    const exists = await maintenance.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DATABASE]);
    if (exists.rowCount === 0) await maintenance.query(`CREATE DATABASE ${TEST_DATABASE}`);
  } catch {
    return null;
  } finally {
    await maintenance.end();
  }
  const database = openDatabase(TEST_DATABASE);
  await database.query('CREATE EXTENSION IF NOT EXISTS timescaledb');
  await database.query(
    'DROP TABLE IF EXISTS measurements, raw_messages, source_states, points, schema_migrations CASCADE',
  );
  return database;
}
