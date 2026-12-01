// Para las pruebas de integración: una base propia de cada paquete, vacía en cada
// ejecución. Nunca se usan sri_real ni sri_sim. Si no hay Postgres, devuelve
// null y las pruebas se saltan (en la CI, el compose lo levanta). Cada paquete
// usa un nombre distinto: Vitest ejecuta los ficheros en paralelo y, con la
// misma base, uno borraría las tablas del otro.
import { openDatabase, type Database } from './db.ts';

export const TEST_DATABASE = 'sri_test';

export async function openTestDatabase(name: string = TEST_DATABASE): Promise<Database | null> {
  if (!/^sri_test\w*$/.test(name)) throw new Error(`Las pruebas solo usan bases sri_test*, no «${name}»`);
  const maintenance = openDatabase('postgres');
  try {
    const exists = await maintenance.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (exists.rowCount === 0) await maintenance.query(`CREATE DATABASE ${name}`);
  } catch {
    return null;
  } finally {
    await maintenance.end();
  }
  const database = openDatabase(name);
  await database.query('CREATE EXTENSION IF NOT EXISTS timescaledb');
  await database.query(
    'DROP TABLE IF EXISTS measurements, raw_messages, source_states, points, schema_migrations CASCADE',
  );
  return database;
}
