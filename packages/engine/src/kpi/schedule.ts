// Regularidad de la hora de inicio (MC-3, E-4): si algo empieza cada día a la
// misma hora, como hace un programador. Solo salen agregados (cuántos días van a
// la hora habitual y cuánto se apartan), nunca la hora en sí.
import { median } from './stats.ts';

const MINUTES_PER_DAY = 24 * 60;

export interface ScheduleRegularity {
  /** Días con algún inicio. */
  days: number;
  /** Parte de `days` que empieza a ± `toleranceMinutes` de la hora habitual. */
  onScheduleShare: number | null;
  /** Mediana, por día, de lo que se aparta de la hora habitual el inicio más cercano. */
  startDispersionMinutes: number | null;
}

const circularDistance = (first: number, second: number) => {
  const distance = Math.abs(first - second) % MINUTES_PER_DAY;
  return Math.min(distance, MINUTES_PER_DAY - distance);
};
const nearestDistance = (starts: readonly number[], minute: number) =>
  Math.min(...starts.map((start) => circularDistance(start, minute)));

/**
 * Por día, lo que se aparta de la hora habitual el inicio más cercano. La hora
 * habitual es el minuto del día con más días empezando a ± tolerancia; si
 * empatan, el que menos se aparta en total.
 */
export function distancesToHabitual(startsByDay: readonly (readonly number[])[], toleranceMinutes: number): number[] {
  let best = { onSchedule: -1, total: Number.POSITIVE_INFINITY, distances: [] as number[] };
  if (startsByDay.length === 0) return best.distances;
  for (let minute = 0; minute < MINUTES_PER_DAY; minute++) {
    const distances = startsByDay.map((starts) => nearestDistance(starts, minute));
    const onSchedule = distances.filter((distance) => distance <= toleranceMinutes).length;
    const total = distances.reduce((sum, distance) => sum + distance, 0);
    if (onSchedule > best.onSchedule || (onSchedule === best.onSchedule && total < best.total)) {
      best = { onSchedule, total, distances };
    }
  }
  return best.distances;
}

/** Con las distancias de cada día a su hora habitual, que pueden venir de varios equipos. */
export function scheduleRegularity(distances: readonly number[], toleranceMinutes: number): ScheduleRegularity {
  return {
    days: distances.length,
    onScheduleShare:
      distances.length === 0
        ? null
        : distances.filter((distance) => distance <= toleranceMinutes).length / distances.length,
    startDispersionMinutes: median(distances),
  };
}
