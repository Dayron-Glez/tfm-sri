import { describe, expect, it } from 'vitest';
import { ThresholdsSchema, loadThresholds } from './thresholds.ts';

describe('config/umbrales.yaml', () => {
  const thresholds = loadThresholds();
  const band = (id: string, from: string, to: string) => ({ id, from, to });
  const parses = (
    dataset: Record<string, unknown>,
    kpi: Record<string, unknown> = {},
    rules: Record<string, unknown> = {},
    confidence: Record<string, unknown> = {},
  ) =>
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
        'L-1a': { onWatts: 2, illuminanceStepLux: 100, leftOnMinutes: 30 },
        'L-2': { daylightShare: 0.2, daylightQuantile: 0.1, artificialMinLux: 50 },
        'V-1a': { limitPpm: 1000, minOccupiedMinutes: 60 },
        solar: { sunShare: 0.2 },
        'E-4': { onWatts: 2, cycleGapMinutes: 60, toleranceMinutes: 20 },
        ...kpi,
      },
      rules: {
        'H-1a': { roomControlDegrees: 1, minUseHours: 24 },
        'MC-3': { maxDispersionMinutes: 10, minDays: 5 },
        'DE-2': { minStoppedShare: 0.8, minEvents: 5 },
        'L-1a': { maxLeftOnShare: 0.05, minEvents: 5 },
        'L-2': { maxRegulationSlope: -0.5, minLitHours: 12 },
        'V-1a': { maxSlopePpmPerHour: 20, minPeriods: 5 },
        'E-4': { minOnScheduleShare: 0.8, maxDispersionMinutes: 10, minDays: 5 },
        'E-3': { minSurplusChargeShare: 0.8, minSunlessDischargeShare: 0.7, minChargedKwh: 5 },
        ...rules,
      },
      confidence: { samples: 200, dayShare: 0.8, seed: 1, high: 0.9, medium: 0.7, ...confidence },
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

  it('las partes y los cuantiles de L-2 y la parte de sol van de 0 a 1', () => {
    const l2 = (daylightShare: number, daylightQuantile: number) => ({
      'L-2': { daylightShare, daylightQuantile, artificialMinLux: 50 },
    });
    expect(parses({}, l2(0.5, 0.5))).toBe(true);
    expect(parses({}, l2(20, 0.1))).toBe(false);
    expect(parses({}, l2(0.2, 10))).toBe(false);
    expect(parses({}, { solar: { sunShare: 1 } })).toBe(false);
  });

  it('las reglas tienen sus umbrales de nivel, con partes de 0 a 1 y mínimos enteros', () => {
    expect(thresholds.rules['H-1a'].roomControlDegrees).toBeGreaterThan(0);
    expect(parses({}, {}, { 'DE-2': { minStoppedShare: 1.5, minEvents: 5 } })).toBe(false);
    expect(parses({}, {}, { 'MC-3': { maxDispersionMinutes: 10, minDays: 2.5 } })).toBe(false);
    expect(parses({}, {}, { 'L-2': { maxRegulationSlope: 0.5, minLitHours: 12 } })).toBe(false);
  });

  it('la confianza sortea una parte de los días y sus cortes van de media a alta', () => {
    expect(thresholds.confidence).toMatchObject({ samples: 200, dayShare: 0.8, high: 0.9, medium: 0.7 });
    expect(parses({}, {}, {}, { medium: 0.95 })).toBe(false);
    expect(parses({}, {}, {}, { dayShare: 1 })).toBe(false);
  });
});
