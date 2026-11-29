import { describe, expect, it } from 'vitest';
import { ThresholdsSchema, loadThresholds } from './thresholds.ts';

describe('config/umbrales.yaml', () => {
  const thresholds = loadThresholds();

  it('valida, con las franjas en minutos desde medianoche', () => {
    expect(thresholds.dataset.stepMinutes).toBe(5);
    expect(thresholds.dataset.bands[0]).toEqual({ id: 'madrugada', from: 0, to: 420 });
    expect(thresholds.dataset.bands.at(-1)?.to).toBe(1440);
  });

  it('las franjas van seguidas de 00:00 a 24:00 y el paso divide la hora', () => {
    const parses = (dataset: Record<string, unknown>) =>
      ThresholdsSchema.safeParse({
        dataset: { stepMinutes: 5, powerCutBelowWatts: 10, powerCutMinSeconds: 60, ...dataset },
      }).success;
    const band = (id: string, from: string, to: string) => ({ id, from, to });
    expect(parses({ bands: [band('dia', '00:00', '24:00')] })).toBe(true);
    expect(parses({ bands: [band('a', '00:00', '12:00'), band('b', '13:00', '24:00')] })).toBe(false);
    expect(parses({ bands: [band('a', '00:00', '12:00')] })).toBe(false);
    expect(parses({ bands: [band('dia', '00:00', '24:00')], stepMinutes: 7 })).toBe(false);
  });
});
