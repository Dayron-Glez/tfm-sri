import { describe, expect, it } from 'vitest';
import type { Sample } from '../dataset/resample.ts';
import { activeRuns, equipmentRuns, equipmentSeries, isEquipmentOn } from './runs.ts';
import { MINUTE, at, dataset, every, seriesOf, thresholds } from './test-series.ts';

const samples = (points: readonly (readonly [number, number])[]): Sample[] =>
  points.map(([minutes, value]) => ({ ts: at(minutes), value, quality: 'ok' }));
const on = (value: number) => value > 50;

describe('tramos activos', () => {
  it('un tramo va del primer valor activo al primero de reposo, con el reposo de antes', () => {
    const runs = activeRuns(
      samples([
        [0, 0],
        [30, 1500],
        [40, 1500],
        [50, 0],
      ]),
      on,
      0,
      [],
    );
    expect(runs).toEqual([{ from: at(30), to: at(50), restBeforeMs: 30 * MINUTE, restAfterRun: false, ended: true }]);
  });

  it('las paradas cortas del termostato no parten la marcha', () => {
    const points = samples([
      [0, 0],
      [10, 1500],
      [20, 0],
      [21, 1500],
      [30, 0],
      [60, 1500],
      [70, 0],
    ]);
    const runs = activeRuns(points, on, 2 * MINUTE, []);
    expect(runs.map((run) => [run.from, run.to])).toEqual([
      [at(10), at(30)],
      [at(60), at(70)],
    ]);
    expect(runs[1]).toMatchObject({ restBeforeMs: 30 * MINUTE, restAfterRun: true });
    expect(activeRuns(points, on, 0, [])).toHaveLength(3);
  });

  it('si la serie empieza activa no se sabe el reposo; si acaba activa, el tramo no ha terminado', () => {
    const runs = activeRuns(
      samples([
        [0, 1500],
        [10, 0],
        [20, 1500],
        [30, 1500],
      ]),
      on,
      0,
      [],
    );
    expect(runs[0]).toMatchObject({ restBeforeMs: null, ended: true });
    expect(runs[1]).toMatchObject({ from: at(20), to: at(30), restBeforeMs: 10 * MINUTE, ended: false });
  });

  it('un hueco corta el tramo y borra lo que se sabía del reposo', () => {
    const gap = { from: at(10), to: at(40) };
    const runs = activeRuns(
      samples([
        [0, 1500],
        [10, 1500],
        [40, 0],
        [45, 1500],
        [50, 0],
      ]),
      on,
      0,
      [gap],
    );
    expect(runs[0]).toMatchObject({ from: at(0), to: at(10), ended: false });
    expect(runs[1]).toMatchObject({ from: at(45), restBeforeMs: 5 * MINUTE, restAfterRun: false });
  });
});

describe('equipo en marcha', () => {
  it('la potencia manda sobre el estado del relé', () => {
    const data = dataset([
      { installation: 'heater', zone: 'a', metric: 'state', samples: [[0, 1]] },
      { installation: 'heater', zone: 'a', metric: 'power', samples: every(5, 0, 60, () => 0) },
    ]);
    expect(equipmentSeries(data.series)?.point.metric).toBe('power');
    expect(equipmentSeries(data.series.filter((item) => item.point.metric === 'state'))?.point.metric).toBe('state');
    expect(equipmentSeries([])).toBeUndefined();
  });

  it('con potencia, por encima de onWatts; con estado, 1', () => {
    expect([isEquipmentOn('power', 50)(51), isEquipmentOn('power', 50)(50)]).toEqual([true, false]);
    expect([isEquipmentOn('state', 50)(1), isEquipmentOn('state', 50)(0)]).toEqual([true, false]);
  });

  it('usa los umbrales y los huecos de la serie', () => {
    const data = dataset([
      {
        installation: 'heater',
        installationType: 'heating_emitter',
        zone: 'a',
        metric: 'power',
        maxIntervalSeconds: 60,
        samples: every(1, 0, 120, (minutes) => (minutes >= 60 ? 1500 : 3)),
      },
    ]);
    const runs = equipmentRuns(seriesOf(data, 'heater', 'power'), thresholds.kpi.equipment);
    expect(runs).toEqual([{ from: at(60), to: at(119), restBeforeMs: 60 * MINUTE, restAfterRun: false, ended: false }]);
  });

  it('con la misma serie y los mismos umbrales no se vuelven a calcular; con otros, sí', () => {
    const data = dataset([
      {
        installation: 'heater',
        zone: 'a',
        metric: 'power',
        samples: every(1, 0, 120, (minutes) => (minutes >= 60 ? 1500 : 3)),
      },
    ]);
    const series = seriesOf(data, 'heater', 'power');
    const settings = thresholds.kpi.equipment;
    const runs = equipmentRuns(series, settings);
    expect(equipmentRuns(series, settings)).toBe(runs);
    const higher = equipmentRuns(series, { ...settings, onWatts: 2000 });
    expect(higher).toEqual([]);
    expect(equipmentRuns({ ...series }, settings)).toEqual(runs);
  });
});
