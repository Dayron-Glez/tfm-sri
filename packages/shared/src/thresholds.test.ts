import { describe, expect, it } from 'vitest';
import { ThresholdsSchema, loadThresholds } from './thresholds.ts';

describe('config/umbrales.yaml', () => {
  const thresholds = loadThresholds();
  const band = (id: string, from: string, to: string) => ({ id, from, to });
  const parses = (dataset: Record<string, unknown>, kpi: Record<string, unknown> = {}) =>
    ThresholdsSchema.safeParse({
      dataset: {
        stepMinutes: 5,
        powerCutBelowWatts: 10,
        powerCutMinSeconds: 60,
        bands: [band('dia', '00:00', '24:00')],
        ...dataset,
      },
      kpi: {
        equipment: { onWatts: 50, cycleOffSeconds: 120 },
        'H-1a': { useBands: ['dia'] },
        'MC-3': {
          minOffMinutes: 30,
          afterPowerCutMinutes: 10,
          toleranceMinutes: 20,
          temperatureRise: { degrees: 1, minutes: 30 },
        },
        'DE-2': { minOpenSeconds: 60, maxResponseMinutes: 10 },
        ...kpi,
      },
    }).success;

  it('valida, con las franjas en minutos desde medianoche', () => {
    expect(thresholds.dataset.stepMinutes).toBe(5);
    expect(thresholds.dataset.bands[0]).toEqual({ id: 'madrugada', from: 0, to: 420 });
    expect(thresholds.dataset.bands.at(-1)?.to).toBe(1440);
    expect(thresholds.kpi['H-1a'].useBands).toEqual(['manana', 'tarde', 'noche']);
  });

  it('las franjas van seguidas de 00:00 a 24:00 y el paso divide la hora', () => {
    expect(parses({})).toBe(true);
    expect(parses({ bands: [band('dia', '00:00', '12:00'), band('b', '13:00', '24:00')] })).toBe(false);
    expect(parses({ bands: [band('dia', '00:00', '12:00')] })).toBe(false);
    expect(parses({ stepMinutes: 7 })).toBe(false);
  });

  it('las franjas de uso de H-1a existen y la subida de MC-3 cabe en intervalos enteros', () => {
    expect(parses({}, { 'H-1a': { useBands: ['tarde'] } })).toBe(false);
    const rise = (minutes: number) => ({
      'MC-3': {
        minOffMinutes: 30,
        afterPowerCutMinutes: 10,
        toleranceMinutes: 20,
        temperatureRise: { degrees: 1, minutes },
      },
    });
    expect(parses({}, rise(25))).toBe(true);
    expect(parses({}, rise(12))).toBe(false);
  });
});
