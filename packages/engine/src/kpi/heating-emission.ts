// KPIs de H-1a, control de la emisión de calor (PLAN §9.3). Solo compara zonas
// servidas por el mismo equipo (`serves`): la regla le pasa sus temperaturas.
// Las evidencias son agregadas: diferencias y correlaciones, nunca horas.
import type { KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { isEquipmentOn } from './runs.ts';
import { median, pearson, standardDeviation } from './stats.ts';

export interface HeatingEmissionInput {
  /** Temperatura de cada zona que sirve el equipo; hacen falta al menos dos. */
  zones: readonly DatasetSeries[];
  outdoor?: DatasetSeries;
  /** Potencia o estado del equipo. Si está, «en uso» es «en marcha»; si no, las franjas `useBands`. */
  equipment?: DatasetSeries;
}

export interface ZonePairKpis {
  zones: [string, string];
  /** Intervalos en uso con las dos zonas medidas. */
  intervals: number;
  /** |mediana de la diferencia|, en °C. */
  medianDifference: number | null;
  correlation: number | null;
}

export interface ZoneKpis {
  zone: string;
  intervals: number;
  /** Desviación típica de la temperatura en uso, en °C. */
  deviation: number | null;
  /** Cuánto sigue a la exterior: correlación con ella en uso. */
  outdoorCorrelation: number | null;
}

export interface HeatingEmissionKpis {
  /** Intervalos de la rejilla en uso. */
  useIntervals: number;
  pairs: ZonePairKpis[];
  zones: ZoneKpis[];
  /** La mayor de las parejas: basta una con diferencia estable para que haya control por estancia. */
  medianDifference: number | null;
  /** La menor de las parejas. */
  correlation: number | null;
}

/**
 * La diferencia entre zonas es la mediana de la diferencia con signo, en valor
 * absoluto: una diferencia estable mantiene el signo, y el ruido alrededor de
 * cero se anula. Así una subida corta de una zona sin que actúe el equipo,
 * como cocinar, no mueve el resultado (D-17).
 */
export function heatingEmissionKpis(
  dataset: Dataset,
  input: HeatingEmissionInput,
  settings: KpiThresholds,
): HeatingEmissionKpis {
  const inUse = useMask(dataset, input.equipment, settings);
  const valuesInUse = (series: DatasetSeries | undefined, index: number): number | null =>
    inUse[index] ? (series?.buckets[index]?.value ?? null) : null;
  const together = (first: DatasetSeries | undefined, second: DatasetSeries | undefined) =>
    inUse.flatMap((_, index) => {
      const firstValue = valuesInUse(first, index);
      const secondValue = valuesInUse(second, index);
      return firstValue === null || secondValue === null ? [] : [[firstValue, secondValue] as const];
    });

  const pairs: ZonePairKpis[] = [];
  input.zones.forEach((first, firstIndex) => {
    for (const second of input.zones.slice(firstIndex + 1)) {
      const values = together(first, second);
      const difference = median(values.map(([firstValue, secondValue]) => firstValue - secondValue));
      pairs.push({
        zones: [first.point.zone, second.point.zone],
        intervals: values.length,
        medianDifference: difference === null ? null : Math.abs(difference),
        correlation: pearson(values),
      });
    }
  });

  const zones = input.zones.map((zone) => {
    const values = inUse.flatMap((_, index) => valuesInUse(zone, index) ?? []);
    return {
      zone: zone.point.zone,
      intervals: values.length,
      deviation: standardDeviation(values),
      outdoorCorrelation: input.outdoor ? pearson(together(zone, input.outdoor)) : null,
    };
  });

  const differences = pairs.flatMap((pair) => pair.medianDifference ?? []);
  const correlations = pairs.flatMap((pair) => pair.correlation ?? []);
  return {
    useIntervals: inUse.filter(Boolean).length,
    pairs,
    zones,
    medianDifference: differences.length > 0 ? Math.max(...differences) : null,
    correlation: correlations.length > 0 ? Math.min(...correlations) : null,
  };
}

function useMask(dataset: Dataset, equipment: DatasetSeries | undefined, settings: KpiThresholds): boolean[] {
  if (equipment) {
    const isOn = isEquipmentOn(equipment.point.metric, settings.equipment.onWatts);
    return equipment.buckets.map((bucket) => bucket.value !== null && isOn(bucket.value));
  }
  const bands = new Set(settings['H-1a'].useBands);
  return dataset.calendar.map((slot) => bands.has(slot.band));
}
