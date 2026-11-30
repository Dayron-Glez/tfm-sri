import { describe, expect, it } from 'vitest';
import { mean, median, pearson, standardDeviation } from './stats.ts';

describe('estadísticos de los KPIs', () => {
  it('sin datos dan null, no cero', () => {
    expect([median([]), mean([]), standardDeviation([]), pearson([])]).toEqual([null, null, null, null]);
  });

  it('mediana con número par e impar de valores', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('media y desviación típica', () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(standardDeviation([2, 4, 4, 4, 5, 5, 7, 9])).toBe(2);
  });

  it('Pearson: 1 si van a la par, −1 si al revés y null si una no varía', () => {
    expect(
      pearson([
        [1, 10],
        [2, 20],
        [3, 30],
      ]),
    ).toBeCloseTo(1);
    expect(
      pearson([
        [1, 3],
        [2, 2],
        [3, 1],
      ]),
    ).toBeCloseTo(-1);
    expect(
      pearson([
        [1, 5],
        [2, 5],
        [3, 5],
      ]),
    ).toBeNull();
    expect(
      pearson([
        [1, 1],
        [2, 2],
      ]),
    ).toBeNull();
  });
});
