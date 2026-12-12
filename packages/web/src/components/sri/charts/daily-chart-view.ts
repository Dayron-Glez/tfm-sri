// Las gráficas por días de la evidencia (D-96): un valor por día, nunca por
// horas. Las series de una unidad con la misma métrica y unidad van juntas
// (la temperatura del salón y la de la cocina, por ejemplo). Un día con menos
// de la mitad de los datos es un hueco, no un cero; uno con datos pero
// incompleto se marca, porque una suma (horas, energía) sale más baja que la
// real; y los días sin datos de ninguna serie se sombrean. Puro, con tests:
// los componentes solo dibujan.
import type { DailySeries } from '@sri/shared/api';
import { EMPTY_DAY_COVERAGE, PARTIAL_DAY_COVERAGE, dailyHeading, formatNumber, formatShare } from '../../../format.ts';

/** Las medias van en línea; las sumas del día (horas, energía), en columnas. */
export type DailyChartKind = 'line' | 'columns';

export interface DailyChartSeries {
  /** Clave estable para la configuración de colores de la gráfica. */
  key: string;
  name: string;
  source: DailySeries;
}

export interface DailyChartGroup {
  key: string;
  /** «Temperatura», «Horas al día con la zona ocupada». */
  title: string;
  /** Qué es cada valor: «media diaria · °C», «total del día · h». */
  meta: string;
  kind: DailyChartKind;
  unit: string;
  decimals: number;
  /** Horas de un día: el eje va siempre de 0 a 24. */
  hoursOfDay: boolean;
  series: DailyChartSeries[];
  /** Algún día con datos pero incompleto. */
  hasPartialDays: boolean;
  /** Horas de ocupación: la gráfica lo recuerda (solo por días, CLAUDE.md). */
  isOccupancy: boolean;
}

export interface DailyChartRow {
  date: string;
  /** Un valor por serie del grupo, en su orden; null si ese día es un hueco. */
  values: (number | null)[];
  /** Parte del día con datos (0-1), por serie. */
  coverages: number[];
}

export interface MissingRange {
  /** Primer y último día sin datos, incluidos. */
  from: string;
  to: string;
  days: number;
}

/** Cifras con sentido para cada unidad: 835 W, 17,4 °C, 2,35 kWh. */
const DECIMALS_BY_UNIT: Record<string, number> = { W: 0, ppm: 0, lx: 0, kWh: 2 };

/** Con datos, pero menos de los necesarios para fiarse de una suma. */
export function isPartialDay(value: number | null, coverage: number): boolean {
  return value !== null && coverage < PARTIAL_DAY_COVERAGE;
}

/** El valor que se dibuja de un día: ninguno si le faltan más de la mitad de los datos. */
function drawnValue(point: DailySeries['points'][number] | undefined): number | null {
  return point === undefined || point.coverage < EMPTY_DAY_COVERAGE ? null : point.value;
}

/**
 * Los grupos de gráficas de una unidad. `seriesName` pone nombre a cada serie
 * a partir de su instalación (del perfil); sin él, el id.
 */
export function dailyChartGroups(
  daily: readonly DailySeries[],
  seriesName: (installation: string) => string = (installation) => installation,
): DailyChartGroup[] {
  const groups = new Map<string, DailyChartGroup>();
  for (const source of daily) {
    const key = `${source.metric}|${source.aggregate}|${source.unit}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        ...dailyHeading(source.aggregate, source.unit, source.metric),
        kind: source.aggregate === 'mean' ? 'line' : 'columns',
        unit: source.unit,
        decimals: DECIMALS_BY_UNIT[source.unit] ?? 1,
        hoursOfDay: source.aggregate === 'hours_active',
        series: [],
        hasPartialDays: false,
        isOccupancy: source.metric === 'occupancy',
      };
      groups.set(key, group);
    }
    group.series.push({ key: `series${group.series.length}`, name: seriesName(source.installation), source });
    if (source.points.some((point) => isPartialDay(drawnValue(point), point.coverage))) group.hasPartialDays = true;
  }
  return [...groups.values()];
}

export interface ValueAxis {
  domain: [number, number];
  ticks: number[];
  /** Decimales de las marcas: los del paso, no los de los datos. */
  tickDecimals: number;
}

/** Las horas de un día, cada 6 h. */
const HOURS_OF_DAY_AXIS: ValueAxis = { domain: [0, 24], ticks: [0, 6, 12, 18, 24], tickDecimals: 0 };

/** Un paso «redondo» (1, 2, 2,5, 5 o 10 por una potencia de diez) que parte el tramo en unas cuatro marcas. */
function niceStep(span: number): number {
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  return (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * power;
}

/**
 * El eje de valores con marcas redondas. Las horas de un día van siempre de 0
 * a 24, para que dos gráficas de horas se lean igual. Las columnas (sumas)
 * parten de cero; una línea (una media, 17 °C) se ajusta a su rango, con un
 * paso de aire abajo que nunca baja de cero si ningún valor es negativo.
 */
export function valueAxis(rows: readonly DailyChartRow[], kind: DailyChartKind, hoursOfDay = false): ValueAxis {
  if (hoursOfDay) return HOURS_OF_DAY_AXIS;
  const values = rows.flatMap((row) => row.values.filter((value): value is number => value !== null));
  if (values.length === 0) return { domain: [0, 1], ticks: [0, 1], tickDecimals: 0 };
  let low = 0;
  let high = Math.max(...values);
  if (kind === 'line') {
    const min = Math.min(...values);
    const roughStep = niceStep(Math.max(high - min, 1));
    low = Math.floor(min / roughStep) * roughStep - roughStep;
    // El aire de abajo no lleva a negativos lo que no puede serlo (una potencia, unas horas).
    if (min >= 0) low = Math.max(low, 0);
    high = Math.ceil(high / roughStep) * roughStep;
  }
  if (high <= low) high = low + 1;
  const step = niceStep(high - low);
  high = low + Math.ceil((high - low) / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let tick = low; tick <= high + step / 1000; tick += step) ticks.push(Number(tick.toFixed(6)));
  // Los decimales del paso: 2,5 → 1, 0,25 → 2.
  const tickDecimals = (String(Number(step.toFixed(6))).split('.')[1] ?? '').length;
  return { domain: [ticks[0]!, ticks.at(-1)!], ticks, tickDecimals };
}

/**
 * Una fila por día de cualquiera de las series, en orden. Un día que falta en
 * una serie, o al que le falta más de la mitad de los datos, es un hueco (null).
 */
export function dailyChartRows(series: readonly DailySeries[]): DailyChartRow[] {
  const dates = [...new Set(series.flatMap((one) => one.points.map((point) => point.date)))].sort();
  const byDate = series.map((one) => new Map(one.points.map((point) => [point.date, point])));
  return dates.map((date) => ({
    date,
    values: byDate.map((points) => drawnValue(points.get(date))),
    coverages: byDate.map((points) => points.get(date)?.coverage ?? 0),
  }));
}

/** Los tramos de días seguidos en que ninguna serie tiene datos, para sombrearlos. */
export function missingRanges(rows: readonly DailyChartRow[]): MissingRange[] {
  const ranges: MissingRange[] = [];
  let current: MissingRange | null = null;
  for (const row of rows) {
    if (row.values.every((value) => value === null)) {
      if (current) {
        current.to = row.date;
        current.days += 1;
      } else {
        current = { from: row.date, to: row.date, days: 1 };
        ranges.push(current);
      }
    } else {
      current = null;
    }
  }
  return ranges;
}

/**
 * Los días en que falta una serie pero otra sí tiene datos: en columnas se
 * marca su sitio, para que no parezca un cero. Los días sin ninguna serie ya
 * van sombreados.
 */
export function seriesGaps(rows: readonly DailyChartRow[]): { date: string; seriesIndex: number }[] {
  return rows.flatMap((row) =>
    row.values.every((value) => value === null)
      ? []
      : row.values.flatMap((value, seriesIndex) => (value === null ? [{ date: row.date, seriesIndex }] : [])),
  );
}

/**
 * La cobertura de un día en la tabla, corta para que quepa en una línea:
 * «98 % · incompleto» con una serie; con varias, una cifra por serie en el
 * orden de las columnas y con el % una sola vez («100 · 45 %»), sin repetir
 * sus nombres largos. Repetir el % ensanchaba la columna hasta desbordar la
 * tabla con tres series a 1280 px (D-119).
 */
export function coverageText(row: DailyChartRow): string {
  if (row.coverages.length === 1) {
    const coverage = row.coverages[0] ?? 0;
    return `${formatShare(coverage)}${coverage < PARTIAL_DAY_COVERAGE ? ' · incompleto' : ''}`;
  }
  return `${row.coverages.map((coverage) => formatNumber(coverage * 100, 0)).join(' · ')} %`;
}

export interface SeriesHeading {
  /** «Contacto de la ventana». */
  installation: string;
  /** «Baño, planta 2»; null si el nombre no lo lleva. */
  place: string | null;
}

/**
 * El nombre de una serie partido en dos líneas para la cabecera de la tabla:
 * la instalación arriba y el lugar debajo. Se parte por el último « · », porque
 * el nombre del perfil de la instalación puede llevar uno y el lugar no.
 */
export function seriesHeading(name: string): SeriesHeading {
  const separator = name.lastIndexOf(' · ');
  if (separator <= 0) return { installation: name, place: null };
  return { installation: name.slice(0, separator), place: name.slice(separator + 3) };
}
