// La demo del despliegue (D-117, #202): rellena sri_sim con la campaña simulada de config/demo.yaml y
// termina. Es el servicio `demo-seed` del perfil `demo` del Compose.
//
//   node packages/collector/src/demo-seed.ts
//
// Si la campaña ya está entera en la base, no hace nada: no la duplica ni la vuelve a generar. Si un
// arranque anterior se cortó a medias, la completa; las medidas repetidas se ignoran.
import { demoDiaryPath, loadDemoConfig } from '@sri/shared';
import { BACKFILL_DATABASE } from './backfill-run.ts';
import { backfillIntoDatabase } from './backfill-job.ts';
import { openDatabase, type Database } from './db.ts';
import { migrate } from './migrate.ts';

const DAY_MILLISECONDS = 86_400_000;

/** La última medida del edificio, o null si no tiene ninguna. */
async function lastMeasurement(database: Database, building: string): Promise<Date | null> {
  const result = await database.query<{ last: Date | null }>(
    `SELECT max(m.ts) AS last FROM measurements m JOIN points p ON p.id = m.point_id WHERE p.building = $1`,
    [building],
  );
  return result.rows[0]?.last ?? null;
}

const demo = loadDemoConfig();
const from = new Date(`${demo.from}T00:00:00Z`);
const to = new Date(from.getTime() + demo.days * DAY_MILLISECONDS);

const database = openDatabase(BACKFILL_DATABASE);
try {
  await migrate(database);
  const last = await lastMeasurement(database, demo.building);
  // Entera si llega al último día: algunas series se leen cada pocas horas y no acaban justo en `to`.
  if (last !== null && last.getTime() >= to.getTime() - DAY_MILLISECONDS) {
    console.log(`[demo] ${demo.building} ya tiene la campaña simulada en sri_sim: no se genera de nuevo`);
  } else {
    console.log(
      `[demo] ${demo.building}, escenario ${demo.scenario} (semilla ${demo.seed}): ` +
        `${from.toISOString()} → ${to.toISOString()} en sri_sim`,
    );
    const startedAt = Date.now();
    const counts = await backfillIntoDatabase(database, {
      building: demo.building,
      scenario: demo.scenario,
      from,
      to,
      stepSeconds: demo.stepSeconds,
      seed: demo.seed,
      diaryPath: demoDiaryPath(demo),
    });
    console.log(
      `[demo] ${counts.readings} lecturas, ${counts.measurements} medidas nuevas ` +
        `en ${Math.round((Date.now() - startedAt) / 1000)} s`,
    );
  }
} finally {
  await database.end();
}
