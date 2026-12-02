import { describe, expect, it } from 'vitest';
import { formatCount, formatNumber, formatPercent } from './rule.ts';

describe('formato de las explicaciones', () => {
  it('números con coma decimal y sin ceros de más', () => {
    expect([formatNumber(2.16), formatNumber(2), formatNumber(-0.987, 2), formatNumber(1252.4, 0)]).toEqual([
      '2,2',
      '2',
      '-0,99',
      '1252',
    ]);
  });

  it('porcentajes redondeados', () => {
    expect([formatPercent(0.333), formatPercent(1)]).toEqual(['33 %', '100 %']);
  });

  it('singular con uno y plural con el resto, también con cero', () => {
    expect([0, 1, 2].map((count) => formatCount(count, 'vez', 'veces'))).toEqual(['0 veces', '1 vez', '2 veces']);
  });
});
