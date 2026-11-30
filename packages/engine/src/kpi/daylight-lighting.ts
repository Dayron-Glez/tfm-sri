// KPIs de L-2, regulación de la luz artificial según la natural (PLAN §9.3).
// La iluminancia de una zona es la natural, proporcional a la exterior, más la
// artificial. El factor de luz natural de la zona son los cocientes
// interior/exterior más bajos con sol, cuando no hay luz artificial; lo que
// sobra es la artificial. Si se regula, baja lo mismo que sube la natural.
import type { KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { pearson, quantile, slope } from './stats.ts';

export interface DaylightLightingInput {
  /** `illuminance` de la zona. */
  illuminance: DatasetSeries;
  /** `solar_radiation` o `pv_power`: la luz natural que hay fuera, en cualquier unidad. */
  outdoor: DatasetSeries;
  /** `occupancy` de la zona: si está, solo cuentan los intervalos ocupados, que es cuando importa la luz. */
  occupancy?: DatasetSeries;
}

export interface DaylightLightingKpis {
  /** Lux interiores por unidad exterior de luz natural; `null` sin intervalos con sol. */
  daylightFactor: number | null;
  /** Intervalos (ocupados, si hay ocupación) con luz artificial. */
  litIntervals: number;
  /** Lux artificiales por cada lux natural, con la luz artificial encendida: ≈ −1 si se regula, ≈ 0 si no. */
  artificialSlope: number | null;
  /** Correlación entre la luz natural y la artificial, con la artificial encendida. */
  correlation: number | null;
}

export function daylightLightingKpis(
  dataset: Dataset,
  input: DaylightLightingInput,
  settings: KpiThresholds,
): DaylightLightingKpis {
  const { daylightShare, daylightQuantile, artificialMinLux } = settings['L-2'];
  const known = dataset.calendar.flatMap((_, index) => {
    const indoor = input.illuminance.buckets[index]?.value ?? null;
    const outdoor = input.outdoor.buckets[index]?.value ?? null;
    return indoor === null || outdoor === null ? [] : [{ index, indoor, outdoor }];
  });
  const brightest = Math.max(0, ...known.map((item) => item.outdoor));
  const daylit = brightest > 0 ? known.filter((item) => item.outdoor >= daylightShare * brightest) : [];
  const factor = quantile(
    daylit.map((item) => item.indoor / item.outdoor),
    daylightQuantile,
  );
  if (factor === null) return { daylightFactor: null, litIntervals: 0, artificialSlope: null, correlation: null };

  const occupied = (index: number) => !input.occupancy || (input.occupancy.buckets[index]?.value ?? 0) >= 0.5;
  const lit = known
    .filter((item) => occupied(item.index))
    .map((item) => [factor * item.outdoor, item.indoor - factor * item.outdoor] as const)
    .filter(([, artificial]) => artificial >= artificialMinLux);
  return { daylightFactor: factor, litIntervals: lit.length, artificialSlope: slope(lit), correlation: pearson(lit) };
}
