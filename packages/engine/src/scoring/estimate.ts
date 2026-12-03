// Estimación del SRI con el método oficial (PLAN §9.4, D-15, D-47, D-91): los
// pasos de `catalog.calculation`, con los impactos y las ponderaciones del
// catálogo. Pura: los niveles llegan ya inferidos (`inferLevels`) o declarados
// en el perfil. Es una estimación, no una puntuación ni un certificado oficial.
import { CRITERIA, DOMAINS, KEY_FUNCTIONALITIES, type Catalog, type Criterion, type Service } from '@sri/shared';
import type { Applicability, ServiceApplicability } from '../applicability.ts';
import type { RuleResult } from '../infer.ts';

type KeyFunctionality = (typeof KEY_FUNCTIONALITIES)[number];
type Impacts = Record<Criterion, number>;

/**
 * - `inferred`: nivel de las reglas (media de las unidades con nivel conocido).
 * - `declared`: nivel de `declarative:` en el perfil.
 * - `absent_scored_zero`: ausente, pero la hoja lo cuenta con nivel 0 (triaje).
 * - `not_evaluable`: relevante, pero sin nivel; queda fuera del cálculo (D-91).
 * - `excluded`: no aplica o no presente; fuera por el triaje (D-46).
 */
export const SERVICE_STATUSES = ['inferred', 'declared', 'absent_scored_zero', 'not_evaluable', 'excluded'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export interface ServiceScore {
  serviceId: string;
  domain: Service['domain'];
  status: ServiceStatus;
  /** Los niveles con que puntúa: uno por unidad con nivel conocido, o el declarado. */
  levels: number[];
  /** Impactos con que puntúa (media de las unidades); null si no puntúa. */
  impacts: Impacts | null;
  /** El mayor impacto de cualquier nivel en cada criterio; null si no puntúa. */
  maxImpacts: Impacts | null;
  /** Algún nivel con que puntúa sale de datos simulados (D-28). */
  usesSimulatedData: boolean;
}

export interface DomainScore {
  domain: Service['domain'];
  criterion: Criterion;
  score: number;
  max: number;
  /** Ec. (7): `score / max × 100`; null sin máximo. */
  percent: number | null;
}

export interface SriEstimate {
  building: string;
  climateZone: string;
  buildingType: string;
  /** SRI total en %; null si ningún criterio tiene máximo. */
  total: number | null;
  sriClass: string | null;
  keyFunctionalities: Record<KeyFunctionality, number | null>;
  /** SR_ic en %; null si ningún servicio que puntúa tiene impacto posible en el criterio. */
  criteria: Record<Criterion, number | null>;
  domains: DomainScore[];
  services: ServiceScore[];
  coverage: Coverage;
}

export interface Coverage {
  inferred: string[];
  declared: string[];
  absentScoredZero: string[];
  notEvaluable: string[];
  excluded: string[];
  /** De los que puntúan, los que usan datos simulados: no entran en la validación real. */
  simulated: string[];
}

export function estimateSri(
  catalog: Catalog,
  applicability: Applicability,
  results: readonly RuleResult[],
): SriEstimate {
  const services = catalog.services.map((service) => {
    const item = applicability.services.find((candidate) => candidate.serviceId === service.id);
    if (!item) throw new Error(`La aplicabilidad no clasifica ${service.id}`);
    return scoreService(service, item, results);
  });
  const domains = domainScores(services);
  const criteria = Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, criterionScore(catalog, domains, criterion)]),
  ) as Record<Criterion, number | null>;
  const keyFunctionalities = Object.fromEntries(
    KEY_FUNCTIONALITIES.map((key) => [
      key,
      weightedMean(
        catalog.criteria
          .filter((criterion) => criterion.key_functionality === key)
          .map((criterion) => ({
            value: criteria[criterion.id],
            weight: catalog.weightings.criterion_weights[criterion.id],
          })),
      ),
    ]),
  ) as Record<KeyFunctionality, number | null>;
  // Ec. (6): las tres funcionalidades clave pesan 1/3.
  const total = weightedMean(KEY_FUNCTIONALITIES.map((key) => ({ value: keyFunctionalities[key], weight: 1 })));
  return {
    building: applicability.building,
    climateZone: catalog.weightings.climate_zone,
    buildingType: catalog.weightings.building_type,
    total,
    sriClass: total === null ? null : classOf(catalog, total),
    keyFunctionalities,
    criteria,
    domains,
    services,
    coverage: coverageOf(services),
  };
}

function scoreService(service: Service, item: ServiceApplicability, results: readonly RuleResult[]): ServiceScore {
  const base = { serviceId: service.id, domain: service.domain };
  const notScored = (status: ServiceStatus): ServiceScore => ({
    ...base,
    status,
    levels: [],
    impacts: null,
    maxImpacts: null,
    usesSimulatedData: false,
  });
  const scored = (status: ServiceStatus, levels: number[], usesSimulatedData: boolean): ServiceScore => ({
    ...base,
    status,
    levels,
    impacts: meanImpacts(levels.map((level) => impactsAt(service, level))),
    maxImpacts: maxImpactsOf(service),
    usesSimulatedData,
  });

  switch (item.state) {
    case 'not_applicable':
    case 'not_present':
      return notScored('excluded');
    case 'absent_scored_zero':
      return scored('absent_scored_zero', [0], false);
    case 'declarative':
      return item.declaredLevel === null || item.declaredLevel === undefined
        ? notScored('not_evaluable')
        : scored('declared', [item.declaredLevel], false);
    case 'rule': {
      // Un `desconocido` no puntúa; las unidades con nivel pesan igual (D-91).
      const known = results.filter(
        (result): result is RuleResult & { level: number } =>
          result.serviceId === service.id && typeof result.level === 'number',
      );
      if (known.length === 0) return notScored('not_evaluable');
      return scored(
        'inferred',
        known.map((result) => result.level),
        known.some((result) => result.usesSimulatedData),
      );
    }
    case 'missing_data':
    case 'inferable_no_rule':
    case 'partial':
      return notScored('not_evaluable');
  }
}

function impactsAt(service: Service, level: number): Impacts {
  const found = service.levels.find((candidate) => candidate.level === level);
  if (!found) throw new Error(`${service.id} no tiene el nivel ${level} (máximo ${service.max_level})`);
  return found.impacts;
}

function meanImpacts(list: readonly Impacts[]): Impacts {
  return Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, list.reduce((sum, impacts) => sum + impacts[criterion], 0) / list.length]),
  ) as Impacts;
}

/** Hay impactos negativos (EV-16, MC-29): el máximo no se supone en el último nivel. */
function maxImpactsOf(service: Service): Impacts {
  return Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, Math.max(...service.levels.map((level) => level.impacts[criterion]))]),
  ) as Impacts;
}

/** Ec. (2), (3) y (7): por dominio y criterio, la suma de los servicios que puntúan. */
function domainScores(services: readonly ServiceScore[]): DomainScore[] {
  return DOMAINS.flatMap((domain) => {
    const inDomain = services.filter((service) => service.domain === domain);
    return CRITERIA.map((criterion): DomainScore => {
      const score = inDomain.reduce((sum, service) => sum + (service.impacts?.[criterion] ?? 0), 0);
      const max = inDomain.reduce((sum, service) => sum + (service.maxImpacts?.[criterion] ?? 0), 0);
      return { domain, criterion, score, max, percent: max > 0 ? (score / max) * 100 : null };
    });
  });
}

/** Ec. (4): SR_ic = Σ_d W·I / Σ_d W·Imax × 100. */
function criterionScore(catalog: Catalog, domains: readonly DomainScore[], criterion: Criterion): number | null {
  const weights = catalog.weightings.domain_weights[criterion];
  let score = 0;
  let max = 0;
  for (const item of domains.filter((domain) => domain.criterion === criterion)) {
    const weight = weights?.[item.domain] ?? 0;
    score += weight * item.score;
    max += weight * item.max;
  }
  return max > 0 ? (score / max) * 100 : null;
}

/**
 * Media ponderada de los valores que existen: un criterio o una funcionalidad
 * sin máximo no cuenta como 0, se reparte su peso entre los demás (D-91).
 */
function weightedMean(items: readonly { value: number | null; weight: number }[]): number | null {
  const present = items.filter((item): item is { value: number; weight: number } => item.value !== null);
  const weight = present.reduce((sum, item) => sum + item.weight, 0);
  if (weight === 0) return null;
  return present.reduce((sum, item) => sum + item.value * item.weight, 0) / weight;
}

function classOf(catalog: Catalog, total: number): string | null {
  const top = Math.max(...catalog.sri_classes.map((sriClass) => sriClass.max));
  const found = catalog.sri_classes.find(
    (sriClass) => total >= sriClass.min && (total < sriClass.max || (total === top && sriClass.max === top)),
  );
  return found?.class ?? null;
}

function coverageOf(services: readonly ServiceScore[]): Coverage {
  const ids = (status: ServiceStatus) =>
    services.filter((service) => service.status === status).map((service) => service.serviceId);
  return {
    inferred: ids('inferred'),
    declared: ids('declared'),
    absentScoredZero: ids('absent_scored_zero'),
    notEvaluable: ids('not_evaluable'),
    excluded: ids('excluded'),
    simulated: services.filter((service) => service.usesSimulatedData).map((service) => service.serviceId),
  };
}
