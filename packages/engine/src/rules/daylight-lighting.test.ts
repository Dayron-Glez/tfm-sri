import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { daylightLightingRule } from './daylight-lighting.ts';
import { UNKNOWN_LEVEL } from './rule.ts';

const DAY = 24 * 60;
const LUX_PER_WATT_M2 = 0.8;

/** Radiación de 7:00 a 19:00, con 600 W/m² a mediodía. */
const radiation = (minutes: number) => Math.max(0, 600 * Math.sin((Math.PI * ((minutes % DAY) - 420)) / 720));
const daylight = (minutes: number) => LUX_PER_WATT_M2 * radiation(minutes);
/** De 6:00 a 12:00 y de 18:00 a 23:00. */
const occupied = (minutes: number) => {
  const minuteOfDay = minutes % DAY;
  return (minuteOfDay >= 360 && minuteOfDay < 720) || (minuteOfDay >= 1080 && minuteOfDay < 1380);
};
/** Interruptor: se enciende si está oscuro y se apaga al salir. */
const manual = (minutes: number) => (occupied(minutes) && daylight(minutes) < 80 ? 250 : 0);
/** Regulación: la artificial completa hasta 500 lux. */
const regulated = (minutes: number) => (occupied(minutes) ? Math.max(0, 500 - daylight(minutes)) : 0);

function evaluate(
  artificial: (minutes: number) => number,
  days: number,
  outdoor: (minutes: number) => number = radiation,
) {
  const specs: SeriesSpec[] = [
    {
      installation: 'weather',
      installationType: 'weather_service',
      zone: 'exterior',
      metric: 'solar_radiation',
      samples: every(5, 0, days * DAY, outdoor),
    },
    {
      installation: 'living_room_environment',
      zone: 'living_room',
      metric: 'illuminance',
      samples: every(5, 0, days * DAY, (minutes) => LUX_PER_WATT_M2 * outdoor(minutes) + artificial(minutes)),
    },
    {
      installation: 'living_room_environment',
      zone: 'living_room',
      metric: 'occupancy',
      samples: every(5, 0, days * DAY, (minutes) => (occupied(minutes) ? 1 : 0)),
    },
  ];
  const data = dataset(specs, days);
  const byMetric = (metric: string) => data.series.filter((series) => series.point.metric === metric);
  return daylightLightingRule.evaluate(
    data,
    [byMetric('illuminance'), byMetric('solar_radiation'), byMetric('occupancy')],
    thresholds,
  );
}

describe('regla de L-2', () => {
  it('la artificial baja lo que sube la natural: regulación (3)', () => {
    const result = evaluate(regulated, 3);
    expect(result.level).toBe(3);
    expect(result.evidence[1]?.value).toBeLessThan(-0.9);
  });

  it('la artificial no depende de la natural: sin regulación (0)', () => {
    const result = evaluate(manual, 3);
    expect(result.level).toBe(0);
    expect(result.evidence[1]?.explanation).toContain('no se regula');
  });

  it('con menos horas de luz artificial que el mínimo, desconocido', () => {
    const result = evaluate(manual, 1);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.explanation).toContain('Hacen falta 12 h');
    expect(result.evidence[0]?.required).toBe(12);
  });

  it('con horas de sobra pero la luz natural siempre igual, desconocido sin pedir más horas', () => {
    const result = evaluate(manual, 3, () => 300);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.value).toBeGreaterThanOrEqual(12);
    expect(result.evidence[0]?.required).toBeUndefined();
    expect(result.evidence[0]?.explanation).toContain('La luz natural no cambia');
  });

  it('sin luz natural exterior, desconocido', () => {
    const data = dataset([], 1);
    expect(daylightLightingRule.evaluate(data, [[], [], []], thresholds).level).toBe(UNKNOWN_LEVEL);
  });
});
