import { describe, expect, it } from 'vitest';
import { AutomationSettingsSchema, loadAutomationSettings } from './automations.ts';

describe('config/automatizaciones.yaml', () => {
  it('valida', () => {
    const settings = loadAutomationSettings();
    expect(settings.rules.length).toBeGreaterThan(0);
  });

  it('rechaza ids de regla repetidos', () => {
    const [rule] = loadAutomationSettings().rules;
    expect(AutomationSettingsSchema.safeParse({ rules: [rule, rule] }).success).toBe(false);
  });
});
