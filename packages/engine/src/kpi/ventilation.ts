// KPIs de V-1a, control del caudal de aire (PLAN §9.3): si el CO₂ se mantiene
// acotado con la zona ocupada. Con ventilación por demanda se estabiliza; con
// caudal fijo o sin control sigue subiendo mientras dura la ocupación, así que
// la pendiente se mide en la segunda mitad de las ocupaciones largas.
// Las evidencias son agregadas: nunca cuándo hubo alguien.
import type { KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { median, quantile, slope } from './stats.ts';

export interface VentilationInput {
  /** `co2` de la zona. */
  co2: DatasetSeries;
  /** `occupancy` de la misma zona. */
  occupancy: DatasetSeries;
}

export interface VentilationKpis {
  /** Horas ocupadas con el CO₂ conocido. */
  occupiedHours: number;
  /** Con la zona ocupada, en ppm. */
  maxPpm: number | null;
  p95Ppm: number | null;
  /** Parte del tiempo ocupado por encima de `limitPpm`. */
  aboveLimitShare: number | null;
  /** Ocupaciones de al menos `minOccupiedMinutes` con pendiente. */
  periods: number;
  /** Mediana de la pendiente del CO₂ en la segunda mitad de esas ocupaciones, en ppm/h. */
  occupiedSlopePpmPerHour: number | null;
}

export function ventilationKpis(dataset: Dataset, input: VentilationInput, settings: KpiThresholds): VentilationKpis {
  const { limitPpm, minOccupiedMinutes } = settings['V-1a'];
  const stepHours = dataset.stepMinutes / 60;
  const isOccupied = (index: number) => (input.occupancy.buckets[index]?.value ?? 0) >= 0.5;
  const co2At = (index: number) => input.co2.buckets[index]?.value ?? null;

  const occupiedValues: number[] = [];
  const periods: number[][] = [];
  dataset.calendar.forEach((_, index) => {
    if (!isOccupied(index)) return;
    const value = co2At(index);
    if (value !== null) occupiedValues.push(value);
    const last = periods.at(-1);
    if (last?.at(-1) === index - 1) last.push(index);
    else periods.push([index]);
  });

  const slopes = periods
    .filter((period) => period.length * dataset.stepMinutes >= minOccupiedMinutes)
    .flatMap((period) => {
      const pairs = period.slice(Math.floor(period.length / 2)).flatMap((index) => {
        const value = co2At(index);
        return value === null ? [] : [[index * stepHours, value] as const];
      });
      return slope(pairs) ?? [];
    });

  const count = occupiedValues.length;
  return {
    occupiedHours: count * stepHours,
    maxPpm: count === 0 ? null : Math.max(...occupiedValues),
    p95Ppm: quantile(occupiedValues, 0.95),
    aboveLimitShare: count === 0 ? null : occupiedValues.filter((value) => value > limitPpm).length / count,
    periods: slopes.length,
    occupiedSlopePpmPerHour: median(slopes),
  };
}
