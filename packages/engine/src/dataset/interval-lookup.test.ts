import { createRandom } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { intervalLookup } from './interval-lookup.ts';
import { overlap, type Interval } from './resample.ts';

// Lo que hacían los KPIs antes de #229: recorrer la lista entera.
const containsByScan = (intervals: readonly Interval[], ts: number) =>
  intervals.some((interval) => interval.from <= ts && ts < interval.to);
const overlapsByScan = (intervals: readonly Interval[], probe: Interval) =>
  intervals.some((interval) => overlap(interval, probe) > 0);

describe('intervalLookup', () => {
  it('trata cada tramo como desde incluido y hasta excluido', () => {
    const lookup = intervalLookup([{ from: 10, to: 20 }]);
    expect([9, 10, 19, 20].map((ts) => lookup.contains(ts))).toEqual([false, true, true, false]);
    expect(lookup.overlaps({ from: 0, to: 10 })).toBe(false);
    expect(lookup.overlaps({ from: 0, to: 11 })).toBe(true);
    expect(lookup.overlaps({ from: 20, to: 30 })).toBe(false);
    expect(lookup.overlaps({ from: 12, to: 12 })).toBe(false);
  });

  it('une tramos solapados, seguidos o desordenados, e ignora los vacíos', () => {
    const lookup = intervalLookup([
      { from: 30, to: 40 },
      { from: 10, to: 20 },
      { from: 20, to: 25 },
      { from: 12, to: 15 },
      { from: 50, to: 50 },
    ]);
    expect(lookup.contains(20)).toBe(true);
    expect(lookup.contains(27)).toBe(false);
    expect(lookup.contains(50)).toBe(false);
    expect(lookup.overlaps({ from: 49, to: 51 })).toBe(false);
  });

  it('sin tramos no contiene ni solapa nada', () => {
    const lookup = intervalLookup([]);
    expect(lookup.contains(0)).toBe(false);
    expect(lookup.overlaps({ from: 0, to: 100 })).toBe(false);
  });

  it('responde lo mismo que recorrer la lista entera', () => {
    const random = createRandom(7);
    const draw = (max: number) => Math.floor(random.next() * max);
    for (let round = 0; round < 200; round++) {
      const intervals = Array.from({ length: draw(8) }, () => {
        const from = draw(100);
        return { from, to: from + draw(15) };
      });
      const lookup = intervalLookup(intervals);
      for (let ts = -5; ts < 120; ts++) {
        expect(lookup.contains(ts)).toBe(containsByScan(intervals, ts));
        const probe = { from: ts, to: ts + draw(10) };
        expect(lookup.overlaps(probe)).toBe(overlapsByScan(intervals, probe));
      }
    }
  });
});
