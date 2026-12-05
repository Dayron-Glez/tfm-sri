// Inferencia de niveles (PLAN §9.2): cada regla, en cada unidad en que se puede
// ejecutar (`applicability`), con su confianza. Pura: el dataset ya está
// cargado, así que la confianza solo trabaja en memoria (D-85). `origin` viaja
// hasta el resultado: un nivel que usa alguna serie simulada lo dice.
import type { Thresholds } from '@sri/shared';
import type { Applicability, RuleUnit } from './applicability.ts';
import { levelConfidence, type Confidence } from './confidence/confidence.ts';
import { seriesCoverage, type Dataset } from './dataset/dataset.ts';
import type { SeriesPoint } from './dataset/gaps.ts';
import { datasetDays } from './dataset/select-days.ts';
import { unitSeries } from './datasource/load-dataset.ts';
import { seriesUsedBy, type Evidence, type RuleLevel, type ServiceRule } from './rules/rule.ts';
import { RULES } from './rules/rules.ts';

export interface RuleResult {
  serviceId: string;
  unit: RuleUnit;
  level: RuleLevel;
  confidence: Confidence;
  /** Parte de las submuestras de días con el mismo nivel. */
  agreement: number;
  /** Alguna de las series usadas es simulada (D-28). */
  usesSimulatedData: boolean;
  /** Las series que usó la regla, con su origen. */
  series: SeriesPoint[];
  /**
   * La parte (0-1) de la ventana con datos en las series que pesan en el nivel
   * (`seriesUsedBy`): la de la que menos tiene, porque la regla las necesita todas.
   */
  dataCoverage: number;
  evidence: Evidence[];
}

export interface Inference {
  building: string;
  from: number;
  to: number;
  days: number;
  results: RuleResult[];
}

export function inferLevels(
  dataset: Dataset,
  applicability: Applicability,
  thresholds: Thresholds,
  rules: readonly ServiceRule[] = RULES,
): Inference {
  const results = rules.flatMap((rule) => {
    const service = applicability.services.find((item) => item.serviceId === rule.serviceId);
    return (service?.coverage?.units ?? []).map((unit): RuleResult => {
      const inputs = unitSeries(dataset, rule.requires, unit);
      const { level, evidence } = rule.evaluate(dataset, inputs, thresholds);
      const { confidence, agreement } = levelConfidence(rule, dataset, inputs, level, thresholds);
      const series = [...new Set(inputs.flat())].map((item) => item.point);
      const window = { from: dataset.from, to: dataset.to };
      const used = seriesUsedBy(rule, inputs);
      const dataCoverage = used.length === 0 ? 0 : Math.min(...used.map((item) => seriesCoverage(item, window)));
      return {
        serviceId: rule.serviceId,
        unit,
        level,
        confidence,
        agreement,
        usesSimulatedData: series.some((point) => point.origin === 'simulated'),
        series,
        dataCoverage,
        evidence,
      };
    });
  });
  return {
    building: dataset.building,
    from: dataset.from,
    to: dataset.to,
    days: datasetDays(dataset).length,
    results,
  };
}
