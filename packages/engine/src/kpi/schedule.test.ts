import { describe, expect, it } from 'vitest';
import { distancesToHabitual, scheduleRegularity } from './schedule.ts';

describe('regularidad de la hora de inicio', () => {
  it('la hora habitual da la vuelta a medianoche', () => {
    // 23:50, 00:05 y 23:55: la habitual está entre medias, no a mediodía.
    const distances = distancesToHabitual([[1430], [5], [1435]], 20);
    expect(distances.every((distance) => distance <= 20)).toBe(true);
    expect(scheduleRegularity(distances, 20)).toMatchObject({ days: 3, onScheduleShare: 1 });
  });

  it('cada día cuenta por su inicio más cercano', () => {
    // El 2.º día empieza dos veces: la de las 12:05 va a la hora habitual.
    const distances = distancesToHabitual([[720], [480, 725], [715]], 20);
    expect(distances).toHaveLength(3);
    expect(Math.max(...distances)).toBeLessThanOrEqual(10);
  });

  it('se pueden juntar los días de varios equipos, cada uno con su hora habitual', () => {
    const washer = distancesToHabitual([[720], [720], [722]], 20);
    const dishwasher = distancesToHabitual([[900], [905], [1200]], 20);
    expect(scheduleRegularity([...washer, ...dishwasher], 20)).toEqual({
      days: 6,
      onScheduleShare: 5 / 6,
      startDispersionMinutes: expect.closeTo(1, 5),
    });
  });

  it('sin inicios no hay hora habitual', () => {
    expect(distancesToHabitual([], 20)).toEqual([]);
    expect(scheduleRegularity([], 20)).toEqual({ days: 0, onScheduleShare: null, startDispersionMinutes: null });
  });
});
