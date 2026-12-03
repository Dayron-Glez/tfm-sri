// Backfill acelerado en sri_sim (D-11): semanas de simulación escritas en canónico.
//
//   pnpm backfill -- --building seville-house --scenario basic_house --from 2026-10-01 --days 42
//
// Se niega a escribir en otra base que no sea sri_sim, lo diga o no PGDATABASE.
import { parseArgs } from 'node:util';
import {
  checkProfileMaps,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenario,
  loadScenarioDiary,
} from '@sri/shared';
import { assertBackfillDatabase, runBackfill } from './backfill-run.ts';
import { currentDatabase, openDatabase } from './db.ts';
import { migrate } from './migrate.ts';
import { MeasurementWriter } from './writer.ts';

const DAY_MILLISECONDS = 86_400_000;

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'seville-house' },
    scenario: { type: 'string', default: 'basic_house' },
    from: { type: 'string' },
    days: { type: 'string', default: '42' },
    'step-seconds': { type: 'string', default: '5' },
    seed: { type: 'string' },
    raw: { type: 'boolean', default: false },
  },
});

const profile = loadProfile(options.building);
const maps = loadMaps();
const missingMaps = checkProfileMaps(profile, maps);
if (missingMaps.length > 0) throw new Error(`Faltan mapas:\n${missingMaps.join('\n')}`);
const scenario = loadScenario(options.scenario);
const days = Number(options.days);
// Por defecto, las últimas `days` semanas completas hasta hoy a las 00:00 UTC.
const today = Math.floor(Date.now() / DAY_MILLISECONDS) * DAY_MILLISECONDS;
const from = options.from ? new Date(`${options.from}T00:00:00Z`) : new Date(today - days * DAY_MILLISECONDS);
const to = new Date(from.getTime() + days * DAY_MILLISECONDS);

const database = openDatabase();
assertBackfillDatabase(await currentDatabase(database));
await migrate(database);
const writer = new MeasurementWriter(database, { flushMilliseconds: 60_000, maxBatchRows: 20_000 });

console.log(
  `[backfill] ${profile.building}, escenario ${options.scenario}: ${from.toISOString()} → ${to.toISOString()} en sri_sim`,
);
const startedAt = Date.now();
const { readings } = await runBackfill(
  {
    profile,
    scenario,
    ...(scenario.diary ? { diary: loadScenarioDiary() } : {}),
    maps,
    settings: loadIngestSettings(),
    from,
    to,
    stepSeconds: Number(options['step-seconds']),
    ...(options.seed ? { seed: Number(options.seed) } : {}),
    includeRaw: options.raw,
  },
  {
    reading: (reading) => writer.add(reading),
    raw: (message) => writer.addRaw(message),
    flush: () => writer.flush(),
  },
);
await writer.close();
await database.end();
console.log(
  `[backfill] ${readings} lecturas generadas, ${writer.counts.measurements} medidas nuevas ` +
    `(las repetidas se ignoran) en ${Math.round((Date.now() - startedAt) / 1000)} s`,
);
