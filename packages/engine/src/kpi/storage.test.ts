import { describe, expect, it } from 'vitest';
import { storageKpis } from './storage.ts';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
const LOAD_WATTS = 500;
const between = (minutes: number, from: number, to: number) => minutes % DAY >= from && minutes % DAY < to;

/** Edificio simulado con batería: FV de 10:00 a 16:00 y la red cuadrando el balance. */
function building(options: {
  peakWatts?: number;
  /** Potencia de la batería (positivo = carga) según el minuto. */
  battery: (minutes: number) => number;
  inverterDown?: boolean;
  batteryDown?: readonly [number, number];
}) {
  const pv = (minutes: number) => (between(minutes, 600, 960) ? (options.peakWatts ?? 2000) : 0);
  const inverter = options.inverterDown ? [] : every(5, 0, DAY, () => 0);
  const specs: SeriesSpec[] = [
    {
      installation: 'battery',
      installationType: 'battery',
      zone: '*',
      metric: 'battery_power',
      samples: every(5, 0, DAY, options.battery).filter(
        ([minutes]) => !options.batteryDown || minutes < options.batteryDown[0] || minutes >= options.batteryDown[1],
      ),
    },
    {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'pv_power',
      samples: inverter.map(([minutes]) => [minutes, pv(minutes)]),
    },
    {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'grid_power',
      samples: inverter.map(([minutes]) => [minutes, LOAD_WATTS + options.battery(minutes) - pv(minutes)]),
    },
  ];
  const data = dataset(specs);
  const battery = seriesOf(data, 'battery', 'battery_power');
  const pvSeries = seriesOf(data, 'inverter', 'pv_power');
  const grid = seriesOf(data, 'inverter', 'grid_power');
  return (available: { pv?: boolean; grid?: boolean } = { pv: true, grid: true }) =>
    storageKpis(
      data,
      { battery, pv: available.pv ? pvSeries : undefined, grid: available.grid ? grid : undefined },
      thresholds.kpi,
    );
}

/** Carga 1000 W de `chargeFrom` a `chargeTo` y descarga 500 W de `dischargeFrom` a `dischargeTo`. */
const cycle =
  (chargeFrom: number, chargeTo: number, dischargeFrom: number, dischargeTo: number) => (minutes: number) => {
    if (between(minutes, chargeFrom, chargeTo)) return 1000;
    if (between(minutes, dischargeFrom, dischargeTo)) return -500;
    return 0;
  };

describe('KPIs de E-3', () => {
  it('con control, carga con el excedente a mediodía y descarga de noche', () => {
    const kpis = building({ battery: cycle(660, 900, 1140, 1380) })();
    expect(kpis.chargedKwh).toBeCloseTo(4);
    expect(kpis.dischargedKwh).toBeCloseTo(2);
    expect(kpis.surplusChargeShare).toBeCloseTo(1);
    expect(kpis.sunlessDischargeShare).toBeCloseTo(1);
  });

  it('sin control, carga de la red de madrugada y descarga con sol', () => {
    const kpis = building({ battery: cycle(120, 360, 660, 900) })();
    expect(kpis.surplusChargeShare).toBeCloseTo(0);
    expect(kpis.sunlessDischargeShare).toBeCloseTo(0);
  });

  it('un día nublado, la parte de la carga que falta sale de la red; sigue habiendo horas de sol', () => {
    // 1200 W de FV: con 500 W de consumo y 1000 W de carga, se importan 300 W.
    const kpis = building({ peakWatts: 1200, battery: cycle(660, 720, 840, 900) })();
    expect(kpis.surplusChargeShare).toBeCloseTo(0.7);
    // Descarga dentro de las horas de sol del día nublado.
    expect(kpis.sunlessDischargeShare).toBeCloseTo(0);
  });

  it('con el inversor caído se sabe cuánto carga y descarga, pero no de dónde ni cuándo hay sol', () => {
    const kpis = building({ battery: cycle(660, 900, 1140, 1380), inverterDown: true })();
    expect(kpis.chargedKwh).toBeCloseTo(4);
    expect(kpis).toMatchObject({ surplusChargeShare: null, sunlessDischargeShare: null });
  });

  it('lo que hace la batería en un hueco suyo no cuenta', () => {
    // Sin muestras de 12:00 a 14:00. El intervalo de las 11:55, en que empieza
    // el silencio, tampoco se conoce: quedan 23 intervalos de 5 min cargando.
    const kpis = building({ battery: cycle(660, 900, 1140, 1380), batteryDown: [720, 840] })();
    expect(kpis.chargedKwh).toBeCloseTo((23 * 5) / 60);
    expect(kpis.surplusChargeShare).toBeCloseTo(1);
  });

  it('cada parte sale de su serie: la red dice de dónde carga y la FV cuándo hay sol', () => {
    const run = building({ battery: cycle(660, 900, 1140, 1380) });
    expect(run({ grid: true })).toMatchObject({ surplusChargeShare: 1, sunlessDischargeShare: null });
    expect(run({ pv: true })).toMatchObject({ surplusChargeShare: null, sunlessDischargeShare: 1 });
  });

  it('una batería parada no tiene partes', () => {
    const kpis = building({ battery: () => 0 })();
    expect(kpis).toEqual({ chargedKwh: 0, dischargedKwh: 0, surplusChargeShare: null, sunlessDischargeShare: null });
  });
});
