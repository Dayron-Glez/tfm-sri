// Gráfica de evidencia por días (D-96): un valor al día por serie, nunca por
// horas. Así se ve si un equipo se usa o una zona se ocupa, pero no a qué hora
// (evidencias de ocupación agregadas, sin horarios personales). Pura.
import { METRIC_KIND, METRIC_UNITS, type MetricKind } from '@sri/shared';
import type { DailyAggregate, DailySeries } from '@sri/shared/api';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';

/**
 * - `continuous` (temperatura, CO₂, potencia…): la media del día.
 * - `step` (ocupación, encendido, contacto): las horas del día con valor 1.
 * - `counter` (energía): lo que sube el contador en el día.
 */
const AGGREGATE_BY_KIND: Record<MetricKind, DailyAggregate> = {
  continuous: 'mean',
  step: 'hours_active',
  counter: 'daily_increase',
};

export function dailySeries(dataset: Dataset, series: DatasetSeries): DailySeries {
  const { metric } = series.point;
  const aggregate = AGGREGATE_BY_KIND[METRIC_KIND[metric]];
  const stepHours = dataset.stepMinutes / 60;
  const byDate = new Map<string, number[]>();
  series.buckets.forEach((bucket, index) => {
    const date = dataset.calendar[index]?.date;
    if (date === undefined) return;
    const values = byDate.get(date) ?? [];
    if (bucket.value !== null) values.push(bucket.value);
    byDate.set(date, values);
  });
  return {
    installation: series.point.installation,
    metric,
    origin: series.point.origin,
    aggregate,
    unit: aggregate === 'hours_active' ? 'h' : METRIC_UNITS[metric],
    points: [...byDate.entries()].map(([date, values]) => ({
      date,
      value: aggregateDay(aggregate, values, stepHours),
    })),
  };
}

function aggregateDay(aggregate: DailyAggregate, values: readonly number[], stepHours: number): number | null {
  if (values.length === 0) return null;
  switch (aggregate) {
    case 'mean':
      return values.reduce((total, value) => total + value, 0) / values.length;
    case 'hours_active':
      return values.filter((value) => value >= 0.5).length * stepHours;
    case 'daily_increase':
      return values.reduce((total, value) => total + value, 0);
  }
}
