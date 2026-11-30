import { describe, expect, it } from 'vitest';
import { windowHeatingKpis } from './window-heating.ts';
import { dataset, every, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
const WEEK = 7;
const minuteOfDay = (minutes: number) => minutes % DAY;
const between = (from: number, to: number) => (minutes: number) =>
  minuteOfDay(minutes) >= from && minuteOfDay(minutes) < to;
const SEVEN = 7 * 60;

const heater = (isOn: (minutes: number) => boolean, skip?: (minutes: number) => boolean, days = WEEK): SeriesSpec => ({
  installation: 'heater',
  installationType: 'heating_emitter',
  zone: 'bathroom',
  metric: 'power',
  maxIntervalSeconds: 120,
  samples: every(1, 0, days * DAY, (minutes) => (isOn(minutes) ? 1500 : 3)).filter(([minutes]) => !skip?.(minutes)),
});
const windowContact = (isOpen: (minutes: number) => boolean, days = WEEK): SeriesSpec => ({
  installation: 'bathroom_environment',
  zone: 'bathroom',
  metric: 'contact',
  maxIntervalSeconds: 120,
  samples: every(1, 0, days * DAY, (minutes) => (isOpen(minutes) ? 0 : 1)),
});

function kpis(specs: readonly SeriesSpec[], days = WEEK) {
  const data = dataset(specs, days);
  return windowHeatingKpis(
    data,
    {
      windows: data.series.filter((series) => series.point.metric === 'contact'),
      equipment: data.series.filter((series) => series.point.installation === 'heater'),
    },
    thresholds.kpi,
  );
}

describe('KPIs de DE-2', () => {
  it('combinado: el equipo para al poco de abrir', () => {
    const open = between(SEVEN + 20, SEVEN + 30);
    const result = kpis([heater(between(SEVEN, SEVEN + 21)), windowContact(open)]);
    expect(result).toEqual({ events: 7, stoppedShare: 1, medianResponseMinutes: 1, discarded: 0 });
  });

  it('sin combinar: sigue en marcha con la ventana abierta', () => {
    const result = kpis([heater(between(SEVEN, SEVEN + 60)), windowContact(between(SEVEN + 20, SEVEN + 30))]);
    expect(result).toEqual({ events: 7, stoppedShare: 0, medianResponseMinutes: null, discarded: 0 });
  });

  it('para, pero tarde: cuenta la mediana y no la parte a tiempo', () => {
    const result = kpis(
      [heater(between(SEVEN, SEVEN + 50), undefined, 1), windowContact(between(SEVEN + 20, SEVEN + 60), 1)],
      1,
    );
    expect(result).toEqual({ events: 1, stoppedShare: 0, medianResponseMinutes: 30, discarded: 0 });
  });

  it('un ciclo del termostato no es una parada', () => {
    const isOn = (minutes: number) => between(SEVEN, SEVEN + 60)(minutes) && minuteOfDay(minutes) !== SEVEN + 22;
    expect(kpis([heater(isOn, undefined, 1), windowContact(between(SEVEN + 20, SEVEN + 30), 1)], 1)).toMatchObject({
      events: 1,
      stoppedShare: 0,
    });
  });

  it('si arranca con la ventana ya abierta, cuenta desde que arranca', () => {
    const result = kpis(
      [heater(between(SEVEN, SEVEN + 1), undefined, 1), windowContact(between(SEVEN - 10, SEVEN + 30), 1)],
      1,
    );
    expect(result).toEqual({ events: 1, stoppedShare: 1, medianResponseMinutes: 1, discarded: 0 });
  });

  it('sin tiempo para reaccionar o sin el equipo en marcha no hay evento', () => {
    const shortOpening: SeriesSpec = {
      ...windowContact(() => false, 1),
      samples: [
        ...every(1, 0, SEVEN + 20, () => 1),
        [SEVEN + 20, 0],
        [SEVEN + 20.5, 1],
        ...every(1, SEVEN + 21, DAY, () => 1),
      ],
    };
    expect(kpis([heater(between(SEVEN, SEVEN + 60), undefined, 1), shortOpening], 1).events).toBe(0);
    expect(kpis([heater(() => false, undefined, 1), windowContact(between(SEVEN, SEVEN + 30), 1)], 1)).toEqual({
      events: 0,
      stoppedShare: null,
      medianResponseMinutes: null,
      discarded: 0,
    });
  });

  it('un hueco o un corte de luz en medio dejan la apertura sin juzgar', () => {
    const open = between(SEVEN + 15, SEVEN + 25);
    const gap = kpis(
      [heater(between(SEVEN, SEVEN + 60), between(SEVEN + 20, SEVEN + 40), 1), windowContact(open, 1)],
      1,
    );
    expect(gap).toMatchObject({ events: 0, discarded: 1 });

    const cut = between(SEVEN + 18, SEVEN + 22);
    const inverter: SeriesSpec = {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'load_power',
      maxIntervalSeconds: 60,
      samples: every(1, 0, DAY, (minutes) => (cut(minutes) ? 0 : 400)),
    };
    const powerCut = kpis([inverter, heater(between(SEVEN, SEVEN + 18), undefined, 1), windowContact(open, 1)], 1);
    expect(powerCut).toMatchObject({ events: 0, discarded: 1 });
  });

  it('sin serie del equipo no hay eventos', () => {
    const data = dataset([windowContact(between(SEVEN, SEVEN + 30), 1)], 1);
    const result = windowHeatingKpis(data, { windows: data.series, equipment: [] }, thresholds.kpi);
    expect(result.events).toBe(0);
  });
});
