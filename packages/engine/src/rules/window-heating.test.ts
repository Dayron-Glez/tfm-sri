import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { UNKNOWN_LEVEL } from './rule.ts';
import { windowHeatingRule } from './window-heating.ts';

const DAY = 24 * 60;
const SEVEN = 7 * 60;
const between = (from: number, to: number) => (minutes: number) => minutes % DAY >= from && minutes % DAY < to;

const heater = (isOn: (minutes: number) => boolean, days: number): SeriesSpec => ({
  installation: 'heater',
  installationType: 'heating_emitter',
  zone: 'bathroom',
  metric: 'power',
  maxIntervalSeconds: 120,
  samples: every(1, 0, days * DAY, (minutes) => (isOn(minutes) ? 1500 : 3)),
});
// La ventana se abre a las 7:20 diez minutos cada día.
const windowContact = (days: number): SeriesSpec => ({
  installation: 'bathroom_environment',
  zone: 'bathroom',
  metric: 'contact',
  maxIntervalSeconds: 120,
  samples: every(1, 0, days * DAY, (minutes) => (between(SEVEN + 20, SEVEN + 30)(minutes) ? 0 : 1)),
});

/** `stopsOn`: los días (desde 0) en que el equipo para al minuto de abrir; el resto sigue hasta las 8:00. */
function evaluate(days: number, stopsOn: (day: number) => boolean) {
  const isOn = (minutes: number) =>
    between(SEVEN, stopsOn(Math.floor(minutes / DAY)) ? SEVEN + 21 : SEVEN + 60)(minutes);
  const data = dataset([heater(isOn, days), windowContact(days)], days);
  const windows = data.series.filter((series) => series.point.metric === 'contact');
  const equipment = data.series.filter((series) => series.point.installation === 'heater');
  return windowHeatingRule.evaluate(data, [windows, equipment], thresholds);
}

describe('regla de DE-2', () => {
  it('el equipo para al abrir: combinado (1)', () => {
    const result = evaluate(6, () => true);
    expect(result.level).toBe(1);
    expect(result.evidence.map((item) => item.value)).toEqual([6, 1]);
    expect(result.evidence[1]?.explanation).toContain('100 %');
  });

  it('el equipo sigue en marcha casi siempre: sin combinar (0)', () => {
    const result = evaluate(6, (day) => day === 0);
    expect(result.level).toBe(0);
    expect(result.evidence[1]?.value).toBeCloseTo(1 / 6);
  });

  it('con menos aperturas que el mínimo, desconocido', () => {
    const result = evaluate(3, () => true);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.explanation).toContain(`Hacen falta ${thresholds.rules['DE-2'].minEvents}`);
    expect(result.evidence[0]?.required).toBe(thresholds.rules['DE-2'].minEvents);
  });
});
