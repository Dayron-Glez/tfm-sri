import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { occupancyLightingRule } from './occupancy-lighting.ts';
import { UNKNOWN_LEVEL } from './rule.ts';

const DAY = 24 * 60;
const EIGHT = 8 * 60;

/** Cada día, la zona se queda vacía de 8:00 a 10:00 con la luz encendida desde las 7:00. */
function evaluate(days: number, offAfterMinutes: (day: number) => number) {
  const presence: SeriesSpec = {
    installation: 'bedroom_environment',
    zone: 'bedroom',
    metric: 'occupancy',
    maxIntervalSeconds: 120,
    samples: every(1, 0, days * DAY, (minutes) => (minutes % DAY >= EIGHT && minutes % DAY < EIGHT + 120 ? 0 : 1)),
  };
  const light: SeriesSpec = {
    installation: 'bedroom_light',
    installationType: 'lighting_circuit',
    zone: 'bedroom',
    metric: 'power',
    maxIntervalSeconds: 120,
    samples: every(1, 0, days * DAY, (minutes) => {
      const minuteOfDay = minutes % DAY;
      const off = EIGHT + offAfterMinutes(Math.floor(minutes / DAY));
      return minuteOfDay >= 7 * 60 && minuteOfDay < off ? 5 : 0;
    }),
  };
  const data = dataset([presence, light], days);
  const occupancy = data.series.filter((series) => series.point.metric === 'occupancy');
  const lights = data.series.filter((series) => series.point.installation === 'bedroom_light');
  return occupancyLightingRule.evaluate(data, [occupancy, lights], thresholds);
}

describe('regla de L-1a', () => {
  it('la luz se apaga sola a los pocos minutos: automático (2)', () => {
    const result = evaluate(6, () => 3);
    expect(result.level).toBe(2);
    expect(result.evidence.map((item) => item.value)).toEqual([6, 0, 3]);
  });

  it('se olvida encendida en parte de las ausencias: manual (0)', () => {
    const result = evaluate(6, (day) => (day % 3 === 0 ? 90 : 2));
    expect(result.level).toBe(0);
    expect(result.evidence[1]?.value).toBeCloseTo(2 / 6);
    expect(result.evidence[1]?.explanation).toContain('se apaga a mano');
  });

  it('con menos ausencias que el mínimo, desconocido', () => {
    const result = evaluate(3, () => 3);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.explanation).toContain(`Hacen falta ${thresholds.rules['L-1a'].minEvents}`);
    expect(result.evidence[0]?.required).toBe(thresholds.rules['L-1a'].minEvents);
  });

  it('sin serie de ocupación, desconocido', () => {
    const data = dataset([], 1);
    expect(occupancyLightingRule.evaluate(data, [[], []], thresholds).level).toBe(UNKNOWN_LEVEL);
  });
});
