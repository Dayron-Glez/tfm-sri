import { describe, expect, it } from 'vitest';
import { dataset, every, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { UNKNOWN_LEVEL } from './rule.ts';
import { storageRule } from './storage.ts';

const DAY = 24 * 60;
const LOAD_WATTS = 500;
const between = (minutes: number, from: number, to: number) => minutes % DAY >= from && minutes % DAY < to;
/** FV de 10:00 a 16:00. */
const pv = (minutes: number) => (between(minutes, 600, 960) ? 2000 : 0);

/** Carga 1000 W de `chargeFrom` a `chargeTo` y descarga 500 W de `dischargeFrom` a `dischargeTo`, cada día. */
const cycle =
  (chargeFrom: number, chargeTo: number, dischargeFrom: number, dischargeTo: number) => (minutes: number) => {
    if (between(minutes, chargeFrom, chargeTo)) return 1000;
    if (between(minutes, dischargeFrom, dischargeTo)) return -500;
    return 0;
  };
/** Carga con sol (11:00–14:00) y descarga de noche (18:00–23:00). */
const managed = cycle(660, 840, 1080, 1380);
/** Carga de la red de madrugada (1:00–4:00) y descarga con sol (12:00–15:00). */
const unmanaged = cycle(60, 240, 720, 900);

function evaluate(battery: (minutes: number) => number, days: number, production: readonly string[]) {
  const end = days * DAY;
  const specs: SeriesSpec[] = [
    {
      installation: 'battery',
      installationType: 'battery',
      zone: '*',
      metric: 'battery_soc',
      samples: every(5, 0, end, () => 50),
    },
    {
      installation: 'battery',
      installationType: 'battery',
      zone: '*',
      metric: 'battery_power',
      samples: every(5, 0, end, battery),
    },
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
      samples: every(5, 0, end, (minutes) => LOAD_WATTS + battery(minutes) - pv(minutes)),
    },
  ];
  const data = dataset(specs, days);
  const byMetric = (metric: string) => data.series.filter((series) => series.point.metric === metric);
  return storageRule.evaluate(
    data,
    [byMetric('battery_soc'), byMetric('battery_power'), production.flatMap(byMetric)],
    thresholds,
  );
}

describe('regla de E-3', () => {
  it('solo devuelve el 1 y el 3 (D-72)', () => {
    expect(storageRule.levels).toEqual([1, 3]);
  });

  it('carga con el excedente y descarga sin sol: gestionada (3)', () => {
    const result = evaluate(managed, 2, ['pv_power', 'grid_power']);
    expect(result.level).toBe(3);
    const [charged, surplus, sunless] = result.evidence.map((item) => item.value ?? NaN);
    expect(charged).toBeCloseTo(6);
    expect([surplus, sunless]).toEqual([1, 1]);
  });

  it('carga de la red y descarga con sol: solo existe (1)', () => {
    const result = evaluate(unmanaged, 2, ['pv_power', 'grid_power']);
    expect(result.level).toBe(1);
    expect(result.evidence.slice(1).map((item) => item.value)).toEqual([0, 0]);
  });

  it('decide con la serie que haya: solo la red, o solo la FV', () => {
    expect(evaluate(managed, 2, ['grid_power']).evidence.map((item) => item.kpi)).toEqual([
      'energía cargada (kWh)',
      'parte de la carga con excedente de la FV',
    ]);
    expect(evaluate(unmanaged, 2, ['grid_power']).level).toBe(1);
    expect(evaluate(managed, 2, ['pv_power']).level).toBe(3);
  });

  it('con menos energía cargada que el mínimo, o sin la red ni la FV, desconocido', () => {
    const oneDay = evaluate(managed, 1, ['pv_power', 'grid_power']);
    expect(oneDay.level).toBe(UNKNOWN_LEVEL);
    expect(oneDay.evidence[0]?.explanation).toContain('Hacen falta 5 kWh');
    expect(oneDay.evidence[0]?.required).toBe(5);
    const withoutProduction = evaluate(managed, 2, []);
    expect(withoutProduction.level).toBe(UNKNOWN_LEVEL);
    // Ya carga lo bastante: lo que falta es la red o la FV, no más días.
    expect(withoutProduction.evidence[0]?.required).toBeUndefined();
    expect(withoutProduction.evidence[0]?.explanation).toContain('Hace falta la red o la FV');
    expect(storageRule.evaluate(dataset([], 1), [[], [], []], thresholds).level).toBe(UNKNOWN_LEVEL);
  });
});
