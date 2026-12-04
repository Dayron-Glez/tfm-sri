// Perturbaciones de las series para las curvas de sensibilidad (D-20, D-94):
// huecos y ruido sobre las series crudas, antes de construir el dataset. Puras:
// el azar viene de un generador con semilla.
import { METRIC_KIND, type Random } from '@sri/shared';
import type { RawSeries } from '../dataset/gaps.ts';

export interface GapPerturbation {
  /** Parte de la ventana que falta en cada instalación (0-1). */
  share: number;
  /** Duración de cada hueco. */
  gapHours: number;
  from: number;
  to: number;
}

/**
 * Quita las muestras de huecos de `gapHours` en cada instalación, como si el
 * dispositivo se callara: todas sus métricas a la vez. La ventana se parte en
 * tramos de esa duración y se sortean los que faltan, así que los huecos no se
 * solapan y suman justo la parte pedida (redondeada a tramos enteros).
 */
export function withGaps(series: readonly RawSeries[], settings: GapPerturbation, random: Random): RawSeries[] {
  if (settings.share <= 0) return [...series];
  const blockMs = settings.gapHours * 3_600_000;
  const blocks = Math.floor((settings.to - settings.from) / blockMs);
  const missing = Math.round(blocks * settings.share);
  const installations = [...new Set(series.map((item) => item.point.installation))].sort();
  const gapsByInstallation = new Map(
    installations.map((installation) => [installation, new Set(sample(blocks, missing, random))]),
  );
  return series.map((item) => {
    const gaps = gapsByInstallation.get(item.point.installation)!;
    return {
      ...item,
      samples: item.samples.filter((sampleItem) => {
        const block = Math.floor((sampleItem.ts - settings.from) / blockMs);
        return !gaps.has(block);
      }),
    };
  });
}

/**
 * Suma a cada muestra de una métrica continua un ruido normal con una
 * desviación típica de `relative` veces la de la serie. Las métricas de estado
 * (ocupación, contacto, encendido) y los contadores no cambian.
 */
export function withNoise(series: readonly RawSeries[], relative: number, random: Random): RawSeries[] {
  if (relative <= 0) return [...series];
  return series.map((item) => {
    if (METRIC_KIND[item.point.metric] !== 'continuous' || item.samples.length < 2) return item;
    const deviation = relative * standardDeviation(item.samples.map((sampleItem) => sampleItem.value));
    return {
      ...item,
      samples: item.samples.map((sampleItem) => ({
        ...sampleItem,
        value: sampleItem.value + random.normal(0, deviation),
      })),
    };
  });
}

/** `count` números distintos de 0 a `size - 1`, al azar (Fisher-Yates parcial). */
function sample(size: number, count: number, random: Random): number[] {
  const order = Array.from({ length: size }, (_, index) => index);
  for (let position = 0; position < Math.min(count, size); position++) {
    const chosen = position + Math.floor(random.next() * (size - position));
    [order[position], order[chosen]] = [order[chosen]!, order[position]!];
  }
  return order.slice(0, count);
}

function standardDeviation(values: readonly number[]): number {
  const mean = values.reduce((total, value) => total + value, 0) / values.length;
  return Math.sqrt(values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length);
}
