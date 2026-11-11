import { loadAutomationSettings, loadProfile, type AutomationRule } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { autoOnViolations } from './safety.ts';

const profile = loadProfile('vivienda-sevilla');

const turnsOn = (device: string): AutomationRule => ({
  id: 'enciende',
  description: 'prueba',
  enabled: true,
  when: { device: 'dormitorio_p3_presencia', conditions: [{ field: 'occupancy', equals: true }], forSeconds: 0 },
  then: { device, state: 'ON' },
  restoreWhenCleared: false,
});

describe('solo se encienden luces', () => {
  it('admite encender una luz del perfil', () => {
    expect(autoOnViolations([turnsOn('dormitorio_p3_luz')], profile)).toEqual([]);
  });

  it('rechaza encender algo que no es una luz o que no está en el perfil', () => {
    expect(autoOnViolations([turnsOn('lavadora')], profile)).toHaveLength(1);
    expect(autoOnViolations([turnsOn('baño_p2_calefactor')], profile)).toHaveLength(1);
  });

  it('las reglas de config/automatizaciones.yaml cumplen la salvaguarda', () => {
    expect(autoOnViolations(loadAutomationSettings().rules, profile)).toEqual([]);
  });
});
