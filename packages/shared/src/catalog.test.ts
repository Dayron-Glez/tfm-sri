import { describe, expect, it } from 'vitest';
import { CRITERIA, METHOD_B_SERVICE_COUNT, loadCatalog, loadInstallationCatalog } from './catalog.ts';
import { INSTALLATION_TYPES } from './model.ts';

describe('config/catalogo.json', () => {
  const catalog = loadCatalog();
  const find = (id: string) => catalog.services.find((service) => service.id === id);

  it('valida: niveles seguidos y los 7 criterios en cada nivel', () => {
    expect(catalog.services.length).toBeGreaterThan(0);
    for (const service of catalog.services) {
      for (const level of service.levels) expect(Object.keys(level.impacts).sort()).toEqual([...CRITERIA].sort());
    }
  });

  it('cada servicio pertenece a un dominio declarado', () => {
    const domainIds = new Set(catalog.domains.map((domain) => domain.id));
    for (const service of catalog.services) expect(domainIds.has(service.domain)).toBe(true);
  });

  it('TABS (H-1b) es N por constructivo', () => {
    expect(find('H-1b')?.tfm).toMatchObject({ class: 'N', n_reason: 'constructivo' });
  });

  it('H-1a: nivel máximo 4 y nivel máximo detectable 2 (D-16)', () => {
    expect(find('H-1a')).toMatchObject({ max_level: 4, tfm: { class: 'I', max_detectable_level: 2 } });
  });

  it(`tiene los ${METHOD_B_SERVICE_COUNT} servicios del método B`, () => {
    expect(catalog.services).toHaveLength(METHOD_B_SERVICE_COUNT);
  });

  it('los 8 servicios con regla tienen su id del PLAN y son inferibles', () => {
    for (const id of ['H-1a', 'MC-3', 'V-1a', 'L-1a', 'L-2', 'DE-2', 'E-3', 'E-4']) {
      expect(find(id)?.tfm.class).toBe('I');
    }
  });

  // Se activa cuando llegue la hoja de cálculo oficial (D-34).
  const official = catalog.weightings.domain_weights !== null;

  it.skipIf(!official)('los pesos de dominio de cada criterio suman 1', () => {
    for (const weights of Object.values(catalog.weightings.domain_weights ?? {})) {
      const total = Object.values(weights).reduce((sum, weight) => sum + weight, 0);
      expect(total).toBeCloseTo(1, 6);
    }
  });
});

describe('config/instalaciones.json', () => {
  it('valida y cubre cada tipo de instalación una vez', () => {
    expect(loadInstallationCatalog().types).toHaveLength(INSTALLATION_TYPES.length);
  });
});
