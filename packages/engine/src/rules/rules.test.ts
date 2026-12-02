import { loadCatalog } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { RULES, ruleFor } from './rules.ts';

const catalog = loadCatalog();

describe('registro de las reglas', () => {
  it.each(RULES.map((rule) => [rule.serviceId, rule] as const))(
    '%s: pide sus capacidades y sus niveles están en el catálogo, hasta el máximo detectable (D-72)',
    (serviceId, rule) => {
      expect(rule.requires).toBe(RULE_CAPABILITIES[serviceId]);
      const service = catalog.services.find((item) => item.id === serviceId);
      const levels = service?.levels.map((level) => level.level) ?? [];
      const maxDetectable = service?.tfm.max_detectable_level ?? -1;
      for (const level of rule.levels) {
        expect(levels).toContain(level);
        expect(level).toBeLessThanOrEqual(maxDetectable);
      }
    },
  );

  it('una regla por servicio', () => {
    expect(new Set(RULES.map((rule) => rule.serviceId)).size).toBe(RULES.length);
    expect(ruleFor('MC-3')?.levels).toEqual([0, 1]);
    expect(ruleFor('C-1a')).toBeUndefined();
  });
});
