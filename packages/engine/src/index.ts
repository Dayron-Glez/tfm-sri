// Motor SRI (PLAN.md §9): aplicabilidad, KPIs, reglas, confianza y cálculo.
export {
  CAPABILITY_SCOPES,
  RULE_CAPABILITIES,
  asList,
  ruleCapabilities,
  type Capability,
  type CapabilityScope,
  type RuleServiceId,
} from './capabilities.ts';
export {
  APPLICABILITY_STATES,
  classifyServices,
  type Applicability,
  type ApplicabilityState,
  type DataOrigin,
  type InstallOption,
  type MissingCapability,
  type Presence,
  type PresenceSource,
  type ProducedSeries,
  type RuleCoverage,
  type RuleUnit,
  type ServiceApplicability,
} from './applicability.ts';
