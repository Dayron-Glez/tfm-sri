import { describe, expect, it } from 'vitest';
import { resample, type Sample } from './resample.ts';

const minute = 60_000;
const grid = { from: 0, to: 15 * minute, stepMs: 5 * minute };
const sample = (at: number, value: number, quality: Sample['quality'] = 'ok'): Sample => ({
  ts: at * minute,
  value,
  quality,
});
const values = (buckets: { value: number | null }[]) => buckets.map((bucket) => bucket.value);

describe('remuestreo (D-75)', () => {
  it('continua: media ponderada en el tiempo, y el valor se mantiene donde no hay muestras', () => {
    const buckets = resample([sample(0, 10), sample(2, 20)], 'continuous', grid);
    expect(values(buckets)).toEqual([16, 20, 20]);
    expect(buckets.map((bucket) => bucket.samples)).toEqual([2, 0, 0]);
  });

  it('una muestra anterior a la rejilla da el valor inicial', () => {
    expect(values(resample([sample(-30, 7), sample(10, 9)], 'continuous', grid))).toEqual([7, 7, 9]);
  });

  it('estado: el último valor del intervalo', () => {
    const occupancy = [sample(0, 0), sample(1, 1), sample(4, 0), sample(6, 1)];
    expect(values(resample(occupancy, 'step', grid))).toEqual([0, 1, 1]);
  });

  it('contador: la resta entre el principio y el final del intervalo', () => {
    const buckets = resample([sample(0, 1), sample(3, 1.2), sample(7, 1.5), sample(14, 1.9)], 'counter', grid);
    expect(buckets.map((bucket) => bucket.value?.toFixed(2))).toEqual(['0.20', '0.30', '0.40']);
  });

  it('un contador que vuelve a empezar no da una energía negativa', () => {
    expect(values(resample([sample(0, 5), sample(7, 0.1)], 'counter', grid))).toEqual([0, null, 0]);
  });

  it('dentro de un hueco no se inventa nada; en parte, solo cuenta lo conocido', () => {
    const missing = [{ from: 4 * minute, to: 11 * minute }];
    const buckets = resample([sample(0, 10), sample(11, 30)], 'continuous', grid, missing);
    expect(values(buckets)).toEqual([10, null, 30]);
    // Un contador necesita los dos extremos: el de los minutos 5 y 10 cae en el hueco.
    expect(values(resample([sample(0, 1), sample(11, 2)], 'counter', grid, missing))).toEqual([null, null, null]);
  });

  it('antes de la primera muestra no hay valor', () => {
    expect(values(resample([sample(6, 3)], 'continuous', grid))).toEqual([null, 3, 3]);
  });

  it('marca el intervalo si usa una muestra suspect (D-13)', () => {
    const buckets = resample([sample(0, 1, 'suspect'), sample(5, 2)], 'continuous', grid);
    expect(buckets.map((bucket) => bucket.suspect)).toEqual([true, false, false]);
  });
});
