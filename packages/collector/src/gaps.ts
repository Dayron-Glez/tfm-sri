// Informe de huecos: para cada serie que debe producir el perfil, los huecos
// mayores que su intervalo máximo esperado × la tolerancia de config/ingesta.yaml.
// Los huecos en que faltó la red del equipo (p. ej. el AP del inversor) y de
// los que el sistema se recuperó a tiempo se listan aparte como ajenos (D-70).
// Sale con código 1 si hay huecos inesperados o series sin datos.
//
//   pnpm gaps -- --building seville-house --from 2026-10-01 --to 2026-11-12
import { parseArgs } from 'node:util';
import { loadIngestSettings, loadMaps, loadProfile } from '@sri/shared';
import { currentDatabase, openDatabase } from './db.ts';
import { seriesStatus } from './series-status.ts';
import type { Gap } from './series.ts';

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'seville-house' },
    from: { type: 'string' },
    to: { type: 'string' },
  },
});
if (!options.from || !options.to) throw new Error('Indica la ventana: --from AAAA-MM-DD --to AAAA-MM-DD');
const from = Date.parse(`${options.from}T00:00:00Z`);
const requestedTo = Date.parse(`${options.to}T00:00:00Z`);
// Lo que aún no ha pasado no es un hueco: así se sigue una prueba en curso con su ventana completa.
const to = Math.min(requestedTo, Date.now());

const profile = loadProfile(options.building);
const database = openDatabase();
const windowEnd = to < requestedTo ? `${new Date(to).toISOString()} (ahora)` : options.to;
console.log(`[gaps] ${profile.building} en ${await currentDatabase(database)}, ${options.from} → ${windowEnd}`);

const formatGap = (gap: Gap) => `${new Date(gap.from).toISOString()} → ${new Date(gap.to).toISOString()}`;

const { series: statuses, sourceStates } = await seriesStatus(database, {
  profile,
  maps: loadMaps(),
  settings: loadIngestSettings(),
  from,
  to,
});
await database.end();
if (!sourceStates) console.warn('[gaps] sin tabla source_states: no se pueden separar los cortes de red (D-70)');

let problems = 0;
for (const status of statuses) {
  const label = `${status.installation}/${status.metric} (${status.origin})`;
  for (const { gap, networkSeconds, recoverySeconds } of status.externalGaps) {
    const recovery =
      recoverySeconds === null ? 'sin red al final' : `vuelve a leer en ${Math.round(recoverySeconds)} s`;
    console.log(
      `  ↷ ${label}: hueco ajeno, ${Math.round(networkSeconds / 60)} min sin red, ${recovery} (${formatGap(gap)})`,
    );
  }
  if (status.samples === 0 && status.externalGaps.length === 0) {
    problems += 1;
    console.log(`  ✖ ${label}: sin datos`);
  } else if (status.gaps.length > 0) {
    problems += 1;
    const largest = Math.max(...status.gaps.map((gap) => gap.seconds));
    console.log(
      `  ✖ ${label}: ${status.gaps.length} huecos > ${status.limitSeconds} s (el mayor, ${Math.round(largest)} s)`,
    );
    for (const gap of status.gaps.slice(0, 3)) console.log(`      ${formatGap(gap)}`);
  } else {
    console.log(`  ✓ ${label}: ${status.samples} datos, sin huecos inesperados > ${status.limitSeconds} s`);
  }
}
console.log(problems === 0 ? '[gaps] sin huecos inesperados' : `[gaps] ${problems} series con problemas`);
process.exitCode = problems === 0 ? 0 : 1;
