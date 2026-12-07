// Las gráficas por días de la evidencia (D-96): un valor por día, nunca por
// horas. Las series de una unidad con la misma métrica y unidad van juntas
// (la temperatura del salón y la de la cocina, por ejemplo). Los días con pocos
// datos se marcan, porque una suma (horas, energía) sale más baja que la real,
// y los días sin ningún dato se sombrean. Puro, con tests: los componentes
// solo dibujan.
import type { DailySeries } from '@sri/shared/api';
import type { EChartsOption } from 'echarts';
import {
  METRIC_LABELS,
  PARTIAL_DAY_COVERAGE,
  dailyAggregateLabel,
  formatDate,
  formatNumber,
  formatShare,
} from '../format.ts';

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
  title: string;
  /** Qué es cada valor: «media diaria (°C)», «horas al día con la zona ocupada (h)». */
  subtitle: string;
  kind: DailyChartKind;
  unit: string;
  decimals: number;
  series: DailyChartSeries[];
  /** Algún día con datos pero incompleto. */
  hasPartialDays: boolean;
  /** Horas de ocupación: la gráfica lo recuerda (solo por días, CLAUDE.md). */
  isOccupancy: boolean;
}

export interface DailyChartRow {
  date: string;
  /** Un valor por serie del grupo, en su orden; null si ese día no tiene datos. */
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

export function dailyChartGroups(daily: readonly DailySeries[]): DailyChartGroup[] {
  const groups = new Map<string, DailyChartGroup>();
  for (const source of daily) {
    const key = `${source.metric}|${source.aggregate}|${source.unit}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: METRIC_LABELS[source.metric],
        subtitle: dailyAggregateLabel(source.aggregate, source.unit, source.metric),
        kind: source.aggregate === 'mean' ? 'line' : 'columns',
        unit: source.unit,
        decimals: DECIMALS_BY_UNIT[source.unit] ?? 1,
        series: [],
        hasPartialDays: false,
        isOccupancy: source.metric === 'occupancy',
      };
      groups.set(key, group);
    }
    group.series.push({ key: `series${group.series.length}`, name: source.installation, source });
    if (source.points.some((point) => isPartialDay(point.value, point.coverage))) group.hasPartialDays = true;
  }
  return [...groups.values()];
}

/** Una fila por día de cualquiera de las series, en orden; un día que falta en una serie no tiene datos. */
export function dailyChartRows(series: readonly DailySeries[]): DailyChartRow[] {
  const dates = [...new Set(series.flatMap((one) => one.points.map((point) => point.date)))].sort();
  const byDate = series.map((one) => new Map(one.points.map((point) => [point.date, point])));
  return dates.map((date) => ({
    date,
    values: byDate.map((points) => points.get(date)?.value ?? null),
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

// La gráfica de ECharts, hasta que DailyChart la sustituya.
export function seriesTitle(series: DailySeries): string {
  return `${series.installation} · ${series.metric}`;
}

/** Días con datos pero con menos de los necesarios para fiarse de una suma. */
export function partialDayCount(series: DailySeries): number {
  return series.points.filter((point) => point.value !== null && point.coverage < PARTIAL_DAY_COVERAGE).length;
}

export function dailyChartOption(series: DailySeries): EChartsOption {
  const yName = dailyAggregateLabel(series.aggregate, series.unit);
  return {
    // Una descripción de la gráfica para lectores de pantalla (el lienzo no tiene texto).
    aria: { enabled: true },
    grid: { left: 56, right: 16, top: 32, bottom: 32 },
    tooltip: {
      trigger: 'item',
      formatter: (params) => {
        const index = Array.isArray(params) ? 0 : (params.dataIndex ?? 0);
        const point = series.points[index];
        if (!point) return '';
        const value = point.value === null ? 'sin datos' : `${formatNumber(point.value, 2)} ${series.unit}`;
        const partial =
          point.coverage < PARTIAL_DAY_COVERAGE ? ` (día con datos en el ${formatShare(point.coverage)})` : '';
        return `${formatDate(point.date)}: ${value}${partial}`;
      },
    },
    xAxis: { type: 'category', data: series.points.map((point) => formatDate(point.date)) },
    yAxis: { type: 'value', name: yName, nameTextStyle: { align: 'left' } },
    series: [
      {
        type: series.aggregate === 'mean' ? 'line' : 'bar',
        name: yName,
        data: series.points.map((point) => ({
          value: point.value,
          // Un día parcial se dibuja hueco: no se confunde con un día con poco uso.
          itemStyle: point.coverage < PARTIAL_DAY_COVERAGE ? { opacity: 0.35 } : {},
        })),
      },
    ],
  };
}
