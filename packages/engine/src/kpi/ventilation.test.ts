import { describe, expect, it } from 'vitest';
import { ventilationKpis } from './ventilation.ts';
import { dataset, every, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
type Minutes = (minutes: number) => boolean;
const OUTDOOR_PPM = 420;
const PPM_PER_PERSON_HOUR = 450;

/** De 14:00 a 15:30 y de 20:00 a 23:30: cinco horas. */
const occupied: Minutes = (minutes) => (minutes >= 840 && minutes < 930) || (minutes >= 1200 && minutes < 1410);

/**
 * CO₂ de una zona con una persona, minuto a minuto. Sin control renueva el aire
 * 0,5 veces por hora; por demanda, 3 veces por hora en cuanto pasa de 800 ppm.
 */
function co2Values(isOccupied: Minutes, demandControlled: boolean): number[] {
  const values: number[] = [];
  let co2 = OUTDOOR_PPM;
  for (let minutes = 0; minutes < DAY; minutes++) {
    values.push(co2);
    const airChanges = demandControlled && co2 > 800 ? 3 : 0.5;
    co2 += ((isOccupied(minutes) ? PPM_PER_PERSON_HOUR : 0) - airChanges * (co2 - OUTDOOR_PPM)) / 60;
  }
  return values;
}

const co2 = (values: readonly number[], skip?: Minutes): SeriesSpec => ({
  installation: 'living_room_environment',
  zone: 'living_room',
  metric: 'co2',
  samples: every(5, 0, DAY, (minutes) => values[minutes] ?? OUTDOOR_PPM).filter(([minutes]) => !skip?.(minutes)),
});
const presence = (isOccupied: Minutes): SeriesSpec => ({
  installation: 'living_room_environment',
  zone: 'living_room',
  metric: 'occupancy',
  samples: every(5, 0, DAY, (minutes) => (isOccupied(minutes) ? 1 : 0)),
});

function kpis(specs: readonly SeriesSpec[]) {
  const data = dataset(specs);
  const find = (metric: string) => data.series.find((series) => series.point.metric === metric);
  const co2Series = find('co2');
  const occupancy = find('occupancy');
  if (!co2Series || !occupancy) throw new Error('Faltan series');
  return ventilationKpis(data, { co2: co2Series, occupancy }, thresholds.kpi);
}

describe('KPIs de V-1a', () => {
  it('sin control, el CO₂ pasa de 1000 ppm y sigue subiendo con la zona ocupada', () => {
    const result = kpis([co2(co2Values(occupied, false)), presence(occupied)]);
    expect(result.occupiedHours).toBe(5);
    expect(result.maxPpm).toBeGreaterThan(1000);
    expect(result.p95Ppm).toBeGreaterThan(1000);
    expect(result.p95Ppm).toBeLessThanOrEqual(result.maxPpm ?? 0);
    expect(result.aboveLimitShare).toBeGreaterThan(0);
    // Solo la ocupación de la noche dura 2 h.
    expect(result.periods).toBe(1);
    expect(result.occupiedSlopePpmPerHour).toBeGreaterThan(100);
  });

  it('por demanda, se queda acotado y deja de subir', () => {
    const result = kpis([co2(co2Values(occupied, true)), presence(occupied)]);
    expect(result.maxPpm).toBeLessThan(850);
    expect(result.aboveLimitShare).toBe(0);
    expect(result.periods).toBe(1);
    expect(Math.abs(result.occupiedSlopePpmPerHour ?? Infinity)).toBeLessThan(20);
  });

  it('las ocupaciones cortas no dan pendiente, pero sí máximo', () => {
    const short: Minutes = (minutes) => minutes >= 840 && minutes < 870;
    const result = kpis([co2(co2Values(short, false)), presence(short)]);
    expect(result).toMatchObject({ occupiedHours: 0.5, periods: 0, occupiedSlopePpmPerHour: null });
    expect(result.maxPpm).toBeGreaterThan(OUTDOOR_PPM);
  });

  it('un hueco del CO₂ resta horas ocupadas', () => {
    const gap: Minutes = (minutes) => minutes >= 1260 && minutes < 1320;
    const result = kpis([co2(co2Values(occupied, false), gap), presence(occupied)]);
    expect(result.occupiedHours).toBeLessThan(5);
    expect(result.periods).toBe(1);
  });

  it('sin ocupación no hay KPIs', () => {
    expect(kpis([co2(co2Values(() => false, false)), presence(() => false)])).toEqual({
      occupiedHours: 0,
      maxPpm: null,
      p95Ppm: null,
      aboveLimitShare: null,
      periods: 0,
      occupiedSlopePpmPerHour: null,
    });
  });
});
