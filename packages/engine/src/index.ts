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
export {
  pointInScope,
  type DataSource,
  type PointScope,
  type StoredPoint,
  type StoredSeries,
} from './datasource/datasource.ts';
export { CollectorSource } from './datasource/collector-source.ts';
export { loadDataset, seriesIntervals, unitSeries, type LoadDatasetInput } from './datasource/load-dataset.ts';
export {
  buildDataset,
  seriesFromReadings,
  type Dataset,
  type DatasetBucket,
  type DatasetInput,
  type DatasetSeries,
} from './dataset/dataset.ts';
export {
  GAP_KINDS,
  classifyGaps,
  findPowerCuts,
  type GapKind,
  type GapSettings,
  type RawSeries,
  type SeriesGap,
  type SeriesPoint,
} from './dataset/gaps.ts';
export { calendarSlots, diaryPeriods, isoWeek, type CalendarSlot } from './dataset/calendar.ts';
export { datasetDays, selectDays } from './dataset/select-days.ts';
export {
  heatingEmissionKpis,
  type HeatingEmissionInput,
  type HeatingEmissionKpis,
  type ZoneKpis,
  type ZonePairKpis,
} from './kpi/heating-emission.ts';
export {
  heatingScheduleKpis,
  type HeatingScheduleInput,
  type HeatingScheduleKpis,
  type StartSource,
} from './kpi/heating-schedule.ts';
export { windowHeatingKpis, type WindowHeatingInput, type WindowHeatingKpis } from './kpi/window-heating.ts';
export {
  occupancyLightingKpis,
  type LightSource,
  type OccupancyLightingInput,
  type OccupancyLightingKpis,
} from './kpi/occupancy-lighting.ts';
export {
  daylightLightingKpis,
  type DaylightLightingInput,
  type DaylightLightingKpis,
} from './kpi/daylight-lighting.ts';
export { ventilationKpis, type VentilationInput, type VentilationKpis } from './kpi/ventilation.ts';
export { selfConsumptionKpis, type SelfConsumptionInput, type SelfConsumptionKpis } from './kpi/self-consumption.ts';
export type { ScheduleRegularity } from './kpi/schedule.ts';
export { storageKpis, type StorageInput, type StorageKpis } from './kpi/storage.ts';
export {
  UNKNOWN_LEVEL,
  formatNumber,
  formatPercent,
  type Evidence,
  type RuleEvaluation,
  type RuleLevel,
  type ServiceRule,
} from './rules/rule.ts';
export { RULES, ruleFor } from './rules/rules.ts';
export {
  CONFIDENCE_LEVELS,
  confidenceOf,
  daySubsamples,
  levelConfidence,
  type Confidence,
  type LevelConfidence,
} from './confidence/confidence.ts';
export { inferLevels, type Inference, type RuleResult } from './infer.ts';
export {
  campaignWeeks,
  compareWithDiary,
  type CampaignWeek,
  type CompareOptions,
  type Comparison,
  type ComparisonRow,
  type ComparisonSummary,
  type ConfusionCell,
  type LevelChange,
  type ServiceSummary,
  type WeekInference,
} from './compare.ts';
export { withGaps, withNoise, type GapPerturbation } from './sensitivity/perturb.ts';
export {
  CURVE_AXES,
  curvePoints,
  daysNeeded,
  scenarioLevel,
  type CurveAxis,
  type CurvePoint,
  type DaysNeeded,
  type Trial,
} from './sensitivity/curves.ts';
export {
  SERVICE_STATUSES,
  estimateSri,
  type Coverage,
  type DomainScore,
  type ServiceScore,
  type ServiceStatus,
  type SriEstimate,
} from './scoring/estimate.ts';
export {
  gridStarts,
  overlap,
  resample,
  type Bucket,
  type Grid,
  type Interval,
  type Sample,
} from './dataset/resample.ts';
