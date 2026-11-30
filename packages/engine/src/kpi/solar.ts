// Horas de sol de E-4 y E-3: la FV pasa de una parte de su pico del día. Con el
// pico de cada día, un día nublado también tiene sus horas de sol, y la noche
// nunca las tiene.
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';

/** Por intervalo de la rejilla, si hay sol; `null` si no se conoce la FV. */
export function sunnyIntervals(dataset: Dataset, pv: DatasetSeries, sunShare: number): (boolean | null)[] {
  const peakByDate = new Map<string, number>();
  dataset.calendar.forEach((slot, index) => {
    const watts = pv.buckets[index]?.value ?? null;
    if (watts !== null) peakByDate.set(slot.date, Math.max(peakByDate.get(slot.date) ?? 0, watts));
  });
  return dataset.calendar.map((slot, index) => {
    const watts = pv.buckets[index]?.value ?? null;
    if (watts === null) return null;
    return watts > 0 && watts >= sunShare * (peakByDate.get(slot.date) ?? 0);
  });
}

/** Energía de un intervalo de la rejilla con esta potencia media, en kWh. */
export const intervalKwh = (dataset: Dataset, watts: number) => (watts * dataset.stepMinutes) / 60 / 1000;
