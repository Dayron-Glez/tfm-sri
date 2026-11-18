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
import { expectedSeries, findGaps, networkDownInGap, type Gap, type StateChange } from './series.ts';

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
// Lo que aún no ha pasado no es un hueco: así se sigue una prueba en curso con su ventana completa.
const to = Math.min(Date.parse(`${options.to}T00:00:00Z`), Date.now());

const profile = loadProfile(options.building);
const settings = loadIngestSettings();
const database = openDatabase();
const windowEnd = to < Date.parse(`${options.to}T00:00:00Z`) ? `${new Date(to).toISOString()} (ahora)` : options.to;
console.log(`[gaps] ${profile.building} en ${await currentDatabase(database)}, ${options.from} → ${windowEnd}`);

// La tabla llega con la migración 002, que aplica la ingesta al arrancar.
const statesTable = await database.query<{ exists: boolean }>(
  "SELECT to_regclass('source_states') IS NOT NULL AS exists",
);
const hasStates = statesTable.rows[0]?.exists === true;
if (!hasStates) console.warn('[gaps] sin tabla source_states: no se pueden separar los cortes de red (D-70)');

const statesByInstallation = new Map<string, StateChange[]>();
async function stateChanges(installation: string): Promise<StateChange[]> {
  if (!hasStates) return [];
  const cached = statesByInstallation.get(installation);
  if (cached) return cached;
  const result = await database.query<StateChange>(
    `SELECT (extract(epoch FROM ts) * 1000)::float8 AS at, state FROM source_states
     WHERE building = $1 AND installation = $2 AND ts < to_timestamp($3 / 1000.0)
     ORDER BY ts`,
    [profile.building, installation, to],
  );
  statesByInstallation.set(installation, result.rows);
  return result.rows;
}

const formatGap = (gap: Gap) => `${new Date(gap.from).toISOString()} → ${new Date(gap.to).toISOString()}`;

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
  const allGaps = findGaps(
    result.rows.map((row) => row.t),
    from,
    to,
    limitSeconds,
  );
  const changes = await stateChanges(series.installation.id);
  const external: { gap: Gap; networkSeconds: number; recoverySeconds: number | null }[] = [];
  const gaps: Gap[] = [];
  for (const gap of allGaps) {
    const network = networkDownInGap(gap, changes);
    if (network.seconds > 0 && gap.seconds - network.seconds <= settings.maxRecoverySeconds) {
      // Un corte que sigue al final de la ventana aún no se ha recuperado.
      const recoverySeconds = network.lastEndedAt === to ? null : (gap.to - (network.lastEndedAt ?? gap.to)) / 1000;
      external.push({ gap, networkSeconds: network.seconds, recoverySeconds });
    } else gaps.push(gap);
  }
  for (const { gap, networkSeconds, recoverySeconds } of external) {
    const recovery =
      recoverySeconds === null ? 'sin red al final' : `vuelve a leer en ${Math.round(recoverySeconds)} s`;
    console.log(
      `  ↷ ${label}: hueco ajeno, ${Math.round(networkSeconds / 60)} min sin red, ${recovery} (${formatGap(gap)})`,
    );
  }
  if (result.rows.length === 0 && external.length === 0) {
    problems += 1;
    console.log(`  ✖ ${label}: sin datos`);
  } else if (gaps.length > 0) {
    problems += 1;
    const largest = Math.max(...gaps.map((gap) => gap.seconds));
    console.log(`  ✖ ${label}: ${gaps.length} huecos > ${limitSeconds} s (el mayor, ${Math.round(largest)} s)`);
    for (const gap of gaps.slice(0, 3)) console.log(`      ${formatGap(gap)}`);
  } else {
    console.log(`  ✓ ${label}: ${result.rows.length} datos, sin huecos inesperados > ${limitSeconds} s`);
  }
}
await database.end();
console.log(problems === 0 ? '[gaps] sin huecos inesperados' : `[gaps] ${problems} series con problemas`);
process.exitCode = problems === 0 ? 0 : 1;
