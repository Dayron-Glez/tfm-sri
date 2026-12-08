import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { UNKNOWN_LEVEL } from './rule.ts';
import { ventilationRule } from './ventilation.ts';

const DAY = 24 * 60;
const OUTDOOR_PPM = 420;
const PPM_PER_PERSON_HOUR = 450;

/** De 20:00 a 23:30 cada día: una ocupación larga. */
const occupied = (minutes: number) => minutes % DAY >= 1200 && minutes % DAY < 1410;

/** CO₂ minuto a minuto. Sin control renueva el aire 0,5 veces por hora; por demanda, 3 veces en cuanto pasa de 800 ppm. */
function co2Values(days: number, demandControlled: boolean): number[] {
  const values: number[] = [];
  let co2 = OUTDOOR_PPM;
  for (let minutes = 0; minutes < days * DAY; minutes++) {
    values.push(co2);
    const airChanges = demandControlled && co2 > 800 ? 3 : 0.5;
    co2 += ((occupied(minutes) ? PPM_PER_PERSON_HOUR : 0) - airChanges * (co2 - OUTDOOR_PPM)) / 60;
  }
  return values;
}

function evaluate(days: number, demandControlled: boolean) {
  const values = co2Values(days, demandControlled);
  const specs: SeriesSpec[] = [
    {
      installation: 'living_room_environment',
      zone: 'living_room',
      metric: 'co2',
      samples: every(5, 0, days * DAY, (minutes) => values[minutes] ?? OUTDOOR_PPM),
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
  return ventilationRule.evaluate(data, [byMetric('co2'), byMetric('occupancy')], thresholds);
}

describe('regla de V-1a', () => {
  it('el CO₂ se queda acotado y deja de subir: por demanda (3)', () => {
    const result = evaluate(6, true);
    expect(result.level).toBe(3);
    expect(result.evidence.map((item) => item.kpi)).toEqual([
      'ocupaciones largas',
      'percentil 95 del CO₂ con ocupación (ppm)',
      'pendiente del CO₂ en ocupaciones largas (ppm/h)',
    ]);
  });

  it('el CO₂ sigue subiendo con la zona ocupada: sin control (0)', () => {
    const result = evaluate(6, false);
    expect(result.level).toBe(0);
    expect(result.evidence[2]?.explanation).toContain('sigue subiendo');
  });

  it('con menos ocupaciones largas que el mínimo, desconocido', () => {
    const result = evaluate(3, true);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.explanation).toContain(`Hacen falta ${thresholds.rules['V-1a'].minPeriods}`);
    expect(result.evidence[0]?.required).toBe(thresholds.rules['V-1a'].minPeriods);
  });

  it('sin CO₂ ni ocupación, desconocido', () => {
    const data = dataset([], 1);
    expect(ventilationRule.evaluate(data, [[], []], thresholds).level).toBe(UNKNOWN_LEVEL);
  });
});
