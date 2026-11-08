// Informe de huecos: para cada serie que debe producir el perfil, los huecos
// mayores que su intervalo máximo esperado × la tolerancia de config/ingesta.yaml.
// Sale con código 1 si hay huecos inesperados o series sin datos.
//
//   pnpm gaps -- --building vivienda-sevilla --from 2026-10-01 --to 2026-11-12
import { parseArgs } from 'node:util';
import { loadIngestSettings, loadMaps, loadProfile } from '@sri/shared';
import { currentDatabase, openDatabase } from './db.ts';
import { expectedSeries, findGaps } from './series.ts';

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'vivienda-sevilla' },
    from: { type: 'string' },
    to: { type: 'string' },
  },
});
if (!options.from || !options.to) throw new Error('Indica la ventana: --from AAAA-MM-DD --to AAAA-MM-DD');
const from = Date.parse(`${options.from}T00:00:00Z`);
const to = Date.parse(`${options.to}T00:00:00Z`);

const profile = loadProfile(options.building);
const settings = loadIngestSettings();
const database = openDatabase();
console.log(`[gaps] ${profile.building} en ${await currentDatabase(database)}, ${options.from} → ${options.to}`);

let problems = 0;
for (const series of expectedSeries(profile, loadMaps())) {
  const label = `${series.installation.id}/${series.metric} (${series.installation.origin})`;
  const result = await database.query<{ t: number }>(
    `SELECT (extract(epoch FROM m.ts) * 1000)::float8 AS t
     FROM measurements m JOIN points p ON p.id = m.point_id
     WHERE p.building = $1 AND p.installation = $2 AND p.metric = $3 AND p.origin = $4
       AND m.ts >= to_timestamp($5 / 1000.0) AND m.ts < to_timestamp($6 / 1000.0)
     ORDER BY m.ts`,
    [profile.building, series.installation.id, series.metric, series.installation.origin, from, to],
  );
  const limitSeconds = series.maxIntervalSeconds * settings.gapTolerance;
  const gaps = findGaps(
    result.rows.map((row) => row.t),
    from,
    to,
    limitSeconds,
  );
  if (result.rows.length === 0) {
    problems += 1;
    console.log(`  ✖ ${label}: sin datos`);
  } else if (gaps.length > 0) {
    problems += 1;
    const largest = Math.max(...gaps.map((gap) => gap.seconds));
    console.log(`  ✖ ${label}: ${gaps.length} huecos > ${limitSeconds} s (el mayor, ${Math.round(largest)} s)`);
    for (const gap of gaps.slice(0, 3)) {
      console.log(`      ${new Date(gap.from).toISOString()} → ${new Date(gap.to).toISOString()}`);
    }
  } else {
    console.log(`  ✓ ${label}: ${result.rows.length} datos, sin huecos > ${limitSeconds} s`);
  }
}
await database.end();
console.log(problems === 0 ? '[gaps] sin huecos inesperados' : `[gaps] ${problems} series con problemas`);
process.exitCode = problems === 0 ? 0 : 1;
