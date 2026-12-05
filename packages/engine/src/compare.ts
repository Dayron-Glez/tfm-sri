// Comparación con el diario (PLAN §9.5, D-93): por servicio, unidad y semana de la
// campaña, el nivel inferido frente al que fija `docs/escenarios.csv`. Pura: la
// inferencia de cada semana ya está hecha. Los resultados con datos simulados
// nunca entran en el resumen real (D-28): van en el suyo, aparte.
import { addDays, diaryLevel, type DiaryEntry } from '@sri/shared';
import type { RuleUnit } from './applicability.ts';
import type { Confidence } from './confidence/confidence.ts';
import { diaryPeriods } from './dataset/calendar.ts';
import type { Inference } from './infer.ts';
import type { RuleLevel } from './rules/rule.ts';

const DAYS_PER_WEEK = 7;

/** Una semana de un periodo de la campaña. Fechas locales. */
export interface CampaignWeek {
  /** La fila del diario que marca el periodo. */
  period: DiaryEntry;
  /** 1 para la primera semana del periodo. */
  number: number;
  first: string;
  last: string;
  /** El día siguiente al último: el final, sin incluir, de la ventana. */
  next: string;
  /**
   * El primer día de la ventana que se infiere: el del periodo. La ventana es
   * acumulada (la semana 2 usa 14 días), porque los mínimos de eventos de las
   * reglas no se alcanzan con una semana suelta (D-93).
   */
  windowFirst: string;
}

export interface WeekInference {
  week: CampaignWeek;
  inference: Inference;
}

export interface ComparisonRow {
  week: CampaignWeek;
  serviceId: string;
  unit: RuleUnit;
  expected: number;
  inferred: RuleLevel;
  confidence: Confidence;
  hit: boolean;
  /** Usa datos simulados, o toda la base es simulada: no entra en la validación real. */
  simulated: boolean;
  /** Parte de la ventana con datos en las series de la regla (`RuleResult.dataCoverage`). */
  dataCoverage: number;
}

export interface ConfusionCell {
  expected: number;
  inferred: RuleLevel;
  count: number;
}

export interface ServiceSummary {
  serviceId: string;
  /** Semanas y unidades comparadas. */
  compared: number;
  hits: number;
  accuracy: number;
  confusion: ConfusionCell[];
}

/** Un cambio de nivel del diario entre dos periodos seguidos, en una unidad. */
export interface LevelChange {
  serviceId: string;
  unitId: string;
  previous: number;
  current: number;
  direction: 'up' | 'down';
  /** El periodo en que empieza el nivel nuevo. */
  period: DiaryEntry;
  /** Semanas del periodo nuevo con inferencia. */
  weeksCompared: number;
  /** Primera semana del periodo con el nivel nuevo, o null si no llega. */
  detectionWeek: number | null;
  /** Semana desde la que todas las siguientes aciertan, o null si la última falla. */
  stabilizationWeek: number | null;
}

export interface ComparisonSummary {
  services: ServiceSummary[];
  changes: LevelChange[];
}

export interface Comparison {
  rows: ComparisonRow[];
  real: ComparisonSummary;
  simulated: ComparisonSummary;
}

export interface CompareOptions {
  /** La base es de simulación (sri_sim): todo va al resumen simulado. */
  simulation: boolean;
}

/**
 * El nombre corto de un periodo: lo que va antes de «:» en su descripción del
 * diario («Escenario 1: …» → «Escenario 1»), o la descripción entera si no lleva.
 */
export function periodLabel(period: DiaryEntry): string {
  return period.description.split(':')[0]!.trim();
}

/** Las semanas de los periodos evaluables («base»), en orden. La última de un periodo puede ser más corta. */
export function campaignWeeks(diary: readonly DiaryEntry[], building: string): CampaignWeek[] {
  return diaryPeriods(diary, building)
    .filter((period) => period.expected === 'base')
    .sort((first, second) => first.from.localeCompare(second.from))
    .flatMap((period) => {
      const weeks: CampaignWeek[] = [];
      for (let first = period.from; first <= period.to; first = addDays(first, DAYS_PER_WEEK)) {
        const fullWeekLast = addDays(first, DAYS_PER_WEEK - 1);
        const last = fullWeekLast < period.to ? fullWeekLast : period.to;
        weeks.push({ period, number: weeks.length + 1, first, last, next: addDays(last, 1), windowFirst: period.from });
      }
      return weeks;
    });
}

export function compareWithDiary(
  weeks: readonly WeekInference[],
  diary: readonly DiaryEntry[],
  options: CompareOptions,
): Comparison {
  const rows = weeks.flatMap(({ week, inference }) =>
    inference.results.flatMap((result): ComparisonRow[] => {
      const expected = diaryLevel(diary, {
        building: inference.building,
        date: week.first,
        serviceId: result.serviceId,
        zones: result.unit.zones,
      });
      if (expected === undefined) return [];
      return [
        {
          week,
          serviceId: result.serviceId,
          unit: result.unit,
          expected,
          inferred: result.level,
          confidence: result.confidence,
          hit: result.level === expected,
          simulated: options.simulation || result.usesSimulatedData,
          dataCoverage: result.dataCoverage,
        },
      ];
    }),
  );
  const building = weeks[0]?.inference.building ?? '';
  return {
    rows,
    real: summarize(
      rows.filter((row) => !row.simulated),
      diary,
      building,
    ),
    simulated: summarize(
      rows.filter((row) => row.simulated),
      diary,
      building,
    ),
  };
}

/** Por debajo de esto, una semana se cuenta como con pocos datos en la tabla de cobertura. */
export const LOW_DATA_COVERAGE = 0.9;

/** La cobertura de datos de un servicio en la campaña, real o simulada. */
export interface CoverageSummary {
  serviceId: string;
  simulated: boolean;
  /** Semanas y unidades comparadas. */
  compared: number;
  mean: number;
  min: number;
  /** Cuántas tienen menos de `LOW_DATA_COVERAGE`. */
  lowWeeks: number;
}

/** La tabla de cobertura de la campaña: primero lo real, luego lo simulado, por servicio. */
export function coverageSummary(rows: readonly ComparisonRow[]): CoverageSummary[] {
  const summaries: CoverageSummary[] = [];
  for (const simulated of [false, true]) {
    const ofKind = rows.filter((row) => row.simulated === simulated);
    for (const serviceId of [...new Set(ofKind.map((row) => row.serviceId))].sort()) {
      const coverages = ofKind.filter((row) => row.serviceId === serviceId).map((row) => row.dataCoverage);
      summaries.push({
        serviceId,
        simulated,
        compared: coverages.length,
        mean: coverages.reduce((sum, coverage) => sum + coverage, 0) / coverages.length,
        min: Math.min(...coverages),
        lowWeeks: coverages.filter((coverage) => coverage < LOW_DATA_COVERAGE).length,
      });
    }
  }
  return summaries;
}

function summarize(rows: readonly ComparisonRow[], diary: readonly DiaryEntry[], building: string): ComparisonSummary {
  const serviceIds = [...new Set(rows.map((row) => row.serviceId))].sort();
  return {
    services: serviceIds.map((serviceId) =>
      serviceSummary(
        serviceId,
        rows.filter((row) => row.serviceId === serviceId),
      ),
    ),
    changes: levelChanges(rows, diary, building),
  };
}

function serviceSummary(serviceId: string, rows: readonly ComparisonRow[]): ServiceSummary {
  const hits = rows.filter((row) => row.hit).length;
  const cells = new Map<string, ConfusionCell>();
  for (const row of rows) {
    const key = `${row.expected}|${row.inferred}`;
    const cell = cells.get(key) ?? { expected: row.expected, inferred: row.inferred, count: 0 };
    cell.count += 1;
    cells.set(key, cell);
  }
  return {
    serviceId,
    compared: rows.length,
    hits,
    accuracy: rows.length === 0 ? 0 : hits / rows.length,
    confusion: [...cells.values()].sort(
      (first, second) =>
        first.expected - second.expected || String(first.inferred).localeCompare(String(second.inferred)),
    ),
  };
}

/** En cada unidad comparada, los cambios del diario entre periodos seguidos y en qué semana se ven. */
function levelChanges(rows: readonly ComparisonRow[], diary: readonly DiaryEntry[], building: string): LevelChange[] {
  const periods = diaryPeriods(diary, building)
    .filter((period) => period.expected === 'base')
    .sort((first, second) => first.from.localeCompare(second.from));
  const units = new Map<string, { serviceId: string; unit: RuleUnit }>();
  for (const row of rows) units.set(`${row.serviceId}|${row.unit.id}`, { serviceId: row.serviceId, unit: row.unit });

  const changes: LevelChange[] = [];
  for (const { serviceId, unit } of units.values()) {
    const levelIn = (period: DiaryEntry) =>
      diaryLevel(diary, { building, date: period.from, serviceId, zones: unit.zones });
    for (let index = 1; index < periods.length; index += 1) {
      const period = periods[index]!;
      const previous = levelIn(periods[index - 1]!);
      const current = levelIn(period);
      if (previous === undefined || current === undefined || previous === current) continue;
      const weekRows = rows
        .filter((row) => row.serviceId === serviceId && row.unit.id === unit.id && row.week.period.from === period.from)
        .sort((first, second) => first.week.number - second.week.number);
      if (weekRows.length === 0) continue;
      changes.push({
        serviceId,
        unitId: unit.id,
        previous,
        current,
        direction: current > previous ? 'up' : 'down',
        period,
        weeksCompared: weekRows.length,
        detectionWeek: weekRows.find((row) => row.hit)?.week.number ?? null,
        stabilizationWeek: stabilizationWeek(weekRows),
      });
    }
  }
  return changes.sort(
    (first, second) =>
      first.period.from.localeCompare(second.period.from) ||
      first.serviceId.localeCompare(second.serviceId) ||
      first.unitId.localeCompare(second.unitId),
  );
}

/** La primera semana desde la que aciertan todas las siguientes. */
function stabilizationWeek(rows: readonly ComparisonRow[]): number | null {
  let week: number | null = null;
  for (const row of rows) {
    if (!row.hit) week = null;
    else week ??= row.week.number;
  }
  return week;
}
