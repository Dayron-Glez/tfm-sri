// Submuestras de días para la confianza (D-14, D-85). Un día que no entra no se
// quita de la rejilla: pasa a ser un hueco `excluded`. Así los KPIs que miran el
// intervalo anterior o siguiente siguen viendo una rejilla continua, y un tramo
// que cruzaría el día quitado se corta igual que en cualquier otro hueco, en
// lugar de unir dos días que no son seguidos.
import type { Dataset, DatasetSeries } from './dataset.ts';
import type { SeriesGap } from './gaps.ts';
import { intervalLookup } from './interval-lookup.ts';
import type { Interval } from './resample.ts';

/** Las fechas locales de la rejilla, en orden y sin repetir. */
export function datasetDays(dataset: Dataset): string[] {
  return [...new Set(dataset.calendar.map((slot) => slot.date))];
}

/** El mismo dataset con solo los datos de `keep` (fechas locales); el resto de días son huecos `excluded`. */
export function selectDays(dataset: Dataset, keep: ReadonlySet<string>): Dataset {
  const excluded = excludedIntervals(dataset, keep);
  if (excluded.length === 0) return dataset;
  const excludedLookup = intervalLookup(excluded);
  const isExcluded = (ts: number) => excludedLookup.contains(ts);
  const excludedGaps: SeriesGap[] = excluded.map((interval) => ({
    ...interval,
    seconds: (interval.to - interval.from) / 1000,
    kind: 'excluded',
  }));

  return {
    ...dataset,
    series: dataset.series.map((series): DatasetSeries => ({
      ...series,
      samples: series.samples.filter((sample) => !isExcluded(sample.ts)),
      gaps: [...series.gaps, ...excludedGaps].sort((first, second) => first.from - second.from),
      buckets: series.buckets.map((bucket) =>
        isExcluded(bucket.start) ? { ...bucket, value: null, samples: 0, suspect: false, gap: 'excluded' } : bucket,
      ),
    })),
  };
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
