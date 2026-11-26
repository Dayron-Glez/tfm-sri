import { loadCatalog, loadInstallationCatalog } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { RULE_CAPABILITIES, asList, ruleCapabilities } from './capabilities.ts';

describe('capacidades de las reglas', () => {
  const catalog = loadCatalog();
  const metricsByType = new Map(loadInstallationCatalog().types.map((entry) => [entry.type, entry.metrics]));

  it('hay 8 reglas y cada una es de un servicio inferible del catálogo', () => {
    const ids = Object.keys(RULE_CAPABILITIES);
    expect(ids).toEqual(['H-1a', 'MC-3', 'V-1a', 'L-1a', 'L-2', 'DE-2', 'E-3', 'E-4']);
    for (const id of ids) expect(catalog.services.find((service) => service.id === id)?.tfm.class).toBe('I');
  });

  // Así una capacidad nunca pide algo que ningún tipo de instalación puede dar.
  it('cada métrica la da al menos uno de los tipos de su capacidad (config/instalaciones.json)', () => {
    for (const [id, capabilities] of Object.entries(RULE_CAPABILITIES)) {
      for (const capability of capabilities) {
        for (const metric of asList(capability.metric)) {
          const types = asList(capability.installationType);
          expect(
            types.some((type) => metricsByType.get(type)?.includes(metric)),
            `${id}: ${metric}`,
          ).toBe(true);
        }
      }
    }
  });

  it('H-1a compara al menos 2 zonas servidas por el mismo equipo (D-02)', () => {
    expect(ruleCapabilities('H-1a')).toEqual([expect.objectContaining({ scope: 'served_zones', minZones: 2 })]);
  });

  it('un servicio sin regla no tiene capacidades', () => {
    expect(ruleCapabilities('H-1c')).toBeUndefined();
    expect(ruleCapabilities('toString')).toBeUndefined();
  });
});
