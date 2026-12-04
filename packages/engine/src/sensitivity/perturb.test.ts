import { createRandom } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { RawSeries } from '../dataset/gaps.ts';
import { withGaps, withNoise } from './perturb.ts';

const HOUR = 3_600_000;
const FROM = Date.parse('2026-12-07T00:00:00Z');
const TO = FROM + 24 * HOUR;

/** Una muestra por minuto durante un día. */
function minuteSeries(
  installation: string,
  metric: 'temperature' | 'occupancy',
  value: (minute: number) => number,
): RawSeries {
  return {
    point: { installation, installationType: 'environment_sensor', zone: 'z', metric, origin: 'simulated' },
    samples: Array.from({ length: 24 * 60 }, (_, minute) => ({
      ts: FROM + minute * 60_000,
      value: value(minute),
      quality: 'ok' as const,
    })),
    maxIntervalSeconds: 300,
  };
}

const temperature = minuteSeries('sensor', 'temperature', (minute) => 20 + Math.sin(minute / 100));
const occupancy = minuteSeries('sensor', 'occupancy', (minute) => (minute % 120 < 60 ? 1 : 0));
const other = minuteSeries('other', 'temperature', () => 18);

describe('withGaps', () => {
  it('quita la parte pedida, en tramos enteros, a cada instalación', () => {
    const result = withGaps(
      [temperature, occupancy, other],
      { share: 0.25, gapHours: 3, from: FROM, to: TO },
      createRandom(1),
    );
    for (const item of result) expect(item.samples).toHaveLength(18 * 60);
  });

  it('todas las métricas de una instalación callan a la vez', () => {
    const [first, second] = withGaps(
      [temperature, occupancy],
      { share: 0.5, gapHours: 2, from: FROM, to: TO },
      createRandom(3),
    );
    expect(first!.samples.map((item) => item.ts)).toEqual(second!.samples.map((item) => item.ts));
  });

  it('sin huecos no cambia nada, y con la misma semilla da lo mismo', () => {
    expect(withGaps([temperature], { share: 0, gapHours: 3, from: FROM, to: TO }, createRandom(1))).toEqual([
      temperature,
    ]);
    const settings = { share: 0.3, gapHours: 1, from: FROM, to: TO };
    expect(withGaps([temperature], settings, createRandom(9))).toEqual(
      withGaps([temperature], settings, createRandom(9)),
    );
  });
});

describe('withNoise', () => {
  it('añade a las métricas continuas un error proporcional a cada lectura', () => {
    const [noisy] = withNoise([other], 0.1, createRandom(2));
    const errors = noisy!.samples.map((item) => item.value / 18 - 1);
    const deviation = Math.sqrt(errors.reduce((total, value) => total + value ** 2, 0) / errors.length);
    expect(deviation).toBeGreaterThan(0.09);
    expect(deviation).toBeLessThan(0.11);
  });

  it('un 0 sigue siendo 0, y las métricas de estado no cambian', () => {
    const off = minuteSeries('heater', 'temperature', () => 0);
    const [state, zero] = withNoise([occupancy, off], 0.5, createRandom(2));
    expect(state).toEqual(occupancy);
    expect(zero!.samples.every((item) => item.value === 0)).toBe(true);
  });
});
