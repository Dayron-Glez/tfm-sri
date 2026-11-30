import { describe, expect, it } from 'vitest';
import { heatingScheduleKpis, type HeatingScheduleInput } from './heating-schedule.ts';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
const WEEK = 7;

/** Calefactor medido cada minuto durante `days` días; `isOn(día, minuto del día)`. */
const heater = (
  isOn: (day: number, minuteOfDay: number) => boolean,
  options: { days?: number; skip?: (minutes: number) => boolean; metric?: 'power' | 'state' } = {},
): SeriesSpec => ({
  installation: 'heater',
  installationType: 'heating_emitter',
  zone: 'bathroom',
  metric: options.metric ?? 'power',
  maxIntervalSeconds: 120,
  samples: every(1, 0, (options.days ?? WEEK) * DAY, (minutes) => {
    const on = isOn(Math.floor(minutes / DAY), minutes % DAY);
    return options.metric === 'state' ? Number(on) : on ? 1500 : 3;
  }).filter(([minutes]) => !options.skip?.(minutes)),
});
const between = (from: number, to: number) => (_: number, minuteOfDay: number) =>
  minuteOfDay >= from && minuteOfDay < to;

function kpis(
  specs: readonly SeriesSpec[],
  days = WEEK,
  pick: (data: ReturnType<typeof dataset>) => HeatingScheduleInput,
) {
  const data = dataset(specs, days);
  return heatingScheduleKpis(data, pick(data), thresholds.kpi);
}
const withHeater = (data: ReturnType<typeof dataset>): HeatingScheduleInput => ({
  equipment: data.series.filter((series) => series.point.installation === 'heater'),
});

describe('KPIs de MC-3', () => {
  it('programado: arranca cada día a la misma hora', () => {
    const jitter = [0, 3, -4, 5, -2, 1, 4];
    const result = kpis(
      [heater((day, minute) => minute >= 7 * 60 + (jitter[day] ?? 0) && minute < 8 * 60)],
      WEEK,
      withHeater,
    );
    expect(result).toMatchObject({ source: 'power', starts: 7, days: 7, onScheduleShare: 1 });
    expect(result.startDispersionMinutes).toBeLessThanOrEqual(5);
  });

  it('a mano: cada día a una hora distinta', () => {
    const startHour = [7, 10, 13, 16, 19, 21, 9];
    const result = kpis(
      [heater((day, minute) => minute >= (startHour[day] ?? 0) * 60 && minute < (startHour[day] ?? 0) * 60 + 30)],
      WEEK,
      withHeater,
    );
    expect(result.onScheduleShare).toBeCloseTo(1 / 7);
    expect(result.startDispersionMinutes).toBeGreaterThan(60);
  });

  it('los ciclos del termostato y una marcha poco después de parar no son arranques nuevos', () => {
    const isOn = (_: number, minute: number) =>
      (minute >= 7 * 60 && minute < 7 * 60 + 30) ||
      (minute > 7 * 60 + 30 && minute < 8 * 60) || // 1 min de ciclo del termostato
      (minute >= 8 * 60 + 10 && minute < 8 * 60 + 30); // 10 min parado
    expect(kpis([heater(isOn, { days: 1 })], 1, withHeater)).toMatchObject({ starts: 1, days: 1 });
  });

  it('no cuentan los arranques que siguen a un corte de luz (D-13)', () => {
    const cutDay = 2;
    const cut = (minutes: number) => minutes >= cutDay * DAY + 6 * 60 + 50 && minutes < cutDay * DAY + 7 * 60;
    const inverter: SeriesSpec = {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'load_power',
      maxIntervalSeconds: 60,
      samples: every(1, 0, WEEK * DAY, (minutes) => (cut(minutes) ? 0 : 400)),
    };
    // Sin luz, el enchufe tampoco informa; al volver, el calefactor arranca al minuto.
    const result = kpis(
      [
        inverter,
        heater((day, minute) => minute >= (day === cutDay ? 7 * 60 + 1 : 7 * 60) && minute < 8 * 60, { skip: cut }),
      ],
      WEEK,
      withHeater,
    );
    expect(result).toMatchObject({ starts: 6, days: 6, onScheduleShare: 1 });
    expect(result.discarded).toEqual({ afterPowerCut: 1, unknownRest: 0 });
  });

  it('tras un hueco no se sabe cuánto reposó: el arranque no cuenta', () => {
    const result = kpis(
      [heater(between(7 * 60, 8 * 60), { days: 1, skip: (minutes) => minutes >= 6 * 60 && minutes < 7 * 60 })],
      1,
      withHeater,
    );
    expect(result).toMatchObject({ starts: 0, discarded: { afterPowerCut: 0, unknownRest: 1 } });
  });

  it('sin arranques, los KPIs quedan sin valor', () => {
    const result = kpis([heater(() => false)], WEEK, withHeater);
    expect(result).toEqual({
      source: 'power',
      starts: 0,
      days: 0,
      onScheduleShare: null,
      startDispersionMinutes: null,
      discarded: { afterPowerCut: 0, unknownRest: 0 },
    });
    expect(kpis([heater(() => false)], 1, () => ({})).source).toBeNull();
  });

  it('con solo el estado del equipo, arranca cuando pasa a 1', () => {
    const result = kpis([heater(between(7 * 60, 8 * 60), { metric: 'state' })], WEEK, withHeater);
    expect(result).toMatchObject({ source: 'state', starts: 7, onScheduleShare: 1 });
  });

  it('sin serie del equipo: subidas de la temperatura interior que no explica la exterior', () => {
    const outside = (minutes: number) => 10 + 6 * Math.sin((2 * Math.PI * (minutes - 9 * 60)) / DAY);
    // Calienta 3 °C/h de 18:00 a 19:00 y luego se enfría poco a poco; por la
    // mañana la interior sube con la exterior, por el sol.
    const heating = (minutes: number) => {
      const sinceStart = (minutes % DAY) - 18 * 60;
      if (sinceStart < 0) return 0;
      return sinceStart < 60 ? (3 * sinceStart) / 60 : 3 * Math.exp(-(sinceStart - 60) / 120);
    };
    const indoor = (name: string): SeriesSpec => ({
      installation: `${name}_environment`,
      zone: name,
      metric: 'temperature',
      samples: every(5, 0, WEEK * DAY, (minutes) => 8 + 0.5 * outside(minutes) + heating(minutes)),
    });
    const specs: SeriesSpec[] = [
      indoor('living_room'),
      indoor('kitchen'),
      {
        installation: 'weather',
        installationType: 'weather_service',
        zone: 'exterior',
        metric: 'temperature',
        samples: every(5, 0, WEEK * DAY, outside),
      },
    ];
    const result = kpis(specs, WEEK, (data) => ({
      zones: ['living_room', 'kitchen'].map((name) => seriesOf(data, `${name}_environment`, 'temperature')),
      outdoor: seriesOf(data, 'weather', 'temperature'),
    }));
    expect(result).toMatchObject({ source: 'temperature', starts: WEEK, days: WEEK, onScheduleShare: 1 });

    const withoutOutdoor = kpis(specs, WEEK, (data) => ({
      zones: [seriesOf(data, 'living_room_environment', 'temperature')],
    }));
    expect(withoutOutdoor.starts).toBe(WEEK);
  });

  it('sin la temperatura de alguna zona no se mira la subida', () => {
    const specs: SeriesSpec[] = [
      { installation: 'living_room_environment', zone: 'living_room', metric: 'temperature', samples: [] },
    ];
    const result = kpis(specs, 1, (data) => ({ zones: [seriesOf(data, 'living_room_environment', 'temperature')] }));
    expect(result).toMatchObject({ source: 'temperature', starts: 0 });
  });
});
