import type { DailySeries } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  dailyChartGroups,
  dailyChartOption,
  dailyChartRows,
  isPartialDay,
  missingRanges,
  partialDayCount,
  seriesTitle,
} from './service-view.ts';

const heater: DailySeries = {
  installation: 'bathroom_f2_heater',
  metric: 'state',
  origin: 'measured',
  aggregate: 'hours_active',
  unit: 'h',
  points: [
    { date: '2026-12-07', value: 1.5, coverage: 1 },
    { date: '2026-12-08', value: 0.5, coverage: 0.4 },
    { date: '2026-12-09', value: null, coverage: 0 },
  ],
};

const temperature = (installation: string, values: (number | null)[]): DailySeries => ({
  installation,
  metric: 'temperature',
  origin: 'simulated',
  aggregate: 'mean',
  unit: '°C',
  points: values.map((value, index) => ({ date: `2026-12-0${index + 1}`, value, coverage: value === null ? 0 : 1 })),
});

describe('grupos de gráficas por días', () => {
  it('junta las series de la misma métrica y unidad', () => {
    const groups = dailyChartGroups([
      temperature('living_room_environment', [17.4]),
      heater,
      temperature('kitchen_environment', [18]),
    ]);
    expect(groups.map((group) => group.title)).toEqual(['Temperatura', 'Encendido']);
    expect(groups[0]!.series.map((series) => [series.key, series.name])).toEqual([
      ['series0', 'living_room_environment'],
      ['series1', 'kitchen_environment'],
    ]);
  });

  it('las medias van en línea y las sumas del día en columnas', () => {
    const [line] = dailyChartGroups([temperature('salon', [17.4])]);
    const [columns] = dailyChartGroups([heater]);
    expect(line).toMatchObject({ kind: 'line', subtitle: 'media diaria (°C)', decimals: 1, hasPartialDays: false });
    expect(columns).toMatchObject({
      kind: 'columns',
      subtitle: 'horas al día encendido (h)',
      hasPartialDays: true,
      isOccupancy: false,
    });
  });

  it('la ocupación se reconoce, para recordar que solo va por días', () => {
    const [occupancy] = dailyChartGroups([{ ...heater, metric: 'occupancy' }]);
    expect(occupancy!.isOccupancy).toBe(true);
  });

  it('las cifras según la unidad', () => {
    const [power] = dailyChartGroups([{ ...heater, aggregate: 'mean', unit: 'W', metric: 'pv_power' }]);
    expect(power!.decimals).toBe(0);
  });
});

describe('filas por día', () => {
  it('una fila por día de cualquier serie, en orden, y lo que falta sin datos', () => {
    const rows = dailyChartRows([temperature('a', [17, 18]), temperature('b', [16, 15, 14])]);
    expect(rows).toEqual([
      { date: '2026-12-01', values: [17, 16], coverages: [1, 1] },
      { date: '2026-12-02', values: [18, 15], coverages: [1, 1] },
      { date: '2026-12-03', values: [null, 14], coverages: [0, 1] },
    ]);
  });

  it('un día parcial tiene datos pero menos del 90 %', () => {
    expect(isPartialDay(0.5, 0.4)).toBe(true);
    expect(isPartialDay(1.5, 1)).toBe(false);
    expect(isPartialDay(null, 0)).toBe(false);
  });
});

describe('días sin datos', () => {
  it('tramos seguidos en que ninguna serie tiene datos', () => {
    const rows = dailyChartRows([
      temperature('a', [17, null, null, 18, null, null]),
      temperature('b', [16, null, 15, null, null, null]),
    ]);
    expect(missingRanges(rows)).toEqual([
      { from: '2026-12-02', to: '2026-12-02', days: 1 },
      { from: '2026-12-05', to: '2026-12-06', days: 2 },
    ]);
  });

  it('sin huecos, ningún tramo', () => {
    expect(missingRanges(dailyChartRows([temperature('a', [17, 18])]))).toEqual([]);
  });
});

describe('gráfica por días', () => {
  it('un punto por día, con la fecha y sin hora', () => {
    const option = dailyChartOption(heater);
    expect(option.xAxis).toMatchObject({ data: ['7/12/2026', '8/12/2026', '9/12/2026'] });
  });

  it('las sumas van en barras y las medias en línea', () => {
    expect(dailyChartOption(heater).series).toMatchObject([{ type: 'bar' }]);
    expect(dailyChartOption({ ...heater, aggregate: 'mean', unit: '°C' }).series).toMatchObject([{ type: 'line' }]);
  });

  it('marca los días con pocos datos y deja vacíos los días sin datos', () => {
    const [bars] = dailyChartOption(heater).series as { data: { value: number | null; itemStyle: object }[] }[];
    expect(bars!.data[0]!.itemStyle).toEqual({});
    expect(bars!.data[1]!.itemStyle).toEqual({ opacity: 0.35 });
    expect(bars!.data[2]!.value).toBeNull();
  });

  it('cuenta los días parciales (con datos) y activa la descripción accesible', () => {
    expect(partialDayCount(heater)).toBe(1);
    expect(dailyChartOption(heater).aria).toEqual({ enabled: true });
  });

  it('el título dice la instalación y la métrica', () => {
    expect(seriesTitle(heater)).toBe('bathroom_f2_heater · state');
  });
});
