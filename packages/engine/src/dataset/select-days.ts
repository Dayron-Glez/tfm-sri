// Submuestras de días para la confianza (D-14, D-85). Un día que no entra no se
// quita de la rejilla: pasa a ser un hueco `excluded`. Así los KPIs que miran el
// intervalo anterior o siguiente siguen viendo una rejilla continua, y un tramo
// que cruzaría el día quitado se corta igual que en cualquier otro hueco, en
// lugar de unir dos días que no son seguidos.
import type { Dataset, DatasetSeries } from './dataset.ts';
import type { SeriesGap } from './gaps.ts';
import { intervalLookup } from './interval-lookup.ts';
import type { Interval, Sample } from './resample.ts';

/** Las fechas locales de la rejilla, en orden y sin repetir. */
export function datasetDays(dataset: Dataset): string[] {
  return [...new Set(dataset.calendar.map((slot) => slot.date))];
}

/** El mismo dataset con solo los datos de `keep` (fechas locales); el resto de días son huecos `excluded`. */
export function selectDays(dataset: Dataset, keep: ReadonlySet<string>): Dataset {
  const select = daySelector(dataset, keep);
  return select ? { ...dataset, series: dataset.series.map(select) } : dataset;
}

/**
 * Lo que hace `selectDays` con cada serie, para aplicarlo solo a las que hacen
 * falta y una sola vez aunque las lean varias reglas (#238). `undefined` si
 * `keep` tiene todos los días: no hay nada que quitar.
 */
export function daySelector(
  dataset: Dataset,
  keep: ReadonlySet<string>,
): ((series: DatasetSeries) => DatasetSeries) | undefined {
  const excluded = excludedIntervals(dataset, keep);
  if (excluded.length === 0) return undefined;
  const excludedLookup = intervalLookup(excluded);
  const isExcluded = (ts: number) => excludedLookup.contains(ts);
  const excludedGaps: SeriesGap[] = excluded.map((interval) => ({
    ...interval,
    seconds: (interval.to - interval.from) / 1000,
    kind: 'excluded',
  }));

  return (series) => ({
    ...series,
    samples: samplesOutside(series.samples, excluded),
    gaps: [...series.gaps, ...excludedGaps].sort((first, second) => first.from - second.from),
    buckets: series.buckets.map((bucket) =>
      isExcluded(bucket.start) ? { ...bucket, value: null, samples: 0, suspect: false, gap: 'excluded' } : bucket,
    ),
  });
}

/**
 * Las muestras que no caen en `excluded` (en orden y sin solaparse). Las muestras
 * del dataset van ordenadas, así que cada tramo quita un bloque seguido: sus
 * bordes se buscan por bisección y el resto se copia a trozos, en lugar de
 * mirar las muestras una a una en cada submuestra (#229).
 */
function samplesOutside(samples: readonly Sample[], excluded: readonly Interval[]): Sample[] {
  const kept: (readonly Sample[])[] = [];
  let start = 0;
  for (const interval of excluded) {
    const first = firstAtOrAfter(samples, interval.from, start);
    kept.push(samples.slice(start, first));
    start = firstAtOrAfter(samples, interval.to, first);
  }
  kept.push(samples.slice(start));
  return kept.flat();
}

/** El índice de la primera muestra con `ts >= limit` a partir de `low`, o `samples.length`. */
function firstAtOrAfter(samples: readonly Sample[], limit: number, low: number): number {
  let high = samples.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if ((samples[middle]?.ts ?? Infinity) >= limit) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Los tramos de la rejilla cuyos días no están en `keep`, con los días seguidos unidos. */
function excludedIntervals(dataset: Dataset, keep: ReadonlySet<string>): Interval[] {
  const stepMs = dataset.stepMinutes * 60_000;
  const intervals: Interval[] = [];
  for (const slot of dataset.calendar) {
    if (keep.has(slot.date)) continue;
    const last = intervals.at(-1);
    if (last?.to === slot.start) last.to = slot.start + stepMs;
    else intervals.push({ from: slot.start, to: slot.start + stepMs });
  }
  return intervals;
}
