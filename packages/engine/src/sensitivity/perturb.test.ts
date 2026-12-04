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
  it('añade ruido a las métricas continuas, proporcional a su dispersión', () => {
    const [noisy] = withNoise([temperature], 0.2, createRandom(2));
    const differences = noisy!.samples.map((item, index) => item.value - temperature.samples[index]!.value);
    const deviation = Math.sqrt(differences.reduce((total, value) => total + value ** 2, 0) / differences.length);
    // La desviación típica de un seno es 1/√2 de su amplitud (1 °C).
    expect(deviation).toBeGreaterThan(0.2 * 0.6);
    expect(deviation).toBeLessThan(0.2 * 0.8);
  });

  it('no toca las métricas de estado ni una serie constante', () => {
    const [state, constant] = withNoise([occupancy, other], 0.5, createRandom(2));
    expect(state).toEqual(occupancy);
    expect(constant!.samples.every((item) => item.value === 18)).toBe(true);
  });
});
