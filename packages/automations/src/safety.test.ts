import { loadAutomationSettings, loadProfile, type AutomationRule } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { autoOnViolations } from './safety.ts';

const profile = loadProfile('seville-house');

const turnsOn = (device: string): AutomationRule => ({
  id: 'enciende',
  description: 'prueba',
  enabled: true,
  when: { device: 'bedroom_f3_presence', conditions: [{ field: 'occupancy', equals: true }], forSeconds: 0 },
  then: { device, state: 'ON' },
  restoreWhenCleared: false,
});

describe('solo se encienden luces', () => {
  it('admite encender una luz del perfil', () => {
    expect(autoOnViolations([turnsOn('bedroom_f3_lamp')], profile)).toEqual([]);
  });

  it('rechaza encender algo que no es una luz o que no está en el perfil', () => {
    expect(autoOnViolations([turnsOn('washing_machine')], profile)).toHaveLength(1);
    expect(autoOnViolations([turnsOn('bathroom_f2_heater')], profile)).toHaveLength(1);
  });

  it('las reglas de config/automatizaciones.yaml cumplen la salvaguarda', () => {
    expect(autoOnViolations(loadAutomationSettings().rules, profile)).toEqual([]);
  });
});
