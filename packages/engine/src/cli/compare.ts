// `sri compare`: los niveles inferidos semana a semana frente al diario de la
// campaña (PLAN §9.5, D-93). Cada semana se infiere con los días desde que empieza
// su periodo: la semana 2 de un escenario usa sus 14 días. En la
// base de simulación (sri_sim) todo es simulado; en la real, las unidades con
// datos simulados van aparte y no entran en la validación (D-28).
import { BACKFILL_DATABASE, currentDatabase, openDatabase } from '@sri/collector';
import { loadScenarioDiary } from '@sri/shared';
import { LOW_DATA_COVERAGE } from '@sri/shared/api';
import { compareCampaign, type CampaignComparison } from '../campaign.ts';
import { campaignWeeks, coverageSummary, periodLabel, type Comparison, type ComparisonSummary } from '../compare.ts';
import { CollectorSource } from '../datasource/collector-source.ts';
import { formatPercent } from '../rules/rule.ts';
import { loadInferenceSetup } from '../window.ts';
import { place } from './applicability.ts';
import { fromLaunchDirectory, writeCsv, writeExport } from './csv.ts';
import { stabilityChartSvg } from './stability-chart.ts';
import { printTable } from './table.ts';

export interface CompareCliOptions {
  building: string;
  /** sri_real o sri_sim; si no, la de PGDATABASE. */
  database?: string;
  /** Carpeta en que escribir los CSV. */
  export?: string;
  /** Otro diario: el de una campaña ya hecha, si el actual cambió después. */
  diary?: string;
  json: boolean;
}

const DIRECTION_NAMES = { up: 'subida', down: 'bajada' } as const;

export async function runCompare(options: CompareCliOptions): Promise<void> {
  const loaded = loadInferenceSetup(options.building);
  const setup = options.diary ? { ...loaded, diary: loadScenarioDiary(fromLaunchDirectory(options.diary)) } : loaded;
  if (campaignWeeks(setup.diary, setup.profile.building).length === 0)
    throw new Error(`El diario no tiene periodos de referencia ni escenarios de ${options.building}`);

  const database = openDatabase(options.database);
  let databaseName: string;
  let campaign: CampaignComparison;
  try {
    databaseName = await currentDatabase(database);
    campaign = await compareCampaign(new CollectorSource(database), setup, {
      simulation: databaseName === BACKFILL_DATABASE,
      now: Date.now(),
      onWeek: (week) =>
        console.error(
          `[compare] ${periodLabel(week.period)}, semana ${week.number} (${week.windowFirst} a ${week.last})…`,
        ),
    });
  } finally {
    await database.end();
  }

  const simulation = databaseName === BACKFILL_DATABASE;
  const { comparison, compared, pending } = campaign;
  if (options.export) {
    exportCsv(options.export, comparison);
    exportStability(options.export, comparison);
    console.error(`[compare] CSV y gráficas de estabilidad en ${options.export}`);
  }
  if (options.json) {
    console.log(
      JSON.stringify({ database: databaseName, simulation, pendingWeeks: pending.length, ...comparison }, null, 2),
    );
    return;
  }
  console.log(
    `Comparación con el diario de ${setup.profile.building} en ${databaseName}${simulation ? ' (simulación)' : ''}: ` +
      `${compared.length} semanas comparadas${pending.length > 0 ? `, ${pending.length} sin acabar` : ''}\n`,
  );
  printWeeks(comparison);
  printCoverage(comparison);
  if (!simulation) {
    console.log('\nValidación real');
    printSummary(comparison.real);
  }
  console.log(`\n${simulation ? 'Simulación' : 'Con datos simulados (no entra en la validación real, D-28)'}`);
  printSummary(comparison.simulated);
}

function printWeeks(comparison: Comparison): void {
  const rows = comparison.rows.map((row) => [
    `${periodLabel(row.week.period)}, semana ${row.week.number}`,
    row.serviceId,
    `${place(row.unit.id)}${row.simulated ? ' *' : ''}`,
    String(row.expected),
    String(row.inferred),
    row.confidence,
    formatPercent(row.dataCoverage),
    row.hit ? 'sí' : 'no',
  ]);
  printTable(['Semana', 'Servicio', 'Unidad', 'Esperado', 'Inferido', 'Confianza', 'Datos', 'Acierto'], rows);
  console.log('\n* Datos simulados. «Datos»: parte de la ventana acumulada con datos en las series de la regla.');
}

function printCoverage(comparison: Comparison): void {
  console.log(`\nCobertura de datos (semanas con menos del ${formatPercent(LOW_DATA_COVERAGE)})`);
  printTable(
    ['Servicio', 'Datos', 'Semanas', 'Media', 'Mínima', 'Por debajo'],
    coverageSummary(comparison.rows).map((item) => [
      item.serviceId,
      item.simulated ? 'simulados' : 'reales',
      String(item.compared),
      formatPercent(item.mean),
      formatPercent(item.min),
      String(item.lowWeeks),
    ]),
  );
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
      `${DIRECTION_NAMES[change.direction]} en ${periodLabel(change.period)}`,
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
 * Cuatro tablas: cada semana y unidad (con su cobertura de datos), el resumen
 * por servicio, la cobertura por servicio y los cambios de nivel. La columna `datos` dice si la fila es de la validación real o de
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
      'cobertura',
      'acierto',
    ],
    comparison.rows.map((row) => [
      periodLabel(row.week.period),
      row.week.number,
      row.week.windowFirst,
      row.week.last,
      row.serviceId,
      row.unit.id,
      data(row.simulated),
      row.expected,
      row.inferred,
      row.confidence,
      row.dataCoverage,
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
    'cobertura.csv',
    ['datos', 'servicio', 'semanas', 'media', 'minima', 'por_debajo'],
    coverageSummary(comparison.rows).map((item) => [
      data(item.simulated),
      item.serviceId,
      item.compared,
      item.mean,
      item.min,
      item.lowWeeks,
    ]),
  );
  writeCsv(
    directory,
    'comparacion-cambios.csv',
    ['datos', 'periodo', 'servicio', 'unidad', 'antes', 'despues', 'cambio', 'semanas', 'deteccion', 'estabilizacion'],
    summaries.flatMap(([simulated, summary]) =>
      summary.changes.map((change) => [
        data(simulated),
        periodLabel(change.period),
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

/** Una gráfica de estabilidad por servicio: `estabilidad-<servicio>.svg`. */
function exportStability(directory: string, comparison: Comparison): void {
  for (const serviceId of [...new Set(comparison.rows.map((row) => row.serviceId))].sort()) {
    writeExport(directory, `estabilidad-${serviceId}.svg`, stabilityChartSvg(comparison.rows, serviceId));
  }
}

function weekLabel(week: number | null): string {
  return week === null ? 'no' : `semana ${week}`;
}
