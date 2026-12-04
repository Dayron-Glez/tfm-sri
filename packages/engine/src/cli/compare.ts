// `sri compare`: los niveles inferidos semana a semana frente al diario de la
// campaña (PLAN §9.5, D-93). Cada semana se infiere con los días desde que empieza
// su periodo: la semana 2 de un escenario usa sus 14 días. En la
// base de simulación (sri_sim) todo es simulado; en la real, las unidades con
// datos simulados van aparte y no entran en la validación (D-28).
import { BACKFILL_DATABASE, currentDatabase, openDatabase } from '@sri/collector';
import { localMidnight, type DiaryEntry } from '@sri/shared';
import {
  campaignWeeks,
  compareWithDiary,
  type CampaignWeek,
  type Comparison,
  type ComparisonSummary,
  type WeekInference,
} from '../compare.ts';
import { CollectorSource } from '../datasource/collector-source.ts';
import { formatPercent } from '../rules/rule.ts';
import { place } from './applicability.ts';
import { inferWindow, loadInferenceSetup } from './infer.ts';
import { writeCsv } from './csv.ts';
import { printTable } from './table.ts';

export interface CompareCliOptions {
  building: string;
  /** sri_real o sri_sim; si no, la de PGDATABASE. */
  database?: string;
  /** Carpeta en que escribir los CSV. */
  export?: string;
  json: boolean;
}

const DIRECTION_NAMES = { up: 'subida', down: 'bajada' } as const;

export async function runCompare(options: CompareCliOptions): Promise<void> {
  const setup = loadInferenceSetup(options.building);
  const { timezone } = setup.profile;
  const weeks = campaignWeeks(setup.diary, setup.profile.building);
  if (weeks.length === 0)
    throw new Error(`El diario no tiene periodos de referencia ni escenarios de ${options.building}`);

  const database = openDatabase(options.database);
  let databaseName: string;
  const inferred: WeekInference[] = [];
  let pending: CampaignWeek[];
  try {
    databaseName = await currentDatabase(database);
    const simulation = databaseName === BACKFILL_DATABASE;
    // Una base real aún no tiene las semanas que no han acabado; un backfill las escribe enteras.
    const now = Date.now();
    const ready = weeks.filter((week) => simulation || localMidnight(week.next, timezone) <= now);
    pending = weeks.filter((week) => !ready.includes(week));
    const source = new CollectorSource(database);
    for (const week of ready) {
      console.error(
        `[compare] ${periodName(week.period)}, semana ${week.number} (${week.windowFirst} a ${week.last})…`,
      );
      const from = localMidnight(week.windowFirst, timezone);
      const to = localMidnight(week.next, timezone);
      inferred.push({ week, inference: await inferWindow(source, setup, from, to) });
    }
  } finally {
    await database.end();
  }

  const simulation = databaseName === BACKFILL_DATABASE;
  const comparison = compareWithDiary(inferred, setup.diary, { simulation });
  if (options.export) {
    exportCsv(options.export, comparison);
    console.error(`[compare] CSV en ${options.export}`);
  }
  if (options.json) {
    console.log(
      JSON.stringify({ database: databaseName, simulation, pendingWeeks: pending.length, ...comparison }, null, 2),
    );
    return;
  }
  console.log(
    `Comparación con el diario de ${setup.profile.building} en ${databaseName}${simulation ? ' (simulación)' : ''}: ` +
      `${inferred.length} semanas comparadas${pending.length > 0 ? `, ${pending.length} sin acabar` : ''}\n`,
  );
  printWeeks(comparison);
  if (!simulation) {
    console.log('\nValidación real');
    printSummary(comparison.real);
  }
  console.log(`\n${simulation ? 'Simulación' : 'Con datos simulados (no entra en la validación real, D-28)'}`);
  printSummary(comparison.simulated);
}

function printWeeks(comparison: Comparison): void {
  const rows = comparison.rows.map((row) => [
    `${periodName(row.week.period)}, semana ${row.week.number}`,
    row.serviceId,
    `${place(row.unit.id)}${row.simulated ? ' *' : ''}`,
    String(row.expected),
    String(row.inferred),
    row.confidence,
    row.hit ? 'sí' : 'no',
  ]);
  printTable(['Semana', 'Servicio', 'Unidad', 'Esperado', 'Inferido', 'Confianza', 'Acierto'], rows);
  console.log('\n* Datos simulados.');
}

function printSummary(summary: ComparisonSummary): void {
  if (summary.services.length === 0) {
    console.log('  Nada que comparar.');
    return;
  }
  printTable(
    ['Servicio', 'Semanas', 'Aciertos', 'Matriz (esperado → inferido: semanas)'],
    summary.services.map((service) => [
      service.serviceId,
      String(service.compared),
      `${service.hits} (${formatPercent(service.accuracy)})`,
      service.confusion.map((cell) => `${cell.expected} → ${cell.inferred}: ${cell.count}`).join('; '),
    ]),
  );
  if (summary.changes.length === 0) return;
  console.log('');
  printTable(
    ['Cambio', 'Servicio', 'Unidad', 'Niveles', 'Semanas', 'Detección', 'Estabilización'],
    summary.changes.map((change) => [
      `${DIRECTION_NAMES[change.direction]} en ${periodName(change.period)}`,
      change.serviceId,
      place(change.unitId),
      `${change.previous} → ${change.current}`,
      String(change.weeksCompared),
      weekLabel(change.detectionWeek),
      weekLabel(change.stabilizationWeek),
    ]),
  );
}

/**
 * Tres tablas: cada semana y unidad, el resumen por servicio y los cambios de
 * nivel. La columna `datos` dice si la fila es de la validación real o de
 * simulación (D-28).
 */
function exportCsv(directory: string, comparison: Comparison): void {
  const data = (simulated: boolean) => (simulated ? 'simulados' : 'reales');
  writeCsv(
    directory,
    'comparacion-semanas.csv',
    [
      'periodo',
      'semana',
      'desde',
      'hasta',
      'servicio',
      'unidad',
      'datos',
      'esperado',
      'inferido',
      'confianza',
      'acierto',
    ],
    comparison.rows.map((row) => [
      periodName(row.week.period),
      row.week.number,
      row.week.windowFirst,
      row.week.last,
      row.serviceId,
      row.unit.id,
      data(row.simulated),
      row.expected,
      row.inferred,
      row.confidence,
      row.hit ? 1 : 0,
    ]),
  );
  const summaries = [
    [false, comparison.real],
    [true, comparison.simulated],
  ] as const;
  writeCsv(
    directory,
    'comparacion-servicios.csv',
    ['datos', 'servicio', 'semanas', 'aciertos', 'acierto', 'matriz'],
    summaries.flatMap(([simulated, summary]) =>
      summary.services.map((service) => [
        data(simulated),
        service.serviceId,
        service.compared,
        service.hits,
        service.accuracy,
        service.confusion.map((cell) => `${cell.expected}>${cell.inferred}:${cell.count}`).join(' '),
      ]),
    ),
  );
  writeCsv(
    directory,
    'comparacion-cambios.csv',
    ['datos', 'periodo', 'servicio', 'unidad', 'antes', 'despues', 'cambio', 'semanas', 'deteccion', 'estabilizacion'],
    summaries.flatMap(([simulated, summary]) =>
      summary.changes.map((change) => [
        data(simulated),
        periodName(change.period),
        change.serviceId,
        change.unitId,
        change.previous,
        change.current,
        DIRECTION_NAMES[change.direction],
        change.weeksCompared,
        change.detectionWeek ?? '',
        change.stabilizationWeek ?? '',
      ]),
    ),
  );
}

/** «Escenario 1» de «Escenario 1: …». */
function periodName(period: DiaryEntry): string {
  return period.description.split(':')[0]!.trim();
}

function weekLabel(week: number | null): string {
  return week === null ? 'no' : `semana ${week}`;
}
