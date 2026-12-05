// Huecos de cada serie y su causa (D-13, D-70, D-75). Un hueco nunca se rellena:
// la causa dice si cuenta contra el sistema y qué intervalos debe ignorar un KPI.
import { externalGap, findGaps, type Gap, type StateChange } from '@sri/collector';
import type { InstallationType, Metric, Origin } from '@sri/shared';
import { overlap, type Interval, type Sample } from './resample.ts';

/** Una serie del edificio, con el `origin` que viaja hasta los resultados. */
export interface SeriesPoint {
  installation: string;
  installationType: InstallationType;
  zone: string;
  metric: Metric;
  origin: Origin;
}

export interface RawSeries {
  point: SeriesPoint;
  samples: readonly Sample[];
  /** Latido del dispositivo o periodo de sondeo, en segundos (`expectedSeries`). */
  maxIntervalSeconds: number;
}

/**
 * - `network`: faltó la red del equipo y el sistema se recuperó a tiempo (D-70); es ajeno.
 * - `power_cut`: coincide con un corte de luz (D-13).
 * - `general`: el resto de series también calla: el ordenador o la ingesta (D-13).
 * - `device`: solo falla este dispositivo.
 * - `excluded`: el día no entra en la submuestra de la confianza (`selectDays`).
 */
export const GAP_KINDS = ['network', 'power_cut', 'general', 'device', 'excluded'] as const;
export type GapKind = (typeof GAP_KINDS)[number];

export interface SeriesGap extends Gap {
  kind: GapKind;
}

export interface GapSettings {
  /** Un hueco supera el intervalo máximo esperado × esta tolerancia (`config/ingesta.yaml`). */
  gapTolerance: number;
  /** D-70 (`config/ingesta.yaml`). */
  maxRecoverySeconds: number;
}

/**
 * Tramos en que `load_power` se queda por debajo del umbral al menos
 * `minSeconds`, con dos datos bajos seguidos como mínimo (D-13). Un solo dato
 * bajo no basta: a 5 min entre datos (una serie rellenada desde FusionSolar,
 * D-97), una lectura suelta ya duraría más que el mínimo.
 */
export function findPowerCuts(samples: readonly Sample[], belowWatts: number, minSeconds: number): Interval[] {
  const sorted = [...samples].sort((first, second) => first.ts - second.ts);
  const cuts: Interval[] = [];
  let cutFrom: number | null = null;
  let lowSamples = 0;
  const close = (to: number) => {
    if (cutFrom !== null && lowSamples >= 2 && to - cutFrom >= minSeconds * 1000) cuts.push({ from: cutFrom, to });
    cutFrom = null;
    lowSamples = 0;
  };
  for (const sample of sorted) {
    if (sample.value < belowWatts) {
      cutFrom ??= sample.ts;
      lowSamples++;
    } else {
      close(sample.ts);
    }
  }
  const last = sorted.at(-1);
  if (last) close(last.ts);
  return cuts;
}

/**
 * Los huecos de cada serie, con su causa. Un hueco es `general` si en al menos
 * la mitad de él tampoco llegó nada de las demás series, contando como silencio
 * lo que supera el intervalo esperado de la más frecuente de ellas.
 */
export function classifyGaps(
  series: readonly RawSeries[],
  window: Interval,
  settings: GapSettings,
  stateChanges: ReadonlyMap<string, readonly StateChange[]>,
  powerCuts: readonly Interval[],
): SeriesGap[][] {
  const limits = series.map((item) => item.maxIntervalSeconds * settings.gapTolerance);
  const timestamps = series.map((item) =>
    item.samples
      .map((sample) => sample.ts)
      .filter((ts) => ts >= window.from && ts < window.to)
      .sort((first, second) => first - second),
  );
  const all = timestamps
    .flatMap((list, owner) => list.map((ts) => ({ ts, owner })))
    .sort((first, second) => first.ts - second.ts);

  return series.map((item, index) => {
    const gaps = findGaps(timestamps[index] ?? [], window.from, window.to, limits[index] ?? 0);
    if (gaps.length === 0) return [];
    const othersLimit = Math.min(...limits.filter((_, other) => other !== index));
    const silence = Number.isFinite(othersLimit)
      ? findGaps(
          all.filter((entry) => entry.owner !== index).map((entry) => entry.ts),
          window.from,
          window.to,
          othersLimit,
        )
      : [];
    const changes = stateChanges.get(item.point.installation) ?? [];
    return gaps.map((gap) => ({ ...gap, kind: gapKind(gap, changes, silence, powerCuts, settings, window.to) }));
  });
}

function gapKind(
  gap: Gap,
  changes: readonly StateChange[],
  silence: readonly Interval[],
  powerCuts: readonly Interval[],
  settings: GapSettings,
  windowTo: number,
): GapKind {
  if (externalGap(gap, changes, settings.maxRecoverySeconds, windowTo)) return 'network';
  if (powerCuts.some((cut) => overlap(gap, cut) > 0)) return 'power_cut';
  const silentMs = silence.reduce((total, interval) => total + overlap(gap, interval), 0);
  return silentMs >= (gap.to - gap.from) / 2 ? 'general' : 'device';
}
