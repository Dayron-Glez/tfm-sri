// Lo que enseña la sección Escenarios (tablero «Sección Escenarios»), sacado de
// la comparación con el diario (D-93). Puro, con tests.
//
// La misma maqueta vale para las dos bases: en la de simulación, la campaña es
// todo lo comparado; en la real, solo lo medido. Las filas con datos simulados
// de la base real van aparte y no entran en ninguna cifra (D-28).
//
// «Desconocido» cuenta como no acierto en el porcentaje (D-93), pero se pinta
// «sin juzgar», no como un fallo.
import { LOW_DATA_COVERAGE, type ComparisonResponse, type Confidence } from '@sri/shared/api';
import { formatDayShort, formatNumber, formatShare } from '../format.ts';
import { placeName, type Place } from './places.ts';

type Row = ComparisonResponse['rows'][number];
type Summary = ComparisonResponse['real'];
type Change = Summary['changes'][number];
/** Un nivel inferido: el número o «desconocido». */
type RuleLevel = Row['inferred'];

const UNKNOWN = 'desconocido' as const;

/** Espacio duro: «28 nov» no se parte y el « ·» nunca empieza línea. */
const NBSP = String.fromCharCode(0xa0);
const SEP = `${NBSP}· `;

/** «28 nov», sin partirse. */
export function day(date: string): string {
  return formatDayShort(date).replace(' ', NBSP);
}

/** «28 nov – 4 dic»; en el mismo mes, «12 – 18 dic». */
export function dayRange(first: string, last: string): string {
  if (first === last) return day(first);
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  return `${sameMonth ? Number(first.slice(8)) : day(first)} – ${day(last)}`;
}

/** «70,8 %», «50,0 %»: el acierto global siempre con un decimal, como el acuerdo del Resumen. */
const ONE_DECIMAL_PERCENT = new Intl.NumberFormat('es-ES', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** «a, b y c». */
function joinAnd(parts: readonly string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}`;
}

/** El día de hoy, «AAAA-MM-DD», en la zona del edificio. */
export function localDay(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

// ── Qué se enseña ─────────────────────────────────────────────────────────────

export type ScenariosState =
  /** El diario no tiene semanas de este edificio: no hay nada que comparar. */
  | 'no-diary'
  /** La campaña de la base real aún no ha cerrado ninguna semana. */
  | 'pending'
  | 'ready';

/** Se decide con las filas y las semanas pendientes, nunca con el id del edificio. */
export function scenariosState(comparison: ComparisonResponse): ScenariosState {
  if (comparison.rows.length > 0) return 'ready';
  return comparison.pending.length > 0 ? 'pending' : 'no-diary';
}

/**
 * La campaña de la base real sigue en marcha: le quedan semanas por cerrar. Mientras tanto, la
 * acción principal de la vista es ver la campaña simulada y «Recalcular» le cede el sitio (D-105, D-117).
 */
export function campaignInProgress(comparison: ComparisonResponse): boolean {
  return !comparison.simulation && comparison.pending.length > 0;
}

/** Las filas de la campaña de esta base: en la real, sin las que usan datos simulados (D-28). */
export function campaignRows(comparison: ComparisonResponse): Row[] {
  return comparison.simulation ? comparison.rows : comparison.rows.filter((row) => !row.simulated);
}

/** El resumen que va con esas filas. */
export function campaignSummary(comparison: ComparisonResponse): Summary {
  return comparison.simulation ? comparison.simulated : comparison.real;
}

// ── Semanas de la campaña ─────────────────────────────────────────────────────

export type WeekState = 'compared' | 'current' | 'pending';

export interface CampaignWeek {
  key: string;
  period: string;
  periodFrom: string;
  week: number;
  first: string;
  last: string;
  state: WeekState;
  /** Solo las que faltan: el día en que se comparan. */
  comparedOn: string | null;
  /** Parte de la semana que ha pasado: 1 si ya se comparó, 0 si no ha empezado. */
  progress: number;
}

const weekKey = (periodFrom: string, week: number) => `${periodFrom}|${week}`;

/** Todas las semanas de la campaña en orden: las comparadas (de las filas) y las que faltan. */
export function campaignWeeks(comparison: ComparisonResponse, today: string): CampaignWeek[] {
  const weeks = new Map<string, CampaignWeek>();
  for (const row of comparison.rows) {
    const key = weekKey(row.periodFrom, row.week);
    if (weeks.has(key)) continue;
    weeks.set(key, {
      key,
      period: row.period,
      periodFrom: row.periodFrom,
      week: row.week,
      first: row.first,
      last: row.last,
      state: 'compared',
      comparedOn: null,
      progress: 1,
    });
  }
  for (const pending of comparison.pending) {
    const current = pending.first <= today && today <= pending.last;
    weeks.set(weekKey(pending.periodFrom, pending.week), {
      key: weekKey(pending.periodFrom, pending.week),
      period: pending.period,
      periodFrom: pending.periodFrom,
      week: pending.week,
      first: pending.first,
      last: pending.last,
      state: current ? 'current' : 'pending',
      comparedOn: pending.comparedOn,
      // Hoy cuenta: el 8 dic es el día 4 de la semana del 5 al 11.
      progress: current ? (daysBetween(pending.first, today) + 1) / (daysBetween(pending.first, pending.last) + 1) : 0,
    });
  }
  return [...weeks.values()].sort(
    (first, second) => first.periodFrom.localeCompare(second.periodFrom) || first.week - second.week,
  );
}

export interface PeriodGroup<Item> {
  period: string;
  periodFrom: string;
  items: Item[];
}

/** Agrupa por periodo, en el orden en que llegan. */
export function groupByPeriod<Item extends { period: string; periodFrom: string }>(
  items: readonly Item[],
): PeriodGroup<Item>[] {
  const groups: PeriodGroup<Item>[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last && last.periodFrom === item.periodFrom) last.items.push(item);
    else groups.push({ period: item.period, periodFrom: item.periodFrom, items: [item] });
  }
  return groups;
}

export interface StripWeek {
  key: string;
  label: string;
  state: string;
  sub: string;
  progress: number;
  current: boolean;
  aria: string;
}

const WEEK_STATE_LABELS: Record<WeekState, string> = {
  compared: 'comparada',
  current: 'en curso',
  pending: 'pendiente',
};

/** La tira de semanas de la campaña real, por periodo. */
export function weekStrip(weeks: readonly CampaignWeek[]): PeriodGroup<StripWeek>[] {
  return groupByPeriod(weeks).map((group) => ({
    ...group,
    items: group.items.map((week): StripWeek => {
      const state = WEEK_STATE_LABELS[week.state];
      const sub = week.comparedOn === null ? dayRange(week.first, week.last) : `se compara el ${day(week.comparedOn)}`;
      return {
        key: week.key,
        label: `S${week.week}`,
        state,
        sub,
        progress: week.progress,
        current: week.state === 'current',
        aria: `${week.period}, semana ${week.week}: ${state}, ${sub}`,
      };
    }),
  }));
}

// ── Tarjeta de la campaña ─────────────────────────────────────────────────────

export interface CampaignHeader {
  title: string;
  meta: string;
}

export function campaignHeader(comparison: ComparisonResponse, weeks: readonly CampaignWeek[]): CampaignHeader {
  const compared = weeks.filter((week) => week.state === 'compared').length;
  const parts = [`${compared} de ${weeks.length} semanas comparadas`];
  const first = weeks[0];
  const last = weeks.at(-1);
  if (first && last) parts.unshift(dayRange(first.first, last.last));
  const next = comparison.pending[0];
  if (next) parts.push(`la siguiente, el ${day(next.comparedOn)}`);
  return {
    title: comparison.simulation ? 'Campaña simulada' : 'Campaña real',
    meta: parts.join(SEP),
  };
}

export interface CampaignStat {
  label: string;
  value: string;
  /** «/ 24», «semanas»: lo que va tras la cifra, en gris. */
  of?: string;
  foot: string;
}

const isUnknown = (level: RuleLevel) => level === UNKNOWN;

/** Las cuatro cifras de la campaña. */
export function campaignStats(
  rows: readonly Row[],
  changes: readonly Change[],
  pendingWeeks: readonly CampaignWeek[],
): CampaignStat[] {
  const total = rows.length;
  const hits = rows.filter((row) => row.hit).length;
  const unjudged = rows.filter((row) => isUnknown(row.inferred)).length;
  const detected = changes.filter((change) => change.detectionWeek !== null);
  const withGaps = rows.filter((row) => row.dataCoverage < LOW_DATA_COVERAGE);

  const accuracy: CampaignStat = {
    label: 'Acierto global',
    value: total === 0 ? '—' : ONE_DECIMAL_PERCENT.format(hits / total),
    foot: `${hits} de ${plural(total, 'comparación', 'comparaciones')}${SEP}${unjudged} sin juzgar`,
  };

  // El primer periodo que aún no tiene ninguna semana comparada: con él llegará el primer cambio.
  const comparedPeriods = new Set(rows.map((row) => row.periodFrom));
  const nextPeriod = pendingWeeks.find((week) => !comparedPeriods.has(week.periodFrom));
  const changesStat: CampaignStat =
    changes.length === 0
      ? {
          label: 'Cambios detectados',
          value: '—',
          foot: nextPeriod
            ? `el primero llega con el ${lowerFirst(nextPeriod.period)} (${day(nextPeriod.periodFrom)})`
            : 'el diario no cambia de nivel',
        }
      : {
          label: 'Cambios detectados',
          value: String(detected.length),
          of: `/ ${changes.length}`,
          foot: changesFoot(changes),
        };

  const firstWeek = detected.filter((change) => change.detectionWeek === 1).length;
  const meanDetection =
    detected.length === 0 ? null : detected.reduce((sum, change) => sum + change.detectionWeek!, 0) / detected.length;
  const detection: CampaignStat =
    meanDetection === null
      ? {
          label: 'Detección media',
          value: '—',
          foot: changes.length === 0 ? 'sin cambios todavía' : 'ningún cambio detectado',
        }
      : {
          label: 'Detección media',
          value: formatNumber(meanDetection, 1),
          of: meanDetection === 1 ? 'semana' : 'semanas',
          foot: `tras cambiar de escenario${SEP}${firstWeek} de ${changes.length} en la primera`,
        };

  const gaps: CampaignStat = {
    label: 'Comparaciones con huecos',
    value: String(withGaps.length),
    of: `/ ${total}`,
    foot: gapsFoot(withGaps),
  };
  return [accuracy, changesStat, detection, gaps];
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function changesFoot(changes: readonly Change[]): string {
  const missed = changes.filter((change) => change.detectionWeek === null).length;
  const late = changes.filter(
    (change) => change.detectionWeek !== null && change.stabilizationWeek !== change.detectionWeek,
  ).length;
  const parts = [
    ...(missed > 0 ? [`${missed} sin detectar`] : []),
    ...(late > 0 ? [`${late} ${late === 1 ? 'se estabiliza' : 'se estabilizan'} más tarde`] : []),
  ];
  return parts.length === 0 ? 'estables desde la semana en que se detectan' : joinAnd(parts);
}

function gapsFoot(withGaps: readonly Row[]): string {
  const [only] = withGaps;
  if (withGaps.length === 0) return `todas con al menos el ${formatShare(LOW_DATA_COVERAGE)} de los datos`;
  if (withGaps.length === 1 && only) {
    return `${only.serviceId} en ${only.period} S${only.week}: ${formatShare(only.dataCoverage)} de los datos`;
  }
  return `con menos del ${formatShare(LOW_DATA_COVERAGE)} de los datos`;
}

// ── Acierto por servicio ──────────────────────────────────────────────────────

/** El resultado de una semana: acierta, falla, sin juzgar («desconocido») o pendiente. */
export type WeekResult = 'hit' | 'miss' | 'unjudged' | 'pending';

export function rowResult(row: Pick<Row, 'inferred' | 'hit'>): Exclude<WeekResult, 'pending'> {
  if (isUnknown(row.inferred)) return 'unjudged';
  return row.hit ? 'hit' : 'miss';
}

export const RESULT_LABELS: Record<WeekResult, string> = {
  hit: 'acierta',
  miss: 'falla',
  unjudged: 'sin juzgar',
  pending: 'pendiente',
};

export interface AccuracyItem {
  key: string;
  serviceId: string;
  unitId: string;
  shortName: string;
  /** El lugar, solo si el servicio tiene más de una unidad; si no, ya lo dice el servicio. */
  unitLabel: string | null;
  place: Place;
  hits: number;
  compared: number;
  /** Una marca por semana comparada y, detrás, las pendientes. */
  results: WeekResult[];
  rows: Row[];
  aria: string;
}

const unitKey = (serviceId: string, unitId: string) => `${serviceId}|${unitId}`;

/** Cada servicio y unidad de la campaña, de más a menos aciertos. */
export function accuracyItems(
  rows: readonly Row[],
  pendingWeeks: number,
  shortNames: ReadonlyMap<string, string>,
  places: ReadonlyMap<string, Place>,
): AccuracyItem[] {
  const byUnit = new Map<string, Row[]>();
  for (const row of rows) {
    const key = unitKey(row.serviceId, row.unitId);
    byUnit.set(key, [...(byUnit.get(key) ?? []), row]);
  }
  const unitsOf = (serviceId: string) => [...byUnit.values()].filter(([row]) => row?.serviceId === serviceId).length;
  return [...byUnit.entries()]
    .map(([key, unitRows]): AccuracyItem => {
      const sorted = [...unitRows].sort(
        (first, second) => first.periodFrom.localeCompare(second.periodFrom) || first.week - second.week,
      );
      const { serviceId, unitId } = sorted[0]!;
      const results = sorted.map(rowResult);
      const count = (result: WeekResult) => results.filter((item) => item === result).length;
      const hits = count('hit');
      const shortName = shortNames.get(serviceId) ?? serviceId;
      const place = placeName(places, unitId);
      const extra = [
        ...(count('miss') > 0 ? [plural(count('miss'), 'falla', 'fallan')] : []),
        ...(count('unjudged') > 0 ? [`${count('unjudged')} sin juzgar`] : []),
        ...(pendingWeeks > 0 ? [plural(pendingWeeks, 'pendiente', 'pendientes')] : []),
      ];
      const unitLabel = unitsOf(serviceId) > 1 ? place.label : null;
      return {
        key,
        serviceId,
        unitId,
        shortName,
        unitLabel,
        place,
        hits,
        compared: sorted.length,
        results: [...results, ...Array.from({ length: pendingWeeks }, (): WeekResult => 'pending')],
        rows: sorted,
        aria:
          `${serviceId}, ${shortName}${unitLabel ? `, ${unitLabel}` : ''}: acierta ${hits} de ` +
          `${plural(sorted.length, 'semana', 'semanas')}${extra.length > 0 ? `, ${joinAnd(extra)}` : ''}`,
      };
    })
    .sort(
      (first, second) =>
        second.hits - first.hits ||
        first.serviceId.localeCompare(second.serviceId) ||
        first.unitId.localeCompare(second.unitId),
    );
}

/**
 * El elegido sale solo de la ruta (#escenarios/L-1a/bedroom_f3), así «Atrás» y
 * un enlace compartido lo cambian: el servicio y su unidad; sin unidad, la
 * primera del servicio; sin servicio, el primero que falla algún nivel, que es
 * lo que hay que mirar.
 */
export function selectedAccuracyItem(
  items: readonly AccuracyItem[],
  serviceId: string | undefined,
  unitId: string | undefined,
): AccuracyItem | undefined {
  return (
    items.find((item) => item.serviceId === serviceId && item.unitId === unitId) ??
    items.find((item) => item.serviceId === serviceId) ??
    items.find((item) => item.results.includes('miss')) ??
    items[0]
  );
}

// ── Estabilidad del elegido ───────────────────────────────────────────────────

export interface StabilityPoint {
  key: string;
  period: string;
  week: number;
  /** «28 nov – 11 dic»: la ventana acumulada con que se infiere (D-93). */
  window: string;
  expected: number;
  inferred: RuleLevel;
  /** Sin nivel no hay confianza que dar. */
  confidence: Confidence | null;
  coverage: number;
  result: Exclude<WeekResult, 'pending'>;
}

/** Una ranura por semana de la campaña: la de una semana comparada lleva su punto. */
export interface StabilitySlot {
  week: CampaignWeek;
  point: StabilityPoint | null;
}

export function stabilitySlots(item: AccuracyItem, weeks: readonly CampaignWeek[]): StabilitySlot[] {
  const byWeek = new Map(item.rows.map((row) => [weekKey(row.periodFrom, row.week), row]));
  return weeks.map((week) => {
    const row = byWeek.get(week.key);
    return {
      week,
      point:
        row === undefined
          ? null
          : {
              key: week.key,
              period: row.period,
              week: row.week,
              window: dayRange(row.windowFirst, row.last),
              expected: row.expected,
              inferred: row.inferred,
              confidence: isUnknown(row.inferred) ? null : row.confidence,
              coverage: row.dataCoverage,
              result: rowResult(row),
            },
    };
  });
}

/**
 * Una fila de la tabla gemela del acierto: el resultado de cada semana de la
 * campaña, «pendiente» si aún no se ha comparado y null si se comparó sin esta unidad.
 */
export function accuracyWeekResults(item: AccuracyItem, weeks: readonly CampaignWeek[]): (WeekResult | null)[] {
  const byWeek = new Map(item.rows.map((row) => [weekKey(row.periodFrom, row.week), rowResult(row)]));
  return weeks.map((week) => byWeek.get(week.key) ?? (week.state === 'compared' ? null : 'pending'));
}

/** «MC-3, Calefactor del baño · planta 2: acierta 4 de 6 semanas, 5 pendientes.» */
export function stabilityAria(item: AccuracyItem, pendingWeeks: number): string {
  const pending = pendingWeeks > 0 ? `, ${plural(pendingWeeks, 'pendiente', 'pendientes')}` : '';
  return (
    `${item.serviceId}, ${item.place.label}: acierta ${item.hits} de ` +
    `${plural(item.compared, 'semana', 'semanas')}${pending}. La vista Tabla tiene los mismos datos.`
  );
}

// ── Confusión de toda la campaña ──────────────────────────────────────────────

export interface ConfusionCell {
  inferred: RuleLevel;
  count: number;
  hit: boolean;
  /** Un nivel distinto del esperado, no «desconocido». */
  wrong: boolean;
  /** 0 sin comparaciones; 1, 2–3, 4–6 y 7 o más: la rampa no se satura con cuentas de 10. */
  bucket: 0 | 1 | 2 | 3 | 4;
}

export interface ConfusionMatrix {
  /** Los niveles inferidos que se ven como columna: los que aparecen como esperado o inferido. */
  levels: number[];
  hasUnknown: boolean;
  rows: { expected: number; cells: ConfusionCell[] }[];
  total: number;
}

const bucketOf = (count: number): ConfusionCell['bucket'] =>
  count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;

/** La matriz global: la suma de la de cada servicio. */
export function confusionMatrix(summary: Summary): ConfusionMatrix {
  const counts = new Map<string, number>();
  for (const service of summary.services) {
    for (const cell of service.confusion) {
      const key = `${cell.expected}|${cell.inferred}`;
      counts.set(key, (counts.get(key) ?? 0) + cell.count);
    }
  }
  const cells = summary.services.flatMap((service) => service.confusion);
  const expectedLevels = [...new Set(cells.map((cell) => cell.expected))].sort((a, b) => a - b);
  const inferredLevels = cells.flatMap((cell) => (typeof cell.inferred === 'number' ? [cell.inferred] : []));
  const levels = [...new Set([...expectedLevels, ...inferredLevels])].sort((a, b) => a - b);
  const hasUnknown = cells.some((cell) => isUnknown(cell.inferred));
  const columns: RuleLevel[] = [...levels, ...(hasUnknown ? [UNKNOWN] : [])];
  return {
    levels,
    hasUnknown,
    rows: expectedLevels.map((expected) => ({
      expected,
      cells: columns.map((inferred): ConfusionCell => {
        const count = counts.get(`${expected}|${inferred}`) ?? 0;
        return {
          inferred,
          count,
          hit: inferred === expected && count > 0,
          wrong: !isUnknown(inferred) && inferred !== expected && count > 0,
          bucket: bucketOf(count),
        };
      }),
    })),
    total: cells.reduce((sum, cell) => sum + cell.count, 0),
  };
}

/** El pie de la matriz: de qué son los no aciertos. Los niveles equivocados, uno a uno. */
export function confusionFootnote(rows: readonly Row[], weeksCompared: number): string {
  const misses = rows.filter((row) => !row.hit);
  const unknown = misses.filter((row) => isUnknown(row.inferred)).length;
  const wrong = misses
    .filter((row) => !isUnknown(row.inferred))
    .map(
      (row) =>
        `${row.serviceId} en ${row.period} S${row.week} (${row.inferred} en vez de ${row.expected}, confianza ${row.confidence})`,
    );
  if (misses.length === 0) return 'Todas las comparaciones aciertan.';
  if (wrong.length === 0) {
    const why =
      weeksCompared === 1
        ? 'con una semana aún no hay eventos suficientes para juzgar.'
        : 'la regla no tiene evidencia suficiente para juzgar.';
    return `${misses.length === 1 ? 'El no acierto es' : `Los ${misses.length} no aciertos son`} «desconocido»: ${why}`;
  }
  const wrongText = `${wrong.length === 1 ? 'es un nivel equivocado' : `son niveles equivocados`}: ${joinAnd(wrong)}.`;
  if (unknown === 0) {
    return misses.length === 1 ? `El no acierto ${wrongText}` : `Los ${misses.length} no aciertos ${wrongText}`;
  }
  return (
    `De los ${misses.length} no aciertos, ${unknown} ${unknown === 1 ? 'es' : 'son'} «desconocido» ` +
    `(la regla no tiene evidencia suficiente para juzgar) y ${wrong.length} ${wrongText}`
  );
}

// ── Cambios de nivel ──────────────────────────────────────────────────────────

export type ChangeSortKey = 'service' | 'period' | 'change' | 'detection' | 'stabilization';
export type SortDirection = 'asc' | 'desc';

export interface ChangeRow {
  key: string;
  serviceId: string;
  unit: string;
  period: string;
  previous: number;
  current: number;
  /** «sube de 0 a 1». */
  direction: string;
  detection: string | null;
  stabilization: string | null;
}

/**
 * Ordenadas por la columna elegida; a igualdad, por periodo y servicio. Lo que
 * no se detecta o no se estabiliza va al final en los dos sentidos.
 */
export function changeRows(
  changes: readonly Change[],
  places: ReadonlyMap<string, Place>,
  key: ChangeSortKey,
  direction: SortDirection,
): ChangeRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  const sortedWeek = (change: Change): number | null =>
    key === 'detection' ? change.detectionWeek : key === 'stabilization' ? change.stabilizationWeek : 0;
  // Antes que el sentido: «nunca» no es la semana más alta, así que no sube al invertir el orden.
  const neverLast = (first: Change, second: Change) =>
    Number(sortedWeek(first) === null) - Number(sortedWeek(second) === null);
  const compareBy = (first: Change, second: Change): number => {
    switch (key) {
      case 'service':
        return first.serviceId.localeCompare(second.serviceId) || first.unitId.localeCompare(second.unitId);
      case 'period':
        return first.periodFrom.localeCompare(second.periodFrom);
      case 'change':
        return first.current - first.previous - (second.current - second.previous);
      case 'detection':
      case 'stabilization':
        return (sortedWeek(first) ?? 0) - (sortedWeek(second) ?? 0);
    }
  };
  return [...changes]
    .sort(
      (first, second) =>
        neverLast(first, second) ||
        sign * compareBy(first, second) ||
        first.periodFrom.localeCompare(second.periodFrom) ||
        first.serviceId.localeCompare(second.serviceId),
    )
    .map((change) => ({
      key: `${change.periodFrom}|${change.serviceId}|${change.unitId}`,
      serviceId: change.serviceId,
      unit: placeName(places, change.unitId).label,
      period: change.period,
      previous: change.previous,
      current: change.current,
      direction: `${change.direction === 'up' ? 'sube' : 'baja'} de ${change.previous} a ${change.current}`,
      detection: change.detectionWeek === null ? null : `semana ${change.detectionWeek}`,
      stabilization: change.stabilizationWeek === null ? null : `semana ${change.stabilizationWeek}`,
    }));
}

/** «6 de 6 detectados». */
export function changesMeta(changes: readonly Change[]): string {
  if (changes.length === 0) return 'ninguno todavía';
  const detected = changes.filter((change) => change.detectionWeek !== null).length;
  return `${detected} de ${changes.length} ${changes.length === 1 ? 'detectado' : 'detectados'}`;
}

/** Sin cambios todavía: cuándo empieza el siguiente periodo y cuándo se compara su primera semana. */
export function noChangesText(pendingWeeks: readonly CampaignWeek[], rows: readonly Row[]): string {
  const comparedPeriods = new Set(rows.map((row) => row.periodFrom));
  const next = pendingWeeks.find((week) => !comparedPeriods.has(week.periodFrom));
  if (!next || next.comparedOn === null) return 'El diario no cambia de nivel en ninguna unidad comparada.';
  return (
    `Aún no hay cambios de escenario: el ${lowerFirst(next.period)} empieza el ${day(next.periodFrom)} ` +
    `y su primera semana se compara el ${day(next.comparedOn)}.`
  );
}

// ── Base real: filas con datos simulados ──────────────────────────────────────

export interface SimulatedRow {
  key: string;
  serviceId: string;
  shortName: string;
  place: Place;
  hits: number;
  compared: number;
}

/** Lo que en la base real usa datos simulados: va aparte y fuera de las cifras (D-28). */
export function simulatedRowsInReal(
  comparison: ComparisonResponse,
  shortNames: ReadonlyMap<string, string>,
  places: ReadonlyMap<string, Place>,
): SimulatedRow[] {
  if (comparison.simulation) return [];
  const units = new Map<string, Row[]>();
  for (const row of comparison.rows.filter((item) => item.simulated)) {
    const key = unitKey(row.serviceId, row.unitId);
    units.set(key, [...(units.get(key) ?? []), row]);
  }
  return [...units.entries()]
    .map(([key, rows]) => ({
      key,
      serviceId: rows[0]!.serviceId,
      shortName: shortNames.get(rows[0]!.serviceId) ?? rows[0]!.serviceId,
      place: placeName(places, rows[0]!.unitId),
      hits: rows.filter((row) => row.hit).length,
      compared: rows.length,
    }))
    .sort((first, second) => first.key.localeCompare(second.key));
}

/** Para el eje y de la gráfica: hasta el nivel más alto del catálogo, o el más alto que se ve si aún no ha llegado. */
export function levelAxisMax(maxLevel: number | undefined, points: readonly StabilityPoint[]): number {
  const seen = points.flatMap((point) => [
    point.expected,
    ...(typeof point.inferred === 'number' ? [point.inferred] : []),
  ]);
  return Math.max(maxLevel ?? 0, 1, ...seen);
}
