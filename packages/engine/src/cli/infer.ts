// `sri infer`: los niveles de los servicios con regla de un edificio en una
// ventana de días locales, con su confianza y sus evidencias (PLAN §9.2). Lee
// de la base de datos del collector (sri_real o sri_sim), nunca de un broker
// (D-44). El resultado es parte de la estimación del SRI, no un certificado.
import { BACKFILL_DATABASE, currentDatabase, expectedSeries, openDatabase } from '@sri/collector';
import {
  loadCatalog,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenarioDiary,
  loadThresholds,
  localMidnight,
  type DiaryEntry,
  type Maps,
  type Profile,
  type Thresholds,
  type Timestamp,
} from '@sri/shared';
import { classifyServices, type Applicability } from '../applicability.ts';
import { CollectorSource } from '../datasource/collector-source.ts';
import type { DataSource } from '../datasource/datasource.ts';
import { loadDataset, seriesIntervals } from '../datasource/load-dataset.ts';
import { inferLevels, type Inference, type RuleResult } from '../infer.ts';
import { formatPercent } from '../rules/rule.ts';
import { RULES } from '../rules/rules.ts';
import { ORIGIN_LABELS, place } from './applicability.ts';
import { printTable } from './table.ts';

export interface InferOptions {
  building: string;
  /** Primer día, «AAAA-MM-DD», en la hora local del perfil. */
  from?: string;
  /** Día siguiente al último, «AAAA-MM-DD». */
  to?: string;
  /** sri_real o sri_sim; si no, la de PGDATABASE. */
  database?: string;
  json: boolean;
}

export interface LoadedInference {
  applicability: Applicability;
  inference: Inference;
  databaseName: string;
}

/** La configuración que necesita la inferencia de cualquier ventana de un edificio. */
export interface InferenceSetup {
  profile: Profile;
  maps: Maps;
  thresholds: Thresholds;
  diary: DiaryEntry[];
  applicability: Applicability;
}

export function loadInferenceSetup(building: string): InferenceSetup {
  const profile = loadProfile(building);
  const maps = loadMaps();
  return {
    profile,
    maps,
    thresholds: loadThresholds(),
    diary: loadScenarioDiary(),
    applicability: classifyServices(profile, loadCatalog(), expectedSeries(profile, maps)),
  };
}

/** Infiere los niveles de una ventana [from, to) leída de la base de datos. */
export async function inferWindow(
  source: DataSource,
  setup: InferenceSetup,
  from: Timestamp,
  to: Timestamp,
): Promise<Inference> {
  const { profile, maps, thresholds } = setup;
  const dataset = await loadDataset(source, {
    building: profile.building,
    timeZone: profile.timezone,
    from,
    to,
    capabilities: RULES.flatMap((rule) => rule.requires),
    maxIntervalSeconds: seriesIntervals(profile, maps),
    thresholds: thresholds.dataset,
    ingest: loadIngestSettings(),
    diary: setup.diary,
  });
  return inferLevels(dataset, setup.applicability, thresholds);
}

/** Lee la ventana de la base de datos e infiere los niveles: lo comparten `infer` y `estimate`. */
export async function loadInference(options: InferOptions): Promise<LoadedInference> {
  if (!options.from || !options.to) throw new Error('Indica la ventana: --from AAAA-MM-DD --to AAAA-MM-DD');
  const setup = loadInferenceSetup(options.building);
  const from = localMidnight(options.from, setup.profile.timezone);
  const to = localMidnight(options.to, setup.profile.timezone);
  if (to <= from) throw new Error('--to tiene que ser posterior a --from');

  const database = openDatabase(options.database);
  try {
    const databaseName = await currentDatabase(database);
    // Un backfill escribe los días enteros, también los futuros; la base real aún no los tiene.
    if (to > Date.now() && databaseName !== BACKFILL_DATABASE)
      throw new Error('La ventana tiene que acabar antes de ahora: los días a medias no se sortean enteros');
    const inference = await inferWindow(new CollectorSource(database), setup, from, to);
    return { applicability: setup.applicability, inference, databaseName };
  } finally {
    await database.end();
  }
}

export async function runInfer(options: InferOptions): Promise<void> {
  const { applicability, inference, databaseName } = await loadInference(options);
  if (options.json) {
    console.log(JSON.stringify({ database: databaseName, ...inference }, null, 2));
    return;
  }
  console.log(
    `Estimación de niveles de ${inference.building} en ${databaseName}, del ${options.from} al ${options.to} (sin incluirlo): ${inference.days} días\n`,
  );
  printInference(inference);
  const withoutData = applicability.services.filter((item) => item.state === 'missing_data');
  if (withoutData.length > 0) {
    console.log(`\nNo evaluables por falta de datos: ${withoutData.map((item) => item.serviceId).join(', ')}`);
  }
}

function printInference(inference: Inference): void {
  const rows = inference.results.map((result) => [
    result.serviceId,
    place(result.unit.id),
    `${ORIGIN_LABELS[result.unit.origin]}${result.usesSimulatedData ? ' *' : ''}`,
    String(result.level),
    `${result.confidence} (${formatPercent(result.agreement)})`,
  ]);
  printTable(['Servicio', 'Unidad', 'Datos', 'Nivel', 'Confianza'], rows);
  console.log('\n* Usa datos simulados: no entra en la validación real (D-28).');
  console.log('\nEvidencias');
  for (const result of inference.results) {
    console.log(`  ${label(result)}`);
    for (const evidence of result.evidence) console.log(`    - ${evidence.explanation}`);
  }
}

function label(result: RuleResult): string {
  return `${result.serviceId} en ${place(result.unit.id)}: ${result.level}`;
}
