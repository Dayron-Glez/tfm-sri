import { describe, expect, it } from 'vitest';
import { classifyGaps, findPowerCuts, type RawSeries } from './gaps.ts';
import type { Sample } from './resample.ts';

const minute = 60_000;
const window = { from: 0, to: 120 * minute };
const settings = { gapTolerance: 1.5, maxRecoverySeconds: 300 };

/** Una muestra cada `everyMinutes`, salvo en los tramos `silentMinutes` ([desde, hasta)). */
const series = (installation: string, everyMinutes: number, silentMinutes: [number, number][] = []): RawSeries => {
  const samples: Sample[] = [];
  for (let at = 0; at < 120; at += everyMinutes) {
    if (!silentMinutes.some(([from, to]) => at >= from && at < to))
      samples.push({ ts: at * minute, value: 1, quality: 'ok' });
  }
  return {
    point: { installation, installationType: 'circuit_meter', zone: 'a', metric: 'power', origin: 'measured' },
    samples,
    maxIntervalSeconds: everyMinutes * 60,
  };
};

describe('huecos y su causa (D-75)', () => {
  it('si solo calla un dispositivo, el hueco es suyo', () => {
    const [plug] = classifyGaps([series('plug', 1, [[30, 60]]), series('heater', 1)], window, settings, new Map(), []);
    expect(plug).toEqual([expect.objectContaining({ from: 29 * minute, to: 60 * minute, kind: 'device' })]);
  });

  it('si callan todas las series a la vez, es una caída general (D-13)', () => {
    const result = classifyGaps(
      [series('plug', 1, [[30, 60]]), series('heater', 1, [[30, 61]])],
      window,
      settings,
      new Map(),
      [],
    );
    expect(result.map((gaps) => gaps.map((gap) => gap.kind))).toEqual([['general'], ['general']]);
  });

  it('una serie poco frecuente no hace pasar por general el fallo de otra', () => {
    const [frequent] = classifyGaps(
      [series('plug', 1, [[30, 60]]), series('window', 40)],
      window,
      settings,
      new Map(),
      [],
    );
    expect(frequent?.map((gap) => gap.kind)).toEqual(['device']);
  });

  it('un hueco durante un corte de luz es del corte (D-13)', () => {
    const cut = [{ from: 35 * minute, to: 50 * minute }];
    const [plug] = classifyGaps([series('plug', 1, [[30, 60]]), series('heater', 1)], window, settings, new Map(), cut);
    expect(plug?.[0]?.kind).toBe('power_cut');
  });

  it('un hueco sin red del equipo y con recuperación a tiempo es ajeno (D-70)', () => {
    const changes = new Map([
      [
        'plug',
        [
          { at: 30 * minute, state: 'network-down' as const },
          { at: 58 * minute, state: 'reading' as const },
        ],
      ],
    ]);
    const [plug] = classifyGaps([series('plug', 1, [[30, 60]]), series('heater', 1)], window, settings, changes, []);
    expect(plug?.[0]?.kind).toBe('network');
  });

  it('los cortes de luz salen de load_power por debajo del umbral durante un tiempo mínimo', () => {
    const load = (at: number, watts: number): Sample => ({ ts: at * minute, value: watts, quality: 'ok' });
    const samples = [load(0, 300), load(10, 0), load(11, 2), load(20, 250), load(30, 0), load(30.5, 400), load(40, 0)];
    expect(findPowerCuts(samples, 10, 60)).toEqual([{ from: 10 * minute, to: 20 * minute }]);
  });

  it('un solo dato bajo no es un corte, aunque el siguiente llegue 5 min después (D-97)', () => {
    const load = (at: number, watts: number): Sample => ({ ts: at * minute, value: watts, quality: 'ok' });
    expect(findPowerCuts([load(0, 300), load(5, 0), load(10, 300)], 10, 60)).toEqual([]);
    expect(findPowerCuts([load(0, 300), load(5, 0), load(10, 0), load(15, 300)], 10, 60)).toEqual([
      { from: 5 * minute, to: 15 * minute },
    ]);
  });
});
