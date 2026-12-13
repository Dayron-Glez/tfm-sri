// Un backfill completo en sri_sim (D-11), de la configuración a la base: lo que hacen la CLI
// (`pnpm backfill`) y la demo del despliegue (D-117). Carga el perfil, los mapas, el escenario y, si lo
// sigue, su diario; crea el esquema si hace falta y escribe las lecturas por lotes.
import {
  checkProfileMaps,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenario,
  loadScenarioDiary,
} from '@sri/shared';
import { assertBackfillDatabase, runBackfill } from './backfill-run.ts';
import { currentDatabase, type Database } from './db.ts';
import { migrate } from './migrate.ts';
import { MeasurementWriter } from './writer.ts';

export interface BackfillJob {
  building: string;
  scenario: string;
  from: Date;
  to: Date;
  stepSeconds: number;
  seed?: number | undefined;
  /** Guardar también los mensajes nativos (por defecto no: ocupan y no aportan en simulación). */
  includeRaw?: boolean | undefined;
  /** El diario de un escenario que lo sigue; sin él, docs/escenarios.csv. */
  diaryPath?: string | undefined;
}

export interface BackfillCounts {
  readings: number;
  /** Las medidas que se han escrito; las que ya estaban se ignoran. */
  measurements: number;
}

export async function backfillIntoDatabase(database: Database, job: BackfillJob): Promise<BackfillCounts> {
  const profile = loadProfile(job.building);
  const maps = loadMaps();
  const missingMaps = checkProfileMaps(profile, maps);
  if (missingMaps.length > 0) throw new Error(`Faltan mapas:\n${missingMaps.join('\n')}`);
  const scenario = loadScenario(job.scenario);

  assertBackfillDatabase(await currentDatabase(database));
  await migrate(database);
  const writer = new MeasurementWriter(database, { flushMilliseconds: 60_000, maxBatchRows: 20_000 });
  const { readings } = await runBackfill(
    {
      profile,
      scenario,
      ...(scenario.diary ? { diary: loadScenarioDiary(job.diaryPath) } : {}),
      maps,
      settings: loadIngestSettings(),
      from: job.from,
      to: job.to,
      stepSeconds: job.stepSeconds,
      ...(job.seed === undefined ? {} : { seed: job.seed }),
      includeRaw: job.includeRaw ?? false,
    },
    {
      reading: (reading) => writer.add(reading),
      raw: (message) => writer.addRaw(message),
      flush: () => writer.flush(),
    },
  );
  await writer.close();
  return { readings, measurements: writer.counts.measurements };
}
