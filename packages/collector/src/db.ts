// Conexión con las variables estándar de libpq (D-32): PGHOST, PGPORT, PGUSER,
// PGPASSWORD y PGDATABASE (sri_real | sri_sim). Los valores por defecto son los
// del compose, así que funciona sin .env.
import pg from 'pg';

export type Database = pg.Pool;
/** La base o una conexión suya: dentro de una transacción, la conexión. */
export type Queryable = pg.Pool | pg.PoolClient;

export function openDatabase(database?: string): Database {
  return new pg.Pool({
    host: process.env.PGHOST ?? 'localhost',
    port: Number(process.env.PGPORT ?? 5432),
    user: process.env.PGUSER ?? 'sri',
    password: process.env.PGPASSWORD ?? 'sri_dev',
    database: database ?? process.env.PGDATABASE ?? 'sri_sim',
    max: 4,
  });
}

/** El nombre lo da la propia base de datos, no la variable de entorno. */
export async function currentDatabase(database: Database): Promise<string> {
  const result = await database.query<{ name: string }>('SELECT current_database() AS name');
  const name = result.rows[0]?.name;
  if (!name) throw new Error('No se pudo saber a qué base de datos está conectado');
  return name;
}
