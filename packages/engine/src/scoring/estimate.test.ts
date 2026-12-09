import {
  CRITERIA,
  DOMAINS,
  loadCatalog,
  loadMaps,
  loadProfile,
  type Catalog,
  type Criterion,
  type Domain,
} from '@sri/shared';
import { expectedSeries } from '@sri/collector';
import { describe, expect, it } from 'vitest';
import {
  classifyServices,
  type Applicability,
  type ApplicabilityState,
  type ServiceApplicability,
} from '../applicability.ts';
import type { RuleResult } from '../infer.ts';
import { UNKNOWN_LEVEL, type RuleLevel } from '../rules/rule.ts';
import { estimateSri } from './estimate.ts';

// Los números de este caso son del test, no de la hoja oficial (D-15): un
// catálogo de juguete con dos dominios y dos criterios con impacto.
type Impacts = Record<Criterion, number>;
const impacts = (values: Partial<Impacts>): Impacts =>
  Object.fromEntries(CRITERIA.map((criterion) => [criterion, values[criterion] ?? 0])) as Impacts;
const weights = (values: Partial<Record<Domain, number>>): Record<Domain, number> =>
  Object.fromEntries(DOMAINS.map((domain) => [domain, values[domain] ?? 0])) as Record<Domain, number>;

function service(id: string, domain: Domain, levels: Partial<Impacts>[]): Catalog['services'][number] {
  return {
    id,
    domain,
    name_en: id,
    name_es: id,
    short_es: id,
    max_level: levels.length - 1,
    counts_when_absent: false,
    levels: levels.map((values, level) => ({
      level,
      description_en: `level ${level}`,
      description_es: `nivel ${level}`,
      impacts: impacts(values),
    })),
    source: 'test',
    notes: '',
    tfm: { class: 'I', max_detectable_level: 0, reason: 'test', present_with: 'always', reviewed: true },
  };
}

const real = loadCatalog();
const catalog: Catalog = {
  ...real,
  services: [
    // Con impactos que no crecen con el nivel: en confort, el máximo está en el nivel 1.
    service('H-1a', 'heating', [{}, { energy_efficiency: 1, comfort: 2 }, { energy_efficiency: 3, comfort: 1 }]),
    service('H-3', 'heating', [{}, { energy_efficiency: 2 }]),
    service('H-4', 'heating', [{}, { energy_efficiency: 5 }]),
    service('L-1a', 'lighting', [{}, { energy_efficiency: 1, comfort: 1 }]),
    service('L-2', 'lighting', [{}, { energy_efficiency: 4, comfort: 4 }]),
    service('EV-16', 'ev_charging', [{ energy_flexibility_storage: -2 }, { energy_flexibility_storage: 1 }]),
  ],
  weightings: {
    ...real.weightings,
    domain_weights: Object.fromEntries(
      CRITERIA.map((criterion) => [criterion, weights({})]),
    ) as Catalog['weightings']['domain_weights'],
  },
};
catalog.weightings.domain_weights.energy_efficiency = weights({ heating: 0.6, lighting: 0.4 });
catalog.weightings.domain_weights.comfort = weights({ heating: 0.5, lighting: 0.5 });

const item = (serviceId: string, state: ApplicabilityState, declaredLevel?: number | null): ServiceApplicability => ({
  serviceId,
  state,
  presence: { present: true, source: 'always', installations: [] },
  ...(declaredLevel === undefined ? {} : { declaredLevel }),
});

const result = (serviceId: string, unit: string, level: RuleLevel, usesSimulatedData = false): RuleResult => ({
  serviceId,
  unit: { id: unit, zones: [unit], origin: usesSimulatedData ? 'simulated' : 'measured' },
  level,
  confidence: 'alta',
  agreement: 1,
  usesSimulatedData,
  series: [],
  dataCoverage: 1,
  evidence: [],
});

const applicability: Applicability = {
  building: 'test',
  services: [
    item('H-1a', 'rule'),
    item('H-3', 'declarative', 0),
    item('H-4', 'inferable_no_rule'),
    item('L-1a', 'declarative', 1),
    item('L-2', 'not_present'),
    item('EV-16', 'not_applicable'),
  ],
  warnings: [],
};

const results = [
  result('H-1a', 'zone_a', 2),
  result('H-1a', 'zone_b', 1, true),
  result('H-1a', 'zone_c', UNKNOWN_LEVEL),
];

describe('estimateSri: un caso calculado a mano', () => {
  const estimate = estimateSri(catalog, applicability, results);

  it('H-1a puntúa con la media de sus unidades con nivel; el desconocido no cuenta', () => {
    const h1a = estimate.services.find((score) => score.serviceId === 'H-1a');
    expect(h1a).toMatchObject({ status: 'inferred', levels: [2, 1], usesSimulatedData: true });
    // (3 + 1) / 2 y (1 + 2) / 2; máximo de confort 2, en el nivel 1.
    expect(h1a?.impacts).toMatchObject({ energy_efficiency: 2, comfort: 1.5 });
    expect(h1a?.maxImpacts).toMatchObject({ energy_efficiency: 3, comfort: 2 });
  });

  it('calefacción, eficiencia: I = 2 + 0 y Imax = 3 + 2 (H-4 no es evaluable y no suma al máximo)', () => {
    expect(estimate.domains).toContainEqual({
      domain: 'heating',
      criterion: 'energy_efficiency',
      score: 2,
      max: 5,
      percent: 40,
    });
  });

  it('por criterio, ec. (4)', () => {
    // (0,6·2 + 0,4·1) / (0,6·5 + 0,4·1) = 1,6 / 3,4
    expect(estimate.criteria.energy_efficiency).toBeCloseTo((1.6 / 3.4) * 100, 10);
    // (0,5·1,5 + 0,5·1) / (0,5·2 + 0,5·1) = 1,25 / 1,5
    expect(estimate.criteria.comfort).toBeCloseTo((1.25 / 1.5) * 100, 10);
    // Sin ningún impacto posible: sin máximo. EV-16 no aplica y su −2 no cuenta.
    expect(estimate.criteria.maintenance_fault_prediction).toBeNull();
    expect(estimate.criteria.energy_flexibility_storage).toBeNull();
  });

  it('por funcionalidad clave y total: los criterios sin máximo reparten su peso', () => {
    const efficiency = (1.6 / 3.4) * 100;
    const comfort = (1.25 / 1.5) * 100;
    expect(estimate.keyFunctionalities.energy_performance_operation).toBeCloseTo(efficiency, 10);
    expect(estimate.keyFunctionalities.response_to_user_needs).toBeCloseTo(comfort, 10);
    expect(estimate.keyFunctionalities.energy_flexibility).toBeNull();
    // (47,06 + 83,33) / 2 = 65,20
    expect(estimate.total).toBeCloseTo((efficiency + comfort) / 2, 10);
    expect(estimate.sriClass).toBe('Between 65% and 80%');
  });

  it('la cobertura dice qué puntúa, qué no se puede evaluar y qué usa datos simulados', () => {
    expect(estimate.coverage).toEqual({
      inferred: ['H-1a'],
      declared: ['H-3', 'L-1a'],
      absentScoredZero: [],
      notEvaluable: ['H-4'],
      excluded: ['L-2', 'EV-16'],
      simulated: ['H-1a'],
    });
  });
});

describe('estimateSri: triaje y casos límite', () => {
  it('un ausente que cuenta en el máximo puntúa con el nivel 0, aunque su impacto sea negativo', () => {
    const estimate = estimateSri(
      catalog,
      { ...applicability, services: [...applicability.services.slice(0, 5), item('EV-16', 'absent_scored_zero')] },
      results,
    );
    const ev16 = estimate.services.find((score) => score.serviceId === 'EV-16');
    expect(ev16).toMatchObject({ status: 'absent_scored_zero', levels: [0] });
    expect(ev16?.impacts?.energy_flexibility_storage).toBe(-2);
    expect(ev16?.maxImpacts?.energy_flexibility_storage).toBe(1);
  });

  it('una regla con todas las unidades en desconocido no es evaluable', () => {
    const estimate = estimateSri(catalog, applicability, [result('H-1a', 'zone_a', UNKNOWN_LEVEL)]);
    expect(estimate.coverage.notEvaluable).toContain('H-1a');
  });

  it('un declarativo sin respuesta no es evaluable', () => {
    const services = applicability.services.map((entry) =>
      entry.serviceId === 'H-3' ? item('H-3', 'declarative', null) : entry,
    );
    expect(estimateSri(catalog, { ...applicability, services }, results).coverage.notEvaluable).toContain('H-3');
  });

  it('sin nada que puntúe, sin total ni clase', () => {
    const services = applicability.services.map((entry) => item(entry.serviceId, 'not_present'));
    expect(estimateSri(catalog, { ...applicability, services }, [])).toMatchObject({ total: null, sriClass: null });
  });

  it('un nivel declarado fuera del catálogo es un error', () => {
    const services = applicability.services.map((entry) =>
      entry.serviceId === 'H-3' ? item('H-3', 'declarative', 4) : entry,
    );
    expect(() => estimateSri(catalog, { ...applicability, services }, results)).toThrow(/H-3 no tiene el nivel 4/);
  });
});

describe('estimateSri con el catálogo oficial y seville-house', () => {
  const profile = loadProfile('seville-house');
  const applicability = classifyServices(profile, real, expectedSeries(profile, loadMaps()));

  it('sin niveles inferidos, solo puntúan los declarados, y la cobertura cuadra con la aplicabilidad', () => {
    const estimate = estimateSri(real, applicability, []);
    const { coverage } = estimate;
    const count = (states: ApplicabilityState[]) =>
      applicability.services.filter((entry) => states.includes(entry.state)).length;
    expect(coverage.excluded).toHaveLength(count(['not_applicable', 'not_present']));
    expect(coverage.inferred).toEqual([]);
    expect(coverage.declared.length + coverage.notEvaluable.length + coverage.absentScoredZero.length).toBe(
      real.services.length - coverage.excluded.length,
    );
    expect(estimate.total === null || (estimate.total >= 0 && estimate.total <= 100)).toBe(true);
  });
});
