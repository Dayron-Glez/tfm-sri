import { describe, expect, it } from 'vitest';
import { loadScenario } from './scenario.ts';
import { SensitivitySchema, loadSensitivity } from './sensitivity.ts';

describe('config/sensibilidad.yaml (D-94)', () => {
  it('valida y sus escenarios existen', () => {
    const settings = loadSensitivity();
    for (const id of [...settings.reference, ...settings.difficult]) expect(() => loadScenario(id)).not.toThrow();
  });

  it('rechaza curvas con más días de los simulados', () => {
    const settings = loadSensitivity();
    expect(
      SensitivitySchema.safeParse({ ...settings, curves: { ...settings.curves, days: [settings.days + 1] } }).success,
    ).toBe(false);
  });
});
