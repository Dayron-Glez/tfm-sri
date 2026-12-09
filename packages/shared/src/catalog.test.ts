import { describe, expect, it } from 'vitest';
import {
  ALWAYS_PRESENT,
  CRITERIA,
  CatalogSchema,
  KEY_FUNCTIONALITIES,
  MEASURABILITY_CLASSES,
  METHOD_B_SERVICE_COUNT,
  loadCatalog,
  loadInstallationCatalog,
} from './catalog.ts';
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

  it('TABS (H-1b y C-1b) es N por constructivo', () => {
    for (const id of ['H-1b', 'C-1b']) expect(find(id)?.tfm).toMatchObject({ class: 'N', n_reason: 'constructivo' });
  });

  // Los recuentos son los del anexo F: si cambian, hay que revisar la decisión.
  it('la clasificación de medibilidad está revisada: 22 I, 15 P, 15 D y 2 N (D-72)', () => {
    const counts = Object.fromEntries(
      MEASURABILITY_CLASSES.map((measurability) => [
        measurability,
        catalog.services.filter((service) => service.tfm.class === measurability).length,
      ]),
    );
    expect(counts).toEqual({ I: 22, P: 15, D: 15, N: 2 });
    expect(catalog.services.every((service) => service.tfm.reviewed)).toBe(true);
  });

  it('el esquema exige max_detectable_level en I y P, y null en D y N', () => {
    const parsesWithMaxDetectable = (id: string, maxDetectable: number | null) => {
      const copy = structuredClone(catalog);
      const service = copy.services.find((candidate) => candidate.id === id);
      if (service) service.tfm.max_detectable_level = maxDetectable;
      return CatalogSchema.safeParse(copy).success;
    };
    expect(parsesWithMaxDetectable('H-1a', null)).toBe(false);
    expect(parsesWithMaxDetectable('H-1c', null)).toBe(false);
    expect(parsesWithMaxDetectable('H-1c', 2)).toBe(true);
    expect(parsesWithMaxDetectable('H-3', 1)).toBe(false);
    expect(parsesWithMaxDetectable('H-1b', 0)).toBe(false);
  });

  // Como los de D-72: si cambian, hay que revisar la decisión.
  it('present_with: 12 siempre presentes, 15 sin tipo que los represente y 27 con lista de tipos (D-73)', () => {
    const presentWith = catalog.services.map((service) => service.tfm.present_with);
    expect(presentWith.filter((value) => value === ALWAYS_PRESENT)).toHaveLength(12);
    expect(presentWith.filter((value) => Array.isArray(value) && value.length === 0)).toHaveLength(15);
    expect(presentWith.filter((value) => Array.isArray(value) && value.length > 0)).toHaveLength(27);
  });

  it('E-3 trata de la batería y los «Always to be assessed» de la hoja están siempre presentes (D-46, D-73)', () => {
    expect(find('E-3')?.tfm.present_with).toEqual(['battery']);
    const alwaysAssessed = catalog.services.filter((service) => service.notes.includes('Always to be assessed'));
    expect(alwaysAssessed.map((service) => service.id)).toEqual(['V-1a', 'V-6', 'L-1a', 'L-2', 'E-12', 'MC-30']);
    for (const service of alwaysAssessed) expect(service.tfm.present_with).toBe(ALWAYS_PRESENT);
  });

  it('el esquema exige present_with con tipos válidos sin repetir, y presence_note cuando es []', () => {
    const parsesWith = (id: string, change: (tfm: Record<string, unknown>) => void) => {
      const copy = structuredClone(catalog);
      const service = copy.services.find((candidate) => candidate.id === id);
      if (service) change(service.tfm);
      return CatalogSchema.safeParse(copy).success;
    };
    expect(parsesWith('E-3', (tfm) => delete tfm.present_with)).toBe(false);
    expect(parsesWith('E-3', (tfm) => (tfm.present_with = ['solar_panel']))).toBe(false);
    expect(parsesWith('E-3', (tfm) => (tfm.present_with = ['battery', 'battery']))).toBe(false);
    expect(parsesWith('DE-1', (tfm) => delete tfm.presence_note)).toBe(false);
    expect(parsesWith('E-3', (tfm) => (tfm.present_with = []))).toBe(false);
    expect(parsesWith('E-3', (tfm) => (tfm.present_with = ALWAYS_PRESENT))).toBe(true);
  });

  it('H-1a: nivel máximo 4 y nivel máximo detectable 2 (D-16)', () => {
    expect(find('H-1a')).toMatchObject({ max_level: 4, tfm: { class: 'I', max_detectable_level: 2 } });
  });

  it(`tiene los ${METHOD_B_SERVICE_COUNT} servicios del método B`, () => {
    expect(catalog.services).toHaveLength(METHOD_B_SERVICE_COUNT);
  });

  it('cada servicio tiene un nombre corto de 2 a 5 palabras, sin repetir (D-108)', () => {
    const shortNames = catalog.services.map((service) => service.short_es);
    for (const name of shortNames)
      expect(name.split(' ').length).toSatisfy((words: number) => words >= 2 && words <= 5);
    expect(new Set(shortNames).size).toBe(METHOD_B_SERVICE_COUNT);
    expect(find('MC-3')?.short_es).toBe('Horario de la climatización');
    expect(find('E-4')?.short_es).toBe('Autoconsumo solar');
  });

  it('el esquema exige el nombre corto y lo rechaza repetido', () => {
    const parsesWith = (change: (services: Record<string, unknown>[]) => void) => {
      const copy = structuredClone(catalog);
      change(copy.services);
      return CatalogSchema.safeParse(copy).success;
    };
    expect(parsesWith((services) => delete services[0]?.short_es)).toBe(false);
    expect(parsesWith((services) => (services[1] = { ...services[1], short_es: services[0]?.short_es }))).toBe(false);
  });

  it('los 8 servicios con regla existen con su código oficial y son inferibles', () => {
    for (const id of ['H-1a', 'MC-3', 'V-1a', 'L-1a', 'L-2', 'DE-2', 'E-3', 'E-4']) {
      expect(find(id)?.tfm.class).toBe('I');
    }
  });

  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  it('los pesos de dominio de cada criterio suman 1', () => {
    for (const weights of Object.values(catalog.weightings.domain_weights)) {
      expect(sum(Object.values(weights))).toBeCloseTo(1, 6);
    }
  });

  it('los pesos de criterio repiten la regla del informe: 1/3 por funcionalidad clave, a partes iguales dentro', () => {
    const { criterion_weights: weights } = catalog.weightings;
    expect(sum(Object.values(weights))).toBeCloseTo(1, 6);
    for (const keyFunctionality of KEY_FUNCTIONALITIES) {
      const criteria = catalog.criteria.filter((criterion) => criterion.key_functionality === keyFunctionality);
      for (const criterion of criteria) expect(weights[criterion.id]).toBeCloseTo(1 / 3 / criteria.length, 9);
    }
  });

  it('las clases del SRI cubren de 0 a 100 sin huecos ni solapes', () => {
    const classes = [...catalog.sri_classes].sort((a, b) => a.min - b.min);
    expect(classes[0]?.min).toBe(0);
    expect(classes.at(-1)?.max).toBe(100);
    classes.slice(1).forEach((sriClass, index) => expect(sriClass.min).toBe(classes[index]?.max));
  });

  // La hoja tiene impactos negativos (EV-16 nivel 0, MC-29 nivel 1): el motor no puede suponer que son ≥ 0.
  it('los impactos son enteros entre -2 y 3, y hay negativos', () => {
    const impacts = catalog.services.flatMap((service) =>
      service.levels.flatMap((level) => Object.values(level.impacts)),
    );
    expect(impacts.every((impact) => Number.isInteger(impact) && impact >= -2 && impact <= 3)).toBe(true);
    expect(impacts.some((impact) => impact < 0)).toBe(true);
  });
});

describe('config/instalaciones.json', () => {
  it('valida y cubre cada tipo de instalación una vez', () => {
    expect(loadInstallationCatalog().types).toHaveLength(INSTALLATION_TYPES.length);
  });
});
