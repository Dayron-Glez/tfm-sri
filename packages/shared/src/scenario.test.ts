import { describe, expect, it } from 'vitest';
import { ScenarioSchema, loadScenario } from './scenario.ts';

describe('config/escenarios', () => {
  it('basic_house valida', () => {
    expect(loadScenario('basic_house').levels['L-1a']).toBe(0);
  });

  it('journal sigue el diario; los demás no (D-92)', () => {
    expect(loadScenario('journal').diary).toBe(true);
    expect(loadScenario('smart_house').diary).toBe(false);
  });

  it('sin condiciones ni cambios, los hábitos de siempre (D-94)', () => {
    const scenario = loadScenario('basic_house');
    expect(scenario.conditions).toEqual({ occupancyJitterMinutes: 20, skippedRangeChance: 0.1 });
    expect(scenario.changes).toEqual([]);
  });

  it('rechaza cambios desordenados y un cielo que no suma 1', () => {
    const base = { id: 'x', description: 'x', levels: {} };
    expect(ScenarioSchema.safeParse({ ...base, changes: [{ fromDay: 5 }, { fromDay: 3 }] }).success).toBe(false);
    expect(
      ScenarioSchema.safeParse({
        ...base,
        changes: [{ fromDay: 2, sky: { clear: 0.5, partlyCloudy: 0.5, overcast: 0.5 } }],
      }).success,
    ).toBe(false);
    expect(
      ScenarioSchema.parse({
        ...base,
        changes: [{ fromDay: 2, levels: { 'MC-3': 0 }, sky: { clear: 0, partlyCloudy: 0, overcast: 1 } }],
      }).changes[0],
    ).toEqual({ fromDay: 2, levels: { 'MC-3': 0 }, sky: { clear: 0, partlyCloudy: 0, overcast: 1 } });
  });

  it('los escenarios difíciles validan (D-20, D-94)', () => {
    expect(loadScenario('irregular_occupancy').conditions.occupancyJitterMinutes).toBe(60);
    expect(loadScenario('overcast_days').changes.map((change) => change.fromDay)).toEqual([4, 9]);
    expect(loadScenario('program_off_midweek').changes[0]?.levels).toEqual({ 'MC-3': 0 });
  });

  it('acepta una ruta además de un id', () => {
    expect(loadScenario('config/escenarios/basic_house.yaml').id).toBe('basic_house');
  });
});
