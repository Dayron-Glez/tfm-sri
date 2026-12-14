// KPIs de L-1a, iluminación según la ocupación (PLAN §9.3): cuánto tarda en
// apagarse la luz cuando la zona se queda vacía. Las evidencias son agregadas:
// una mediana, una proporción y un recuento, nunca a qué hora se fue nadie.
import type { KpiThresholds, Metric } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { intervalLookup } from '../dataset/interval-lookup.ts';
import type { Interval, Sample } from '../dataset/resample.ts';
import { activeRuns, type Run } from './runs.ts';
import { median } from './stats.ts';

export interface OccupancyLightingInput {
  /** `occupancy` de la zona. */
  occupancy: DatasetSeries;
  /** `power`, `state` o `illuminance` de la luz de la zona; manda la potencia, luego el estado. */
  light: readonly DatasetSeries[];
}

/** De dónde sale «luz encendida», por orden: la potencia, el relé y, sin circuito medido, la iluminancia. */
const LIGHT_SOURCES = ['power', 'state', 'illuminance'] as const satisfies readonly Metric[];
export type LightSource = (typeof LIGHT_SOURCES)[number];

/** La serie de la luz que manda entre las candidatas: la potencia, luego el relé, luego la iluminancia. */
export function lightSeries(candidates: readonly DatasetSeries[]): DatasetSeries | undefined {
  for (const metric of LIGHT_SOURCES) {
    const series = candidates.find((candidate) => candidate.point.metric === metric);
    if (series) return series;
  }
  return undefined;
}

export interface OccupancyLightingKpis {
  source: LightSource | null;
  /** La zona se queda vacía con la luz encendida y se llega a saber cuándo se apaga o que pasa de `leftOnMinutes`. */
  events: number;
  /**
   * Mediana de lo que tarda en apagarse, en minutos. Si sigue encendida cuando
   * vuelve alguien, cuenta lo que se vio, que ya pasa de `leftOnMinutes`.
   */
  medianOffMinutes: number | null;
  /** Parte de `events` con la luz encendida al menos `leftOnMinutes` sin nadie. */
  leftOnShare: number | null;
  /** Ausencias con la luz encendida que no se pueden juzgar: un hueco, no se vio salir a nadie o un corte de luz. */
  discarded: number;
}

export function occupancyLightingKpis(
  dataset: Dataset,
  input: OccupancyLightingInput,
  settings: KpiThresholds,
): OccupancyLightingKpis {
  const { onWatts, illuminanceStepLux, leftOnMinutes } = settings['L-1a'];
  const light = lightSeries(input.light);
  const source = LIGHT_SOURCES.find((metric) => metric === light?.point.metric) ?? null;
  const lightRuns = light ? lightOnRuns(light, onWatts, illuminanceStepLux) : [];
  const absences = activeRuns(input.occupancy.samples, (value) => value < 0.5, 0, input.occupancy.gaps);
  const leftOnMs = leftOnMinutes * 60_000;
  const touchesPowerCut = (interval: Interval) =>
    dataset.powerCuts.some((cut) => cut.from <= interval.to && cut.to >= interval.from);
  const delays: number[] = [];
  let discarded = 0;

  for (const absence of absences) {
    const run = lightRuns.find((item) => item.from <= absence.from && absence.from < item.to);
    if (!run) continue;
    // Sin ver la salida no se sabe desde cuándo está vacía.
    if (absence.restBeforeMs === null) {
      discarded++;
    } else if (run.ended && run.to <= absence.to) {
      if (touchesPowerCut({ from: absence.from, to: run.to })) discarded++;
      else delays.push(run.to - absence.from);
    } else {
      const seenOn = Math.min(run.to, absence.to) - absence.from;
      if (seenOn >= leftOnMs) delays.push(seenOn);
      // Si alguien vuelve antes con la luz encendida, no es un evento: no hubo tiempo de juzgarla.
      else if (!absence.ended || run.to < absence.to) discarded++;
    }
  }

  const medianDelay = median(delays);
  return {
    source,
    events: delays.length,
    medianOffMinutes: medianDelay === null ? null : medianDelay / 60_000,
    leftOnShare: delays.length === 0 ? null : delays.filter((delay) => delay >= leftOnMs).length / delays.length,
    discarded,
  };
}

function lightOnRuns(series: DatasetSeries, onWatts: number, stepLux: number): Run[] {
  const { metric } = series.point;
  if (metric === 'illuminance') {
    return activeRuns(
      lightFromIlluminance(series.samples, stepLux, series.gaps),
      (value) => value >= 0.5,
      0,
      series.gaps,
    );
  }
  const isOn = metric === 'power' ? (value: number) => value > onWatts : (value: number) => value >= 0.5;
  return activeRuns(series.samples, isOn, 0, series.gaps);
}

/**
 * La luz encendida (1) o apagada (0) según la iluminancia. Un salto de al menos
 * `stepLux` entre dos muestras la enciende o la apaga, porque la luz natural
 * cambia despacio; por debajo de `stepLux` está apagada seguro. Mientras no se
 * sabe, como al empezar o tras un hueco, no hay muestra.
 */
function lightFromIlluminance(samples: readonly Sample[], stepLux: number, gaps: readonly Interval[]): Sample[] {
  const result: Sample[] = [];
  let on: boolean | null = null;
  let previous: Sample | undefined;
  const gapLookup = intervalLookup(gaps);
  for (const sample of samples) {
    const before = previous;
    const afterGap = before && gapLookup.overlaps({ from: before.ts, to: sample.ts });
    const change = before && !afterGap ? sample.value - before.value : 0;
    if (afterGap) on = null;
    if (sample.value < stepLux || change <= -stepLux) on = false;
    else if (change >= stepLux) on = true;
    previous = sample;
    if (on !== null) result.push({ ...sample, value: on ? 1 : 0 });
  }
  return result;
}
