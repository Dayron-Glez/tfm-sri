// Backfill acelerado en sri_sim (D-11): semanas de simulación escritas en canónico.
//
//   pnpm backfill -- --building seville-house --scenario basic_house --from 2026-10-01 --days 42
//
// Un escenario que sigue el diario usa docs/escenarios.csv; --diary da otro, como
// el de la campaña simulada de la memoria (D-101). Se niega a escribir en otra
// base que no sea sri_sim, lo diga o no PGDATABASE.
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { backfillIntoDatabase } from './backfill-job.ts';
import { openDatabase } from './db.ts';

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
    diary: { type: 'string' },
  },
});

const days = Number(options.days);
// Por defecto, las últimas `days` semanas completas hasta hoy a las 00:00 UTC.
const today = Math.floor(Date.now() / DAY_MILLISECONDS) * DAY_MILLISECONDS;
const from = options.from ? new Date(`${options.from}T00:00:00Z`) : new Date(today - days * DAY_MILLISECONDS);
const to = new Date(from.getTime() + days * DAY_MILLISECONDS);

const database = openDatabase();
console.log(
  `[backfill] ${options.building}, escenario ${options.scenario}: ${from.toISOString()} → ${to.toISOString()} en sri_sim`,
);
const startedAt = Date.now();
const counts = await backfillIntoDatabase(database, {
  building: options.building,
  scenario: options.scenario,
  from,
  to,
  stepSeconds: Number(options['step-seconds']),
  seed: options.seed === undefined ? undefined : Number(options.seed),
  includeRaw: options.raw,
  // Desde donde se lanzó pnpm, no desde el paquete.
  diaryPath: options.diary === undefined ? undefined : resolve(process.env.INIT_CWD ?? process.cwd(), options.diary),
});
await database.end();
console.log(
  `[backfill] ${counts.readings} lecturas generadas, ${counts.measurements} medidas nuevas ` +
    `(las repetidas se ignoran) en ${Math.round((Date.now() - startedAt) / 1000)} s`,
);
