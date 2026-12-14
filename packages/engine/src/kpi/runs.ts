// Tramos en que algo está activo (un equipo en marcha, una ventana abierta), con
// la hora exacta de cada cambio: salen de las muestras originales y no de la
// rejilla de 5 min (D-75). Un hueco corta el tramo: no se inventa qué pasó en él.
import type { KpiThresholds, Metric } from '@sri/shared';
import type { DatasetSeries } from '../dataset/dataset.ts';
import { intervalLookup } from '../dataset/interval-lookup.ts';
import type { Interval, Sample } from '../dataset/resample.ts';

export interface Run extends Interval {
  /** Reposo conocido justo antes de empezar, en ms; `null` si la serie empieza activa o sigue a un hueco. */
  restBeforeMs: number | null;
  /** El reposo empezó al acabar otro tramo, así que es completo y no solo lo que se llegó a ver. */
  restAfterRun: boolean;
  /** `false` si la serie acaba o se corta con el tramo activo: no se sabe cuándo terminó. */
  ended: boolean;
}

/**
 * Tramos activos de una serie. Dos tramos separados por un reposo más corto que
 * `mergeBelowMs` son el mismo (los ciclos del termostato dentro de una marcha).
 * Las muestras van en orden de tiempo, como las da el dataset: copiarlas para
 * ordenarlas en cada llamada era lo más caro con una serie cada pocos segundos.
 */
export function activeRuns(
  samples: readonly Sample[],
  isActive: (value: number) => boolean,
  mergeBelowMs: number,
  gaps: readonly Interval[],
): Run[] {
  const gapLookup = intervalLookup(gaps);
  const runs: Run[] = [];
  let current: Run | null = null;
  let restSince: number | null = null;
  let restAfterRun = false;
  let previous: Sample | undefined;

  for (const sample of samples) {
    const before = previous;
    if (before && gapLookup.overlaps({ from: before.ts, to: sample.ts })) {
      if (current) runs.push({ ...current, to: before.ts, ended: false });
      current = null;
      restSince = null;
      restAfterRun = false;
    }
    previous = sample;

    if (isActive(sample.value)) {
      if (current) continue;
      const last = runs.at(-1);
      if (last?.ended && restAfterRun && restSince === last.to && sample.ts - last.to < mergeBelowMs) {
        runs.pop();
        current = { ...last, ended: false };
        continue;
      }
      current = {
        from: sample.ts,
        to: sample.ts,
        restBeforeMs: restSince === null ? null : sample.ts - restSince,
        restAfterRun,
        ended: false,
      };
    } else if (current) {
      runs.push({ ...current, to: sample.ts, ended: true });
      current = null;
      restSince = sample.ts;
      restAfterRun = true;
    } else {
      restSince ??= sample.ts;
    }
  }
  if (current && previous) runs.push({ ...current, to: previous.ts, ended: false });
  return runs;
}

/**
 * La serie que dice si un equipo está en marcha. La potencia manda sobre el
 * estado: el `state` de un enchufe es su relé, que sigue cerrado mientras el
 * termostato del aparato lo tiene parado.
 */
export function equipmentSeries(candidates: readonly DatasetSeries[]): DatasetSeries | undefined {
  return (
    candidates.find((series) => series.point.metric === 'power') ??
    candidates.find((series) => series.point.metric === 'state')
  );
}

export function isEquipmentOn(metric: Metric, onWatts: number): (value: number) => boolean {
  return metric === 'power' ? (value) => value > onWatts : (value) => value >= 0.5;
}

/**
 * Los tramos ya calculados de cada serie. MC-3 y DE-2 leen el mismo calefactor
 * en cada submuestra de la confianza (#238): la serie no cambia, así que sus
 * tramos tampoco, y la función sigue siendo pura. Se suelta con la serie.
 */
const equipmentRunsBySeries = new WeakMap<
  DatasetSeries,
  { settings: KpiThresholds['equipment']; runs: readonly Run[] }
>();

export function equipmentRuns(series: DatasetSeries, settings: KpiThresholds['equipment']): readonly Run[] {
  const cached = equipmentRunsBySeries.get(series);
  if (cached?.settings === settings) return cached.runs;
  const runs = activeRuns(
    series.samples,
    isEquipmentOn(series.point.metric, settings.onWatts),
    settings.cycleOffSeconds * 1000,
    series.gaps,
  );
  equipmentRunsBySeries.set(series, { settings, runs });
  return runs;
}
