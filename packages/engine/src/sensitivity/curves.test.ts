import { ScenarioSchema } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { UNKNOWN_LEVEL, type RuleLevel } from '../rules/rule.ts';
import { curvePoints, daysNeeded, scenarioLevel, type CurveAxis, type Trial } from './curves.ts';

function trial(axis: CurveAxis, x: number, inferred: RuleLevel, expected = 1, seed = 1): Trial {
  return { axis, x, scenarioId: 'smart', seed, serviceId: 'MC-3', unitId: 'heater', expected, inferred };
}

describe('scenarioLevel', () => {
  const scenario = ScenarioSchema.parse({
    id: 'x',
    description: 'x',
    levels: { 'MC-3': 1, 'E-4': 1 },
    changes: [
      { fromDay: 10, levels: { 'MC-3': 0 } },
      { fromDay: 12, sky: { clear: 1, partlyCloudy: 0, overcast: 0 } },
    ],
  });

  it('da el nivel del escenario hasta el cambio y el del cambio desde ese día', () => {
    expect(scenarioLevel(scenario, 'MC-3', 9)).toBe(1);
    expect(scenarioLevel(scenario, 'MC-3', 10)).toBe(0);
    expect(scenarioLevel(scenario, 'MC-3', 14)).toBe(0);
    expect(scenarioLevel(scenario, 'E-4', 14)).toBe(1);
    expect(scenarioLevel(scenario, 'L-1a', 14)).toBe(0);
  });
});

describe('curvePoints', () => {
  it('da el acierto y la parte de «desconocido» por punto, con las semillas juntas', () => {
    const points = curvePoints([
      trial('days', 7, 1, 1, 1),
      trial('days', 7, UNKNOWN_LEVEL, 1, 2),
      trial('days', 14, 1, 1, 1),
      trial('days', 14, 1, 1, 2),
      trial('noise', 0.5, 0, 1, 1),
    ]);
    expect(points).toEqual([
      expect.objectContaining({ axis: 'days', x: 7, trials: 2, hits: 1, accuracy: 0.5, unknownShare: 0.5 }),
      expect.objectContaining({ axis: 'days', x: 14, trials: 2, hits: 2, accuracy: 1, unknownShare: 0 }),
      expect.objectContaining({ axis: 'noise', x: 0.5, trials: 1, hits: 0, accuracy: 0 }),
    ]);
  });
});

describe('daysNeeded', () => {
  it('da los menos días desde los que se acierta siempre lo pedido', () => {
    const points = curvePoints([
      trial('days', 3, UNKNOWN_LEVEL),
      trial('days', 5, 1),
      trial('days', 7, 0),
      trial('days', 10, 1),
      trial('days', 14, 1),
    ]);
    expect(daysNeeded(points, 0.9)).toEqual([{ serviceId: 'MC-3', unitId: 'heater', days: 10 }]);
  });

  it('si con todos los días no se llega, null', () => {
    const points = curvePoints([trial('days', 7, 1), trial('days', 14, UNKNOWN_LEVEL)]);
    expect(daysNeeded(points, 0.9)[0]!.days).toBeNull();
  });
});
