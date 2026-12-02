// Confianza de un nivel (PLAN §9.2, D-14, D-85): se vuelve a ejecutar la regla
// en submuestras de días, sin repetir ninguno, y la confianza es la parte de
// las submuestras que da el mismo nivel que la ventana entera. Los sorteos
// tienen semilla: con los mismos datos, la misma confianza.
import { createRandom, type ConfidenceThresholds, type Thresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { datasetDays, selectDays } from '../dataset/select-days.ts';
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

/**
 * La confianza del nivel que da la regla con la ventana entera. Solo se
 * enmascaran las series de la unidad: el resto del dataset no cambia el nivel,
 * y copiarlo en cada submuestra sería lo más caro.
 */
export function levelConfidence(
  rule: ServiceRule,
  dataset: Dataset,
  inputs: readonly (readonly DatasetSeries[])[],
  level: RuleLevel,
  thresholds: Thresholds,
): LevelConfidence {
  const unitSeries = [...new Set(inputs.flat())];
  const unitDataset: Dataset = { ...dataset, series: unitSeries };
  const subsamples = daySubsamples(datasetDays(dataset), thresholds.confidence);
  let same = 0;
  for (const days of subsamples) {
    const subsample = selectDays(unitDataset, new Set(days));
    const subsampleInputs = inputs.map((list) =>
      list.map((series) => subsample.series[unitSeries.indexOf(series)] ?? series),
    );
    if (rule.evaluate(subsample, subsampleInputs, thresholds).level === level) same++;
  }
  const agreement = subsamples.length === 0 ? 0 : same / subsamples.length;
  return {
    confidence: confidenceOf(agreement, thresholds.confidence),
    agreement,
    samples: subsamples.length,
    daysPerSample: subsamples[0]?.length ?? 0,
  };
}
