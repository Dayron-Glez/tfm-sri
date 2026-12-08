// Contrato de una regla (PLAN §9.2): con el dataset y las series de una unidad,
// un nivel o `desconocido`, con sus evidencias. `evaluate` es pura: la
// confianza la vuelve a ejecutar sobre submuestras de días (D-14, D-85). La
// unidad, la ventana, el origen de los datos y la confianza los añade quien
// ejecuta la regla.
import type { Thresholds } from '@sri/shared';
import type { EvidenceKind } from '@sri/shared/api';
import type { Capability, RuleServiceId } from '../capabilities.ts';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';

export const UNKNOWN_LEVEL = 'desconocido';
export type RuleLevel = number | typeof UNKNOWN_LEVEL;

/** Un KPI que pesó en la decisión. Agregado: nunca horas ni horarios personales. */
export interface Evidence {
  kpi: string;
  value: number | null;
  /** Cómo se lee `value`: la web lo formatea con esto y con `unit`, no con el nombre del KPI. */
  kind: EvidenceKind;
  /** La unidad de una cantidad: h, min, ppm, °C, kWh... */
  unit?: string;
  /** En castellano. */
  explanation: string;
  /**
   * Lo que tiene que llegar a valer `value` para que la regla juzgue: solo en
   * la evidencia de un «desconocido» por no llegar (la web dibuja cuánto falta).
   */
  required?: number;
}

export interface RuleEvaluation {
  level: RuleLevel;
  evidence: Evidence[];
}

export interface ServiceRule {
  serviceId: RuleServiceId;
  requires: readonly Capability[];
  /** Los niveles que puede devolver: menos que los del catálogo si la regla no distingue todos (D-72). */
  levels: readonly number[];
  /** `inputs`: las series de la unidad para cada capacidad de `requires`, en el mismo orden (`unitSeries`). */
  evaluate(dataset: Dataset, inputs: RuleInputs, thresholds: Thresholds): RuleEvaluation;
  /**
   * Las series que usa de verdad cuando una capacidad tiene alternativas (la
   * potencia antes que el relé, por ejemplo), con la misma elección que
   * `evaluate`. Sin ella, todas las de `inputs`.
   */
  chosenSeries?(inputs: RuleInputs): DatasetSeries[];
}

export type RuleInputs = readonly (readonly DatasetSeries[])[];

/** Las series que pesan en el nivel de una regla: las que se dibujan como evidencia. */
export function seriesUsedBy(rule: ServiceRule, inputs: RuleInputs): DatasetSeries[] {
  return rule.chosenSeries ? rule.chosenSeries(inputs) : inputs.flat();
}

/**
 * La evidencia que deja una unidad en «desconocido». Si el KPI no llega al
 * mínimo, lleva `required` y lo que hace falta; si llega, la regla no juzga
 * por otro motivo y la evidencia lo dice sin `required`: ampliar la ventana
 * no lo arregla.
 */
export function unjudgedEvidence(
  evidence: Evidence,
  required: number,
  { missing, otherReason }: { missing: string; otherReason: string },
): Evidence {
  return (evidence.value ?? 0) < required
    ? { ...evidence, explanation: `${evidence.explanation} ${missing}`, required }
    : { ...evidence, explanation: `${evidence.explanation} ${otherReason}` };
}

/** Un número para una explicación: con coma decimal y sin ceros de más. */
export function formatNumber(value: number, decimals = 1): string {
  return String(Number(value.toFixed(decimals))).replace('.', ',');
}

/** «1 vez», «3 veces»: el número con la palabra en singular o en plural. */
export function formatCount(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatPercent(share: number): string {
  return `${Math.round(share * 100)} %`;
}
