// Preguntas a una lista de tramos (huecos, días excluidos) por bisección. Los
// KPIs las hacen por cada muestra y la confianza repite los KPIs en cada
// submuestra (D-85): recorrer la lista entera cada vez hacía que el cálculo
// creciera con el cuadrado de los días de la ventana (#229).
import type { Interval } from './resample.ts';

export interface IntervalLookup {
  /** Si algún tramo contiene `ts` (desde incluido, hasta excluido). */
  contains(ts: number): boolean;
  /** Si algún tramo se solapa con `interval` más de 0 ms, como `overlap(...) > 0`. */
  overlaps(interval: Interval): boolean;
}

export function intervalLookup(intervals: readonly Interval[]): IntervalLookup {
  const merged = mergeIntervals(intervals);
  /** El primer tramo que acaba después de `ts`; los anteriores ya no pueden tocarlo. */
  const firstEndingAfter = (ts: number): Interval | undefined => {
    let low = 0;
    let high = merged.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if ((merged[middle]?.to ?? Infinity) > ts) high = middle;
      else low = middle + 1;
    }
    return merged[low];
  };
  return {
    contains(ts) {
      const candidate = firstEndingAfter(ts);
      return candidate !== undefined && candidate.from <= ts;
    },
    overlaps({ from, to }) {
      if (to <= from) return false;
      const candidate = firstEndingAfter(from);
      return candidate !== undefined && candidate.from < to;
    },
  };
}

/**
 * Los tramos unidos en otros que no se tocan, en orden. La unión responde igual
 * que la lista: un tramo vacío no contiene ni solapa nada, y dos que se tocan
 * cubren lo mismo juntos que por separado.
 */
function mergeIntervals(intervals: readonly Interval[]): Interval[] {
  const sorted = intervals
    .filter((interval) => interval.to > interval.from)
    .sort((first, second) => first.from - second.from);
  const merged: Interval[] = [];
  for (const interval of sorted) {
    const last = merged.at(-1);
    if (last && interval.from <= last.to) last.to = Math.max(last.to, interval.to);
    else merged.push({ from: interval.from, to: interval.to });
  }
  return merged;
}
