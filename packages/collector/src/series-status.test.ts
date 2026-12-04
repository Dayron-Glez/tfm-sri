import { describe, expect, it } from 'vitest';
import { classifySeriesGaps } from './series-status.ts';

const MINUTE = 60_000;

describe('classifySeriesGaps', () => {
  const window = { from: 0, to: 60 * MINUTE };

  it('separa los huecos con la red caída y recuperación a tiempo de los inesperados (D-70)', () => {
    // Datos cada minuto, salvo dos silencios: de 10 a 20 min (sin red) y de 40 a 50 min (sin causa).
    const timestamps = Array.from({ length: 61 }, (_, minute) => minute * MINUTE).filter(
      (at) => !(at > 10 * MINUTE && at < 20 * MINUTE) && !(at > 40 * MINUTE && at < 50 * MINUTE),
    );
    const changes = [
      { at: 10 * MINUTE, state: 'network-down' as const },
      { at: 19 * MINUTE, state: 'reading' as const },
    ];
    const { gaps, externalGaps } = classifySeriesGaps(timestamps, changes, window, 120, 300);
    expect(gaps.map((gap) => [gap.from / MINUTE, gap.to / MINUTE])).toEqual([[40, 50]]);
    expect(externalGaps).toHaveLength(1);
    expect(externalGaps[0]!.gap.from).toBe(10 * MINUTE);
  });

  it('una serie sin datos es un único hueco de toda la ventana', () => {
    expect(classifySeriesGaps([], [], window, 120, 300).gaps).toEqual([{ from: 0, to: 60 * MINUTE, seconds: 3600 }]);
  });
});
