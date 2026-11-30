import { describe, expect, it } from 'vitest';
import { mean, median, pearson, quantile, slope, standardDeviation } from './stats.ts';

describe('estadísticos de los KPIs', () => {
  it('sin datos dan null, no cero', () => {
    expect([median([]), mean([]), standardDeviation([]), pearson([]), quantile([], 0.5), slope([])]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('cuantiles: los extremos, la mediana y la interpolación', () => {
    const hundred = Array.from({ length: 100 }, (_, index) => 100 - index);
    expect(quantile(hundred, 0)).toBe(1);
    expect(quantile(hundred, 1)).toBe(100);
    expect(quantile(hundred, 0.5)).toBe(median(hundred));
    expect(quantile(hundred, 0.95)).toBeCloseTo(95.05);
    expect(quantile([7], 0.95)).toBe(7);
  });

  it('pendiente de mínimos cuadrados; null si x no varía o hay menos de 3 pares', () => {
    expect(
      slope([
        [0, 1],
        [1, 3],
        [2, 5],
        [3, 7],
      ]),
    ).toBeCloseTo(2);
    expect(
      slope([
        [0, 4],
        [1, 4],
        [2, 4],
      ]),
    ).toBe(0);
    expect(
      slope([
        [1, 1],
        [1, 2],
        [1, 3],
      ]),
    ).toBeNull();
    expect(
      slope([
        [0, 1],
        [1, 2],
      ]),
    ).toBeNull();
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
