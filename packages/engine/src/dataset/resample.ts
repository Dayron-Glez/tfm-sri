// Remuestreo a una rejilla fija (D-75). Los sensores envían al cambiar o con un
// latido, así que entre dos muestras vale la anterior; dentro de un hueco no se
// sabe nada y el intervalo queda sin valor: nunca se inventa.
import type { MetricKind, Quality, Timestamp } from '@sri/shared';

export interface Sample {
  ts: Timestamp;
  value: number;
  quality: Quality;
}

export interface Interval {
  from: Timestamp;
  to: Timestamp;
}

/** Intervalos `[from + i·stepMs, from + (i+1)·stepMs)` hasta `to`. */
export interface Grid {
  from: Timestamp;
  to: Timestamp;
  stepMs: number;
}

export interface Bucket {
  start: Timestamp;
  /** `null` si no se conoce: hueco, antes de la primera muestra o contador que vuelve a empezar. */
  value: number | null;
  /** Muestras que caen dentro del intervalo. */
  samples: number;
  /** Alguna muestra usada es `suspect` (D-13). */
  suspect: boolean;
}

interface Segment extends Interval {
  value: number;
  suspect: boolean;
}

export function gridStarts(grid: Grid): Timestamp[] {
  const starts: Timestamp[] = [];
  for (let start = grid.from; start < grid.to; start += grid.stepMs) starts.push(start);
  return starts;
}

export const overlap = (first: Interval, second: Interval): number =>
  Math.max(0, Math.min(first.to, second.to) - Math.max(first.from, second.from));

/** Las muestras, ordenadas, como tramos en que vale cada una, sin lo que cae en `missing`. */
function knownSegments(samples: readonly Sample[], missing: readonly Interval[], until: Timestamp): Segment[] {
  const sortedMissing = [...missing].sort((first, second) => first.from - second.from);
  const segments: Segment[] = [];
  samples.forEach((sample, index) => {
    const end = samples[index + 1]?.ts ?? until;
    let from = sample.ts;
    for (const gap of sortedMissing) {
      if (gap.to <= from || gap.from >= end) continue;
      if (gap.from > from)
        segments.push({ from, to: gap.from, value: sample.value, suspect: sample.quality === 'suspect' });
      from = Math.max(from, gap.to);
    }
    if (end > from) segments.push({ from, to: end, value: sample.value, suspect: sample.quality === 'suspect' });
  });
  return segments;
}

/**
 * Remuestrea una serie en la rejilla según su tipo (`METRIC_KIND`):
 * - `continuous`: media ponderada en el tiempo de lo que se conoce del intervalo;
 * - `step`: el último valor conocido del intervalo;
 * - `counter`: el contador al final menos al principio (`null` si alguno de los dos
 *   extremos cae en un hueco o si el contador vuelve a empezar).
 * Las muestras pueden empezar antes de la rejilla, para conocer el valor inicial.
 */
export function resample(
  samples: readonly Sample[],
  kind: MetricKind,
  grid: Grid,
  missing: readonly Interval[] = [],
): Bucket[] {
  const sorted = [...samples].sort((first, second) => first.ts - second.ts);
  const segments = knownSegments(sorted, missing, grid.to);
  const valueAt = (instant: Timestamp, includeEnd: boolean) =>
    segments.find(
      (segment) => segment.from <= instant && (instant < segment.to || (includeEnd && instant === segment.to)),
    );

  let firstSegment = 0;
  let firstSample = 0;
  return gridStarts(grid).map((start) => {
    const end = Math.min(start + grid.stepMs, grid.to);
    const bucket: Interval = { from: start, to: end };
    while (segments[firstSegment] && (segments[firstSegment]?.to ?? 0) <= start) firstSegment++;
    while (sorted[firstSample] && (sorted[firstSample]?.ts ?? 0) < start) firstSample++;

    const inBucket: Segment[] = [];
    for (let index = firstSegment; index < segments.length; index++) {
      const segment = segments[index];
      if (!segment || segment.from >= end) break;
      if (overlap(segment, bucket) > 0) inBucket.push(segment);
    }
    let sampleCount = 0;
    let suspectSample = false;
    for (let index = firstSample; index < sorted.length; index++) {
      const sample = sorted[index];
      if (!sample || sample.ts >= end) break;
      sampleCount++;
      suspectSample ||= sample.quality === 'suspect';
    }
    const suspect = suspectSample || inBucket.some((segment) => segment.suspect);

    let value: number | null = null;
    if (kind === 'continuous') {
      const known = inBucket.reduce((total, segment) => total + overlap(segment, bucket), 0);
      const weighted = inBucket.reduce((total, segment) => total + segment.value * overlap(segment, bucket), 0);
      value = known > 0 ? weighted / known : null;
    } else if (kind === 'step') {
      value = inBucket.at(-1)?.value ?? null;
    } else {
      const atStart = valueAt(start, false);
      const atEnd = valueAt(end, end === grid.to);
      const delta = atStart && atEnd ? atEnd.value - atStart.value : null;
      value = delta !== null && delta >= 0 ? delta : null;
    }
    return { start, value, samples: sampleCount, suspect };
  });
}
