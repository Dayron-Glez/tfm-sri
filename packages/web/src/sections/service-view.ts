// La gráfica por días de una serie de la evidencia (D-96): un punto por día,
// nunca por horas. Los días con pocos datos se marcan, porque una suma (horas,
// energía) sale más baja que la real. Puro, con tests: el componente solo la dibuja.
import type { DailySeries } from '@sri/shared/api';
import type { EChartsOption } from 'echarts';
import { PARTIAL_DAY_COVERAGE, dailyAggregateLabel, formatDate, formatNumber, formatShare } from '../format.ts';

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
