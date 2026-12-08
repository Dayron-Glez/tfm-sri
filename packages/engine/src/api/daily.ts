// Gráfica de evidencia por días (D-96): un valor al día por serie, nunca por
// horas. Así se ve si un equipo se usa o una zona se ocupa, pero no a qué hora
// (evidencias de ocupación agregadas, sin horarios personales). Pura.
import { METRIC_KIND, METRIC_UNITS, isStepActive, type Metric, type MetricKind } from '@sri/shared';
import type { DailyAggregate, DailySeries } from '@sri/shared/api';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';

/**
 * - `continuous` (temperatura, CO₂, potencia…): la media del día.
 * - `step` (ocupación, encendido, contacto): las horas del día en que está
 *   activa; en `contact`, las horas con la ventana abierta (D-104).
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
  const byDate = new Map<string, { values: number[]; slots: number }>();
  series.buckets.forEach((bucket, index) => {
    const date = dataset.calendar[index]?.date;
    if (date === undefined) return;
    const day = byDate.get(date) ?? { values: [], slots: 0 };
    day.slots += 1;
    if (bucket.value !== null) day.values.push(bucket.value);
    byDate.set(date, day);
  });
  return {
    installation: series.point.installation,
    metric,
    origin: series.point.origin,
    aggregate,
    unit: aggregate === 'hours_active' ? 'h' : METRIC_UNITS[metric],
    points: [...byDate.entries()].map(([date, { values, slots }]) => ({
      date,
      value: aggregateDay(aggregate, metric, values, stepHours),
      coverage: values.length / slots,
    })),
  };
}

function aggregateDay(
  aggregate: DailyAggregate,
  metric: Metric,
  values: readonly number[],
  stepHours: number,
): number | null {
  if (values.length === 0) return null;
  switch (aggregate) {
    case 'mean':
      return values.reduce((total, value) => total + value, 0) / values.length;
    case 'hours_active':
      return values.filter((value) => isStepActive(metric, value)).length * stepHours;
    case 'daily_increase':
      return values.reduce((total, value) => total + value, 0);
  }
}
