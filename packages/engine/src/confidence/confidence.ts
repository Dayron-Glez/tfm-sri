// Confianza de un nivel (PLAN §9.2, D-14, D-85): se vuelve a ejecutar la regla
// en submuestras de días, sin repetir ninguno, y la confianza es la parte de
// las submuestras que da el mismo nivel que la ventana entera. Los sorteos
// tienen semilla: con los mismos datos, la misma confianza.
import { createRandom, type ConfidenceThresholds, type Thresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { datasetDays, daySelector } from '../dataset/select-days.ts';
import type { RuleLevel, ServiceRule } from '../rules/rule.ts';

export const CONFIDENCE_LEVELS = ['alta', 'media', 'baja'] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

export interface LevelConfidence {
  confidence: Confidence;
  /** Parte de las submuestras con el mismo nivel que la ventana entera. */
  agreement: number;
  samples: number;
  /** Días de cada submuestra. */
  daysPerSample: number;
}

/**
 * Las submuestras de días: cada una con `dayShare` de los días (al menos uno),
 * sin repetir y en el orden de la ventana.
 */
export function daySubsamples(days: readonly string[], settings: ConfidenceThresholds): string[][] {
  const random = createRandom(settings.seed);
  const size = Math.max(1, Math.round(settings.dayShare * days.length));
  return Array.from({ length: settings.samples }, () => {
    // Fisher-Yates parcial: los `size` primeros son un sorteo sin reposición.
    const order = days.map((_, index) => index);
    for (let position = 0; position < size; position++) {
      const chosen = position + Math.floor(random.next() * (order.length - position));
      [order[position], order[chosen]] = [order[chosen] ?? 0, order[position] ?? 0];
    }
    return order
      .slice(0, size)
      .sort((first, second) => first - second)
      .flatMap((index) => days[index] ?? []);
  });
}

export function confidenceOf(agreement: number, settings: ConfidenceThresholds): Confidence {
  if (agreement >= settings.high) return 'alta';
  return agreement >= settings.medium ? 'media' : 'baja';
}

/** Una regla en una unidad, con sus series y el nivel que da con la ventana entera. */
export interface ConfidenceCase {
  rule: ServiceRule;
  inputs: readonly (readonly DatasetSeries[])[];
  level: RuleLevel;
}

/** La confianza del nivel que da la regla con la ventana entera. */
export function levelConfidence(
  rule: ServiceRule,
  dataset: Dataset,
  inputs: readonly (readonly DatasetSeries[])[],
  level: RuleLevel,
  thresholds: Thresholds,
): LevelConfidence {
  const [result] = levelConfidences([{ rule, inputs, level }], dataset, thresholds);
  if (!result) throw new Error('levelConfidences devuelve una confianza por caso');
  return result;
}

/**
 * La confianza de varios niveles a la vez, en el orden de `cases`. Todas las
 * reglas usan las mismas submuestras (la semilla es común), así que cada serie
 * se enmascara una sola vez por submuestra aunque la lean varias reglas: con el
 * calefactor real, un dato cada pocos segundos, enmascararlo regla a regla era
 * lo más caro (#238). Se va submuestra a submuestra para tener en memoria solo
 * una. Solo se enmascaran las series de cada unidad: el resto del dataset no
 * cambia el nivel.
 */
export function levelConfidences(
  cases: readonly ConfidenceCase[],
  dataset: Dataset,
  thresholds: Thresholds,
): LevelConfidence[] {
  const subsamples = daySubsamples(datasetDays(dataset), thresholds.confidence);
  const same = cases.map(() => 0);
  for (const days of subsamples) {
    const select = daySelector(dataset, new Set(days));
    const selected = new Map<DatasetSeries, DatasetSeries>();
    const selectOnce = (series: DatasetSeries): DatasetSeries => {
      if (!select) return series;
      let result = selected.get(series);
      if (!result) {
        result = select(series);
        selected.set(series, result);
      }
      return result;
    };
    cases.forEach(({ rule, inputs, level }, index) => {
      const subsampleInputs = inputs.map((list) => list.map(selectOnce));
      const subsample: Dataset = { ...dataset, series: [...new Set(subsampleInputs.flat())] };
      if (rule.evaluate(subsample, subsampleInputs, thresholds).level === level) same[index] = (same[index] ?? 0) + 1;
    });
  }
  return same.map((count) => {
    const agreement = subsamples.length === 0 ? 0 : count / subsamples.length;
    return {
      confidence: confidenceOf(agreement, thresholds.confidence),
      agreement,
      samples: subsamples.length,
      daysPerSample: subsamples[0]?.length ?? 0,
    };
  });
}
