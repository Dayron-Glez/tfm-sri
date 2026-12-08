import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { UNKNOWN_LEVEL } from './rule.ts';
import { selfConsumptionRule } from './self-consumption.ts';

const DAY = 24 * 60;
const between = (minutes: number, from: number, to: number) => minutes % DAY >= from && minutes % DAY < to;
/** FV de 9:00 a 17:00. */
const pv = (minutes: number) => (between(minutes, 540, 1020) ? 2500 : 0);

/** Una lavadora que, cada día, empieza a la hora dada (en minutos) y lava hora y media. */
function evaluate(starts: readonly number[], options: { withWasher?: boolean } = {}) {
  const days = starts.length;
  const end = days * DAY;
  const washer = (minutes: number) => {
    const start = starts[Math.floor(minutes / DAY)] ?? 0;
    return between(minutes, start, start + 90) ? 500 : 0;
  };
  const specs: SeriesSpec[] = [
    {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'pv_power',
      samples: every(5, 0, end, pv),
    },
    {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'grid_power',
      samples: every(5, 0, end, (minutes) => 300 + washer(minutes) - pv(minutes)),
    },
    {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'load_power',
      samples: every(5, 0, end, (minutes) => 300 + washer(minutes)),
    },
  ];
  if (options.withWasher ?? true) {
    specs.push({
      installation: 'washing_machine',
      installationType: 'circuit_meter',
      zone: 'laundry',
      metric: 'power',
      maxIntervalSeconds: 120,
      samples: every(1, 0, end, washer),
    });
  }
  const data = dataset(specs, days);
  const byMetric = (metric: string) => data.series.filter((series) => series.point.metric === metric);
  return selfConsumptionRule.evaluate(
    data,
    [byMetric('pv_power'), byMetric('grid_power'), byMetric('load_power'), byMetric('power')],
    thresholds,
  );
}

describe('regla de E-4', () => {
  it('la lavadora empieza siempre a la misma hora: programada (1)', () => {
    const result = evaluate([720, 720, 720, 725, 720, 720]);
    expect(result.level).toBe(1);
    expect(result.evidence.map((item) => item.kpi)).toEqual([
      'días con ciclos de las cargas desplazables',
      'parte de los días a la hora habitual',
      'dispersión de la hora de inicio (min)',
      'tasa de autoconsumo',
    ]);
  });

  it('empieza a cualquier hora: sin programar (0)', () => {
    expect(evaluate([600, 840, 690, 960, 570, 780]).level).toBe(0);
  });

  it('poca dispersión pero pocos días a su hora no basta para un programa', () => {
    // 3 de 5 días a la misma hora: la dispersión mediana es 0, pero solo el 60 % va a su hora.
    const result = evaluate([720, 720, 720, 900, 1020]);
    expect(result.evidence[2]?.value).toBe(0);
    expect(result.evidence[1]?.value).toBeCloseTo(0.6);
    expect(result.level).toBe(0);
  });

  it('con ciclos en menos días que el mínimo, o sin cargas desplazables medidas, desconocido', () => {
    const fewDays = evaluate([720, 720, 720]);
    expect(fewDays.level).toBe(UNKNOWN_LEVEL);
    expect(fewDays.evidence[0]?.explanation).toContain(`Hacen falta ${thresholds.rules['E-4'].minDays}`);
    expect(fewDays.evidence[0]?.required).toBe(thresholds.rules['E-4'].minDays);
    const withoutWasher = evaluate([720, 720, 720, 720, 720, 720], { withWasher: false });
    expect(withoutWasher.level).toBe(UNKNOWN_LEVEL);
    expect(withoutWasher.evidence[0]?.kpi).toBe('cargas desplazables medidas');
  });
});
