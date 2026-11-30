import { describe, expect, it } from 'vitest';
import { selfConsumptionKpis } from './self-consumption.ts';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
const minuteOfDay = (minutes: number) => minutes % DAY;

/** FV constante de 10:00 a 16:00 (`peak` W según el día) y nada de noche. */
const pvWatts =
  (peakByDay: readonly number[]) =>
  (minutes: number): number => {
    const time = minuteOfDay(minutes);
    return time >= 600 && time < 960 ? (peakByDay[Math.floor(minutes / DAY)] ?? 0) : 0;
  };

/** Lavado: 20 min calentando (2000 W) y 70 min lavando (300 W); `pauseAt` añade una pausa de 30 min. */
const washWatts =
  (starts: readonly number[], pauseAt?: number) =>
  (minutes: number): number => {
    for (const start of starts) {
      const elapsed = minutes - start;
      if (elapsed < 0 || elapsed >= 90) continue;
      if (pauseAt !== undefined && elapsed >= pauseAt && elapsed < pauseAt + 30) return 0;
      return elapsed < 20 ? 2000 : 300;
    }
    return 0;
  };

const LOAD_WATTS = 500;

function house(
  options: {
    days?: number;
    peakByDay?: readonly number[];
    washStarts?: readonly number[];
    pauseAt?: number;
    inverterDown?: readonly [number, number];
    washerDown?: readonly [number, number];
    invalidGridAt?: number;
  } = {},
) {
  const days = options.days ?? 1;
  const pv = pvWatts(options.peakByDay ?? Array.from({ length: days }, () => 2000));
  const wash = washWatts(options.washStarts ?? [], options.pauseAt);
  const outside = (range: readonly [number, number] | undefined) => (sample: readonly [number, number]) =>
    !range || sample[0] < range[0] || sample[0] >= range[1];
  const inverter = every(5, 0, days * DAY, () => 0).filter(outside(options.inverterDown));
  const specs: SeriesSpec[] = [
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
      samples: inverter.map(([minutes]) => [
        minutes,
        // Valor no válido de un registro I32 de Huawei, con el signo del mapa.
        minutes === options.invalidGridAt ? -2147483647 : LOAD_WATTS + wash(minutes) - pv(minutes),
      ]),
    },
    {
      installation: 'washer',
      installationType: 'circuit_meter',
      zone: '*',
      metric: 'power',
      samples: every(5, 0, days * DAY, wash).filter(outside(options.washerDown)),
    },
  ];
  const data = dataset(specs, days);
  return (withShiftable = true) =>
    selfConsumptionKpis(
      data,
      {
        pv: seriesOf(data, 'inverter', 'pv_power'),
        grid: seriesOf(data, 'inverter', 'grid_power'),
        shiftable: withShiftable ? [seriesOf(data, 'washer', 'power')] : undefined,
      },
      thresholds.kpi,
    );
}

describe('KPIs de E-4', () => {
  it('la tasa de autoconsumo es la FV que no se exporta; de noche no hay producción', () => {
    // 2000 W de FV durante 6 h con 500 W de consumo: se exportan 1500 W.
    const kpis = house()(false);
    expect(kpis.pvKwh).toBeCloseTo(12);
    expect(kpis.selfConsumptionRate).toBeCloseTo(0.25);
    expect(kpis.shiftableKwh).toBe(0);
    expect(kpis.shiftableSolarShare).toBeNull();
    expect(kpis).toMatchObject({ cycles: 0, days: 0, onScheduleShare: null, startDispersionMinutes: null });
  });

  it('una lectura no válida del inversor solo estropea su intervalo', () => {
    const kpis = house({ invalidGridAt: 12 * 60 })(false);
    expect(kpis.pvKwh).toBeCloseTo(12);
    // Pierde el autoconsumo de 5 min de 6 h.
    expect(kpis.selfConsumptionRate).toBeCloseTo((0.25 * 71) / 72, 3);
  });

  it('con el inversor caído no hay tasa ni horas de sol que valgan', () => {
    const kpis = house({ inverterDown: [0, DAY], washStarts: [12 * 60] })();
    expect(kpis.pvKwh).toBe(0);
    expect(kpis.selfConsumptionRate).toBeNull();
    // El lavado se ve, pero no si fue con sol.
    expect(kpis.shiftableKwh).toBe(0);
    expect(kpis.shiftableSolarShare).toBeNull();
    expect(kpis.cycles).toBe(1);
  });

  it('el consumo desplazable cuenta en horas de sol también en un día nublado, y de noche no', () => {
    // Día 1 soleado y día 2 nublado (400 W de pico), con un lavado a mediodía; día 3, lavado de noche.
    const kpis = house({
      days: 3,
      peakByDay: [2000, 400, 2000],
      washStarts: [12 * 60, DAY + 12 * 60, 2 * DAY + 21 * 60],
    })();
    const washKwh = (2000 * 20 + 300 * 70) / 60 / 1000;
    expect(kpis.shiftableKwh).toBeCloseTo(3 * washKwh);
    expect(kpis.shiftableSolarShare).toBeCloseTo(2 / 3);
  });

  it('un lavado con el inversor caído no cuenta ni dentro ni fuera de las horas de sol', () => {
    const kpis = house({
      days: 2,
      washStarts: [12 * 60, DAY + 12 * 60],
      inverterDown: [DAY + 11 * 60, DAY + 15 * 60],
    })();
    expect(kpis.shiftableKwh).toBeCloseTo((2000 * 20 + 300 * 70) / 60 / 1000);
    expect(kpis.shiftableSolarShare).toBe(1);
  });

  it('un lavado programado empieza cada día a la misma hora; uno a mano, no', () => {
    const programmed = house({
      days: 5,
      washStarts: [720, 725, 715, 730, 720].map((start, day) => day * DAY + start),
      pauseAt: 40,
    })();
    // La pausa de 30 min queda dentro del mismo ciclo.
    expect(programmed).toMatchObject({ cycles: 5, days: 5, onScheduleShare: 1 });
    expect(programmed.startDispersionMinutes).toBeLessThanOrEqual(5);

    const manual = house({
      days: 5,
      washStarts: [540, 660, 780, 900, 1020].map((start, day) => day * DAY + start),
    })();
    expect(manual).toMatchObject({ cycles: 5, days: 5, onScheduleShare: 0.2 });
    expect(manual.startDispersionMinutes).toBe(120);
  });

  it('un ciclo que sigue a un hueco del enchufe no cuenta: no se sabe cuánto reposó', () => {
    const kpis = house({ washStarts: [12 * 60], washerDown: [11 * 60, 12 * 60] })();
    expect(kpis.cycles).toBe(0);
    expect(kpis.discarded.unknownRest).toBe(1);
  });
});
