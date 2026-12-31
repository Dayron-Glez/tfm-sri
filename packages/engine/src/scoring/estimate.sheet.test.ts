// La estimación con el catálogo oficial frente a la hoja de cálculo oficial de
// la Comisión, v4.6 (D-36: la hoja no se versiona; aquí solo sus resultados).
// Caso: escenario 2 simulado de seville-house (`sri_sim`, del 26/12/2026 al
// 09/01/2027, sin incluirlo), con los niveles que dio `pnpm sri estimate`.
//
// Cómo se reprodujo en la hoja:
// - Building Information: residential, Spain (South Europe), ponderaciones
//   Default, método B y los nueve dominios presentes (1).
// - Calculation!I:L: I = 1 y J = nivel en los que puntúan; I = 0 en el resto.
//   L-1a tiene dos unidades con nivel (0 y 2): J = 0, K = 50 %, L = 2.
// - Los no evaluables quedan fuera del cálculo (D-91). La hoja no tiene
//   «desconocido»: para igualarlo se desactivan en overview_of_services!K
//   (método B = 0). Sin desactivarlos, la hoja cuenta con nivel 0 los que tienen
//   triaje 1 (`counts_when_absent`), y sale el segundo bloque de cifras.
import { loadCatalog, type Criterion } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { Applicability, ApplicabilityState, ServiceApplicability } from '../applicability.ts';
import type { RuleResult } from '../infer.ts';
import { UNKNOWN_LEVEL, type RuleLevel } from '../rules/rule.ts';
import { estimateSri, type SriEstimate } from './estimate.ts';

const catalog = loadCatalog();

const DECLARED: Record<string, number> = {
  'H-3': 0,
  'DHW-1a': 1,
  'DHW-1d': 0,
  'DHW-3': 0,
  'C-3': 0,
  'V-6': 0,
  'DE-1': 0,
  'DE-4': 0,
  'E-2': 2,
  'E-12': 2,
  'EV-15': 0,
  'MC-4': 0,
  'MC-13': 1,
  'MC-28': 0,
  'MC-29': 0,
  'MC-30': 0,
};

/** Un nivel por unidad con nivel conocido. */
const INFERRED: Record<string, RuleLevel[]> = {
  'H-1a': [0],
  'V-1a': [0],
  'L-1a': [0, 2],
  'L-2': [0],
  'DE-2': [1],
  'E-4': [0],
  'MC-3': [0],
};

/** Relevantes sin nivel; los seis primeros cuentan en el máximo de la hoja si no se desactivan. */
const NOT_EVALUABLE: Record<string, ApplicabilityState> = {
  'H-4': 'inferable_no_rule',
  'C-1f': 'inferable_no_rule',
  'C-2a': 'inferable_no_rule',
  'C-4': 'inferable_no_rule',
  'MC-9': 'inferable_no_rule',
  'MC-25': 'partial',
  'H-1c': 'partial',
  'H-2b': 'inferable_no_rule',
  'C-1a': 'inferable_no_rule',
};

function stateOf(serviceId: string): ServiceApplicability {
  const base = { serviceId, presence: { present: true, source: 'always' as const, installations: [] } };
  if (serviceId in DECLARED) return { ...base, state: 'declarative', declaredLevel: DECLARED[serviceId] };
  if (serviceId in INFERRED) return { ...base, state: 'rule' };
  return { ...base, state: NOT_EVALUABLE[serviceId] ?? 'not_present' };
}

const applicability: Applicability = {
  building: 'seville-house',
  services: catalog.services.map((service) => stateOf(service.id)),
  warnings: [],
};

const ruleResult = (serviceId: string, unit: string, level: RuleLevel): RuleResult => ({
  serviceId,
  unit: { id: unit, zones: [unit], origin: 'simulated' },
  level,
  confidence: 'alta',
  agreement: 1,
  usesSimulatedData: true,
  series: [],
  dataCoverage: 1,
  evidence: [],
});

const results = Object.entries(INFERRED).flatMap(([serviceId, levels]) =>
  levels.map((level, index) => ruleResult(serviceId, `unit_${index}`, level)),
);

type KeyFunctionality = keyof SriEstimate['keyFunctionalities'];

interface SheetResult {
  total: number;
  keyFunctionalities: Record<KeyFunctionality, number>;
  criteria: Record<Criterion, number>;
}

/** Calculation!EU4, ER4:ET4 y EK4:EQ4 de la hoja v4.6, en %. */
const SHEET_WITH_D91: SheetResult = {
  total: 8.5524253144,
  keyFunctionalities: {
    energy_performance_operation: 12.1213855882,
    response_to_user_needs: 8.8178878109,
    energy_flexibility: 4.718002544,
  },
  criteria: {
    energy_efficiency: 16.3126046701,
    maintenance_fault_prediction: 7.9301665064,
    comfort: 11.4285714286,
    convenience: 8.1967213115,
    health_wellbeing_accessibility: 0,
    information_to_occupants: 15.6462585034,
    energy_flexibility_storage: 4.718002544,
  },
};

/** La misma hoja sin desactivar nada: los no evaluables con triaje 1 cuentan con nivel 0. */
const SHEET_AS_IS: SheetResult = {
  total: 6.5841727347,
  keyFunctionalities: {
    energy_performance_operation: 9.7057336729,
    response_to_user_needs: 7.5412868846,
    energy_flexibility: 2.5054976465,
  },
  criteria: {
    energy_efficiency: 12.1379170652,
    maintenance_fault_prediction: 7.2735502806,
    comfort: 7.476635514,
    convenience: 7.0422535211,
    health_wellbeing_accessibility: 0,
    information_to_occupants: 15.6462585034,
    energy_flexibility_storage: 2.5054976465,
  },
};

function expectSheet(estimate: SriEstimate, sheet: SheetResult): void {
  expect(estimate.total).toBeCloseTo(sheet.total, 8);
  for (const [key, value] of Object.entries(sheet.keyFunctionalities)) {
    expect(estimate.keyFunctionalities[key as KeyFunctionality]).toBeCloseTo(value, 8);
  }
  for (const [criterion, value] of Object.entries(sheet.criteria)) {
    expect(estimate.criteria[criterion as Criterion]).toBeCloseTo(value, 8);
  }
}

describe('estimateSri frente a la hoja oficial v4.6 (seville-house, escenario 2 simulado)', () => {
  it('coincide con la hoja cuando los no evaluables se desactivan en ella (D-91)', () => {
    const estimate = estimateSri(catalog, applicability, results);
    expectSheet(estimate, SHEET_WITH_D91);
    expect(estimate.sriClass).toBe('Lower than 20%');
    expect(estimate.coverage.notEvaluable).toHaveLength(Object.keys(NOT_EVALUABLE).length);
  });

  it('una unidad en desconocido no cambia la estimación', () => {
    const withUnknown = [...results, ruleResult('L-1a', 'unit_unknown', UNKNOWN_LEVEL)];
    expectSheet(estimateSri(catalog, applicability, withUnknown), SHEET_WITH_D91);
  });

  it('con los no evaluables de triaje 1 como ausentes de nivel 0, coincide con la hoja sin tocar', () => {
    const asIs: Applicability = {
      ...applicability,
      services: applicability.services.map((item) => {
        if (!(item.serviceId in NOT_EVALUABLE)) return item;
        const service = catalog.services.find((candidate) => candidate.id === item.serviceId);
        return { ...item, state: service?.counts_when_absent ? 'absent_scored_zero' : 'not_present' };
      }),
    };
    expectSheet(estimateSri(catalog, asIs, results), SHEET_AS_IS);
  });
});
