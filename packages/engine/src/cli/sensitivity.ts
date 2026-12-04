// `sri sensitivity`: curvas de sensibilidad y escenarios difíciles (D-20, D-94).
// Simula en memoria, con el backfill y sin escribir en ninguna base, cada
// escenario de `config/sensibilidad.yaml` con cada semilla. Con los de
// referencia, las reglas se evalúan con menos días, con huecos y con ruido; con
// los difíciles, se infieren los niveles con todos los días y su confianza.
// Todo es simulación: nada de esto entra en la validación real (D-28).
import { expectedSeries, runBackfill } from '@sri/collector';
import {
  createRandom,
  loadCatalog,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenario,
  loadSensitivity,
  loadThresholds,
  localMidnight,
  type Reading,
  type Scenario,
  type Sensitivity,
} from '@sri/shared';
import { classifyServices, type RuleUnit } from '../applicability.ts';
import { buildDataset, seriesFromReadings, type Dataset } from '../dataset/dataset.ts';
import type { RawSeries } from '../dataset/gaps.ts';
import { datasetDays, selectDays } from '../dataset/select-days.ts';
import { seriesIntervals, unitSeries } from '../datasource/load-dataset.ts';
import { inferLevels, type RuleResult } from '../infer.ts';
import { formatPercent, type ServiceRule } from '../rules/rule.ts';
import { RULES } from '../rules/rules.ts';
import {
  curvePoints,
  daysNeeded,
  scenarioLevel,
  type CurveAxis,
  type CurvePoint,
  type Trial,
} from '../sensitivity/curves.ts';
import { withGaps, withNoise } from '../sensitivity/perturb.ts';
import { place } from './applicability.ts';
import { writeCsv } from './csv.ts';
import { printTable } from './table.ts';

export interface SensitivityCliOptions {
  /** Ruta del experimento; si no, `config/sensibilidad.yaml`. */
  config?: string;
  /** Carpeta en que escribir los CSV. */
  export?: string;
  json: boolean;
}

interface DifficultRow {
  scenarioId: string;
  seed: number;
  result: RuleResult;
  expected: number;
}

const AXIS_NAMES: Record<CurveAxis, string> = {
  days: 'Días de datos',
  gapShare: 'Huecos',
  noise: 'Ruido (error relativo de cada lectura)',
};

export async function runSensitivity(options: SensitivityCliOptions): Promise<void> {
  const settings = loadSensitivity(options.config);
  const lab = new Lab(settings);
  const trials: Trial[] = [];
  for (const scenarioId of settings.reference) {
    const scenario = loadScenario(scenarioId);
    for (const seed of settings.seeds) trials.push(...(await lab.curveTrials(scenario, seed)));
  }
  const difficult: DifficultRow[] = [];
  for (const scenarioId of settings.difficult) {
    const scenario = loadScenario(scenarioId);
    for (const seed of settings.seeds) difficult.push(...(await lab.difficultRows(scenario, seed)));
  }
  const points = curvePoints(trials);
  const needed = daysNeeded(points, settings.target);

  if (options.export) exportCsv(options.export, points, needed, difficult);
  if (options.json) {
    console.log(JSON.stringify({ settings, points, daysNeeded: needed, difficult }, null, 2));
    return;
  }
  console.log(
    `Sensibilidad de ${settings.building} (simulación en memoria): ${settings.days} días, ` +
      `semillas ${settings.seeds.join(', ')}; curvas con ${settings.reference.join(' y ')}\n`,
  );
  for (const axis of ['days', 'gapShare', 'noise'] as const) printCurve(axis, points);
  console.log(`\nDías que necesita cada unidad para acertar al menos el ${formatPercent(settings.target)}`);
  printTable(
    ['Servicio', 'Unidad', 'Días'],
    needed.map((item) => [item.serviceId, place(item.unitId), item.days === null ? 'no se llega' : String(item.days)]),
  );
  console.log('\nEscenarios difíciles (todos los días; esperado: el nivel del último día)');
  printDifficult(difficult);
  if (options.export) console.log(`\nCSV en ${options.export}`);
}

/** Lo que comparten todas las simulaciones del experimento. */
class Lab {
  private readonly profile;
  private readonly maps = loadMaps();
  private readonly ingest = loadIngestSettings();
  private readonly thresholds = loadThresholds();
  private readonly applicability;
  private readonly intervals;
  private readonly units: { rule: ServiceRule; unit: RuleUnit }[];
  private readonly from: number;
  private readonly to: number;
  private readonly stepSeconds: number;
  private readonly settings: Sensitivity;

  constructor(settings: Sensitivity) {
    this.settings = settings;
    this.profile = loadProfile(settings.building);
    const series = expectedSeries(this.profile, this.maps);
    this.applicability = classifyServices(this.profile, loadCatalog(), series);
    this.intervals = seriesIntervals(this.profile, this.maps);
    this.units = RULES.flatMap((rule) =>
      (this.applicability.services.find((service) => service.serviceId === rule.serviceId)?.coverage?.units ?? []).map(
        (unit) => ({ rule, unit }),
      ),
    );
    this.from = localMidnight(settings.from, this.profile.timezone);
    this.to = localMidnight(addDays(settings.from, settings.days), this.profile.timezone);
    // Con un paso mayor que el intervalo más corto (el inversor, 30 s), esas series serían todo huecos.
    this.stepSeconds = Math.min(...series.map((item) => item.maxIntervalSeconds));
  }

  async curveTrials(scenario: Scenario, seed: number): Promise<Trial[]> {
    const raw = await this.simulate(scenario, seed);
    const full = this.build(raw);
    const days = datasetDays(full);
    const trials: Trial[] = [];
    const add = (axis: CurveAxis, x: number, dataset: Dataset, day: number) => {
      for (const { rule, unit } of this.units) {
        const expected = scenarioLevel(scenario, rule.serviceId, day);
        if (!rule.levels.includes(expected)) continue; // la regla no puede dar ese nivel (D-72)
        const { level } = rule.evaluate(dataset, unitSeries(dataset, rule.requires, unit), this.thresholds);
        trials.push({
          axis,
          x,
          scenarioId: scenario.id,
          seed,
          serviceId: rule.serviceId,
          unitId: unit.id,
          expected,
          inferred: level,
        });
      }
    };
    for (const count of this.settings.curves.days)
      add('days', count, selectDays(full, new Set(days.slice(0, count))), count);
    const lastDay = this.settings.days;
    for (const share of this.settings.curves.gapShare) {
      const gapped = withGaps(
        raw,
        { share, gapHours: this.settings.gapHours, from: this.from, to: this.to },
        perturbationRandom(seed, share),
      );
      add('gapShare', share, this.build(gapped), lastDay);
    }
    for (const relative of this.settings.curves.noise) {
      add('noise', relative, this.build(withNoise(raw, relative, perturbationRandom(seed, relative))), lastDay);
    }
    return trials;
  }

  async difficultRows(scenario: Scenario, seed: number): Promise<DifficultRow[]> {
    const dataset = this.build(await this.simulate(scenario, seed));
    return inferLevels(dataset, this.applicability, this.thresholds).results.map((result) => ({
      scenarioId: scenario.id,
      seed,
      result,
      expected: scenarioLevel(scenario, result.serviceId, this.settings.days),
    }));
  }

  private async simulate(scenario: Scenario, seed: number): Promise<RawSeries[]> {
    console.error(`[sensitivity] ${scenario.id}, semilla ${seed}…`);
    const readings: Reading[] = [];
    await runBackfill(
      {
        profile: this.profile,
        scenario,
        maps: this.maps,
        settings: this.ingest,
        from: new Date(this.from),
        to: new Date(this.to),
        stepSeconds: this.stepSeconds,
        seed,
      },
      { reading: (reading) => readings.push(reading), raw: () => {}, sourceState: () => {}, flush: async () => {} },
    );
    return seriesFromReadings(readings, this.intervals);
  }

  private build(series: RawSeries[]): Dataset {
    return buildDataset({
      building: this.profile.building,
      timeZone: this.profile.timezone,
      from: this.from,
      to: this.to,
      series,
      thresholds: this.thresholds.dataset,
      ingest: this.ingest,
    });
  }
}

/** Una semilla distinta para cada perturbación, y la misma cada vez que se repite el experimento. */
function perturbationRandom(seed: number, amount: number) {
  return createRandom(seed * 10_007 + Math.round(amount * 1000));
}

function printCurve(axis: CurveAxis, points: readonly CurvePoint[]): void {
  const onAxis = points.filter((point) => point.axis === axis);
  const xs = [...new Set(onAxis.map((point) => point.x))].sort((first, second) => first - second);
  const units = [...new Set(onAxis.map((point) => `${point.serviceId}|${point.unitId}`))];
  console.log(`\n${AXIS_NAMES[axis]}: acierto (ensayos con «desconocido»)`);
  printTable(
    ['Servicio', 'Unidad', ...xs.map((x) => (axis === 'gapShare' ? formatPercent(x) : String(x)))],
    units.map((key) => {
      const [serviceId, unitId] = key.split('|') as [string, string];
      return [
        serviceId,
        place(unitId),
        ...xs.map((x) => {
          const point = onAxis.find((item) => item.x === x && item.serviceId === serviceId && item.unitId === unitId);
          if (!point) return '';
          return `${formatPercent(point.accuracy)}${point.unknownShare > 0 ? ` (${formatPercent(point.unknownShare)})` : ''}`;
        }),
      ];
    }),
  );
}

function printDifficult(rows: readonly DifficultRow[]): void {
  printTable(
    ['Escenario', 'Semilla', 'Servicio', 'Unidad', 'Esperado', 'Inferido', 'Confianza', 'Acierto'],
    rows.map(({ scenarioId, seed, result, expected }) => [
      scenarioId,
      String(seed),
      result.serviceId,
      place(result.unit.id),
      String(expected),
      String(result.level),
      `${result.confidence} (${formatPercent(result.agreement)})`,
      result.level === expected ? 'sí' : 'no',
    ]),
  );
}

function exportCsv(
  directory: string,
  points: readonly CurvePoint[],
  needed: ReturnType<typeof daysNeeded>,
  difficult: readonly DifficultRow[],
): void {
  writeCsv(
    directory,
    'curvas.csv',
    ['eje', 'x', 'servicio', 'unidad', 'ensayos', 'aciertos', 'acierto', 'desconocido'],
    points.map((point) => [
      point.axis,
      point.x,
      point.serviceId,
      point.unitId,
      point.trials,
      point.hits,
      point.accuracy,
      point.unknownShare,
    ]),
  );
  writeCsv(
    directory,
    'dias-necesarios.csv',
    ['servicio', 'unidad', 'dias'],
    needed.map((item) => [item.serviceId, item.unitId, item.days ?? '']),
  );
  writeCsv(
    directory,
    'escenarios-dificiles.csv',
    ['escenario', 'semilla', 'servicio', 'unidad', 'esperado', 'inferido', 'confianza', 'acuerdo', 'acierto'],
    difficult.map(({ scenarioId, seed, result, expected }) => [
      scenarioId,
      seed,
      result.serviceId,
      result.unit.id,
      expected,
      result.level,
      result.confidence,
      result.agreement,
      result.level === expected ? 1 : 0,
    ]),
  );
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
