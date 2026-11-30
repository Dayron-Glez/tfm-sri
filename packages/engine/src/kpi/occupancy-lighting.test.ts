import { describe, expect, it } from 'vitest';
import type { Metric } from '@sri/shared';
import { occupancyLightingKpis } from './occupancy-lighting.ts';
import { dataset, every, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
type Minutes = (minutes: number) => boolean;
const not =
  (skip?: Minutes) =>
  ([minutes]: readonly [number, number]) =>
    !skip?.(minutes);

const presence = (isOccupied: Minutes, skip?: Minutes): SeriesSpec => ({
  installation: 'bedroom_environment',
  zone: 'bedroom',
  metric: 'occupancy',
  maxIntervalSeconds: 120,
  samples: every(1, 0, DAY, (minutes) => (isOccupied(minutes) ? 1 : 0)).filter(not(skip)),
});

const ON_OFF: Partial<Record<Metric, [on: number, off: number]>> = {
  power: [5, 0],
  state: [1, 0],
  illuminance: [320, 20],
};
const light = (metric: Metric, isOn: Minutes, skip?: Minutes): SeriesSpec => {
  const [on, off] = ON_OFF[metric] ?? [1, 0];
  return {
    installation: metric === 'illuminance' ? 'bedroom_environment' : 'bedroom_light',
    installationType: metric === 'illuminance' ? 'environment_sensor' : 'lighting_circuit',
    zone: 'bedroom',
    metric,
    maxIntervalSeconds: 120,
    samples: every(1, 0, DAY, (minutes) => (isOn(minutes) ? on : off)).filter(not(skip)),
  };
};

/** Vacía de 8:00 a 10:00. */
const leavesAtEight: Minutes = (minutes) => minutes < 480 || minutes >= 600;

function kpis(specs: readonly SeriesSpec[]) {
  const data = dataset(specs);
  const occupancy = data.series.find((series) => series.point.metric === 'occupancy');
  if (!occupancy) throw new Error('Sin ocupación');
  return occupancyLightingKpis(
    data,
    {
      occupancy,
      light: data.series.filter((series) => series.point !== occupancy.point && series.point.metric !== 'load_power'),
    },
    thresholds.kpi,
  );
}

describe('KPIs de L-1a', () => {
  it('mide cuánto tarda en apagarse la luz y cuántas veces se queda encendida', () => {
    // Vacía de 8:00 a 10:00 (se apaga a los 5 min) y de 15:00 a 16:40 (a los 60).
    const occupied: Minutes = (minutes) => leavesAtEight(minutes) && (minutes < 900 || minutes >= 1000);
    const isOn: Minutes = (minutes) => minutes < 485 || (minutes >= 700 && minutes < 960);
    expect(kpis([presence(occupied), light('power', isOn)])).toEqual({
      source: 'power',
      events: 2,
      medianOffMinutes: 32.5,
      leftOnShare: 0.5,
      discarded: 0,
    });
  });

  it('sigue encendida al volver alguien: cuenta lo que se vio si pasa de 30 min', () => {
    const longAbsence = kpis([presence(leavesAtEight), light('power', (minutes) => minutes < 700)]);
    expect(longAbsence).toMatchObject({ events: 1, medianOffMinutes: 120, leftOnShare: 1 });
    // Diez minutos fuera: no da tiempo a juzgarla.
    const back = kpis([
      presence((minutes) => minutes < 480 || minutes >= 490),
      light('power', (minutes) => minutes < 700),
    ]);
    expect(back).toEqual({ source: 'power', events: 0, medianOffMinutes: null, leftOnShare: null, discarded: 0 });
  });

  it('apagada al salir: no es un evento', () => {
    expect(kpis([presence(leavesAtEight), light('power', (minutes) => minutes < 478)])).toMatchObject({
      events: 0,
      discarded: 0,
    });
  });

  it('manda la potencia: el relé cerrado no es luz encendida', () => {
    const result = kpis([
      presence(leavesAtEight),
      light('state', () => true),
      light('power', (minutes) => minutes < 485),
    ]);
    expect(result).toMatchObject({ source: 'power', events: 1, medianOffMinutes: 5 });
    expect(kpis([presence(leavesAtEight), light('state', (minutes) => minutes < 485)])).toMatchObject({
      source: 'state',
      medianOffMinutes: 5,
    });
  });

  it('sin circuito medido, la luz se ve en los saltos de la iluminancia', () => {
    const lamp = (minutes: number) => minutes >= 400 && minutes < 485;
    expect(kpis([presence(leavesAtEight), light('illuminance', lamp)])).toMatchObject({
      source: 'illuminance',
      events: 1,
      medianOffMinutes: 5,
    });
    // Tras un hueco no se sabe si sigue encendida.
    const afterGap = kpis([
      presence(leavesAtEight),
      light('illuminance', lamp, (minutes) => minutes >= 470 && minutes < 476),
    ]);
    expect(afterGap).toMatchObject({ events: 0, discarded: 0 });
  });

  it('la luz natural sube despacio y no enciende nada', () => {
    const daylight: SeriesSpec = {
      ...light('illuminance', () => false),
      samples: every(1, 0, DAY, (minutes) => Math.min(600, minutes)),
    };
    expect(kpis([presence(leavesAtEight), daylight])).toMatchObject({ source: 'illuminance', events: 0 });
  });

  it('descarta las ausencias con un hueco, sin ver salir a nadie o con un corte de luz', () => {
    const lightGap = kpis([
      presence(leavesAtEight),
      light(
        'power',
        (minutes) => minutes < 500,
        (minutes) => minutes >= 490 && minutes < 510,
      ),
    ]);
    expect(lightGap).toMatchObject({ events: 0, discarded: 1 });
    const presenceGap = kpis([
      presence(leavesAtEight, (minutes) => minutes >= 485 && minutes < 600),
      light('power', () => true),
    ]);
    expect(presenceGap).toMatchObject({ events: 0, discarded: 1 });
    const fromStart = kpis([presence((minutes) => minutes >= 60), light('power', (minutes) => minutes < 30)]);
    expect(fromStart).toMatchObject({ events: 0, discarded: 1 });
    const inverter: SeriesSpec = {
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'load_power',
      maxIntervalSeconds: 120,
      samples: every(1, 0, DAY, (minutes) => (minutes >= 484 && minutes < 490 ? 0 : 400)),
    };
    const powerCut = kpis([presence(leavesAtEight), light('power', (minutes) => minutes < 485), inverter]);
    expect(powerCut).toMatchObject({ events: 0, discarded: 1 });
  });

  it('sin serie de la luz no hay KPIs', () => {
    expect(kpis([presence(leavesAtEight)])).toEqual({
      source: null,
      events: 0,
      medianOffMinutes: null,
      leftOnShare: null,
      discarded: 0,
    });
  });
});
