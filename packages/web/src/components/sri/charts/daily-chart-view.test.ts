import type { DailySeries } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  coverageText,
  dailyChartGroups,
  dailyChartRows,
  isPartialDay,
  missingRanges,
  seriesGaps,
  seriesHeading,
  valueAxis,
} from './daily-chart-view.ts';

const heater: DailySeries = {
  installation: 'bathroom_f2_heater',
  metric: 'state',
  origin: 'measured',
  aggregate: 'hours_active',
  unit: 'h',
  points: [
    { date: '2026-12-07', value: 1.5, coverage: 1 },
    { date: '2026-12-08', value: 0.5, coverage: 0.7 },
    { date: '2026-12-09', value: 0.25, coverage: 0.3 },
    { date: '2026-12-10', value: null, coverage: 0 },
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
    expect(groups.map((group) => group.title)).toEqual(['Temperatura', 'Horas al día encendido']);
    expect(groups[0]!.series.map((series) => [series.key, series.name])).toEqual([
      ['series0', 'living_room_environment'],
      ['series1', 'kitchen_environment'],
    ]);
  });

  it('las series se nombran con el perfil si se le pasa', () => {
    const [group] = dailyChartGroups([temperature('living_room_environment', [17.4])], (id) => `«${id}»`);
    expect(group!.series[0]!.name).toBe('«living_room_environment»');
  });

  it('las medias van en línea y las sumas del día en columnas', () => {
    const [line] = dailyChartGroups([temperature('salon', [17.4])]);
    const [columns] = dailyChartGroups([heater]);
    expect(line).toMatchObject({
      kind: 'line',
      title: 'Temperatura',
      meta: 'media diaria · °C',
      decimals: 1,
      hoursOfDay: false,
      hasPartialDays: false,
    });
    expect(columns).toMatchObject({
      kind: 'columns',
      title: 'Horas al día encendido',
      meta: 'total del día · h',
      hoursOfDay: true,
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

  it('un día con menos de la mitad de los datos es un hueco, no un cero', () => {
    expect(dailyChartRows([heater]).map((row) => row.values[0])).toEqual([1.5, 0.5, null, null]);
    expect(dailyChartRows([heater])[2]!.coverages).toEqual([0.3]);
  });

  it('un hueco no cuenta como día incompleto', () => {
    const [group] = dailyChartGroups([{ ...heater, points: heater.points.filter((point) => point.coverage !== 0.7) }]);
    expect(group!.hasPartialDays).toBe(false);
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

describe('huecos de una serie y cobertura en la tabla', () => {
  const rows = dailyChartRows([temperature('a', [17, null, null]), temperature('b', [16, 15, null])]);

  it('marca la serie que falta un día en que otra tiene datos', () => {
    expect(seriesGaps(rows)).toEqual([{ date: '2026-12-02', seriesIndex: 0 }]);
  });

  it('con una serie, su cobertura y si el día está incompleto', () => {
    expect(coverageText(dailyChartRows([heater])[0]!, ['Calefactor'])).toBe('100 %');
    expect(coverageText(dailyChartRows([heater])[1]!, ['Calefactor'])).toBe('70 % · incompleto');
  });

  it('con varias, la de cada una', () => {
    expect(coverageText(rows[1]!, ['Salón', 'Cocina'])).toBe('Salón 0 % · Cocina 100 %');
  });
});

describe('eje de valores', () => {
  const rows = (values: (number | null)[]) =>
    values.map((value, index) => ({ date: `d${index}`, values: [value], coverages: [1] }));

  it('las columnas parten de cero, con marcas redondas', () => {
    expect(valueAxis(rows([1.5, 25.75, 2.5]), 'columns')).toEqual({
      domain: [0, 30],
      ticks: [0, 10, 20, 30],
      tickDecimals: 0,
    });
  });

  it('una línea se ajusta a su rango, con aire abajo', () => {
    expect(valueAxis(rows([16.55, 17.4, 18.76]), 'line')).toEqual({
      domain: [15, 19],
      ticks: [15, 16, 17, 18, 19],
      tickDecimals: 0,
    });
  });

  it('el aire de abajo no baja de cero si nada es negativo', () => {
    expect(valueAxis(rows([1.3, 25.9, 28.2]), 'line').domain).toEqual([0, 30]);
    expect(valueAxis(rows([-3, 4]), 'line').domain[0]).toBeLessThan(-3);
  });

  it('pasos con decimales cuando el rango es pequeño', () => {
    expect(valueAxis(rows([0.1, 0.42]), 'columns')).toMatchObject({ ticks: [0, 0.2, 0.4, 0.6], tickDecimals: 1 });
  });

  it('los decimales de las marcas salen del paso', () => {
    expect(valueAxis(rows([3.8, 9.7]), 'columns')).toEqual({
      domain: [0, 10],
      ticks: [0, 2.5, 5, 7.5, 10],
      tickDecimals: 1,
    });
  });

  it('las horas de un día van siempre de 0 a 24', () => {
    expect(valueAxis(rows([0.25, 3]), 'columns', true)).toEqual({
      domain: [0, 24],
      ticks: [0, 6, 12, 18, 24],
      tickDecimals: 0,
    });
  });

  it('sin datos, un eje vacío', () => {
    expect(valueAxis(rows([null, null]), 'line')).toEqual({ domain: [0, 1], ticks: [0, 1], tickDecimals: 0 });
  });
});

describe('cabecera de una serie', () => {
  it('la instalación arriba y el lugar debajo', () => {
    expect(seriesHeading('Contacto de la ventana · Baño, planta 2')).toEqual({
      installation: 'Contacto de la ventana',
      place: 'Baño, planta 2',
    });
  });

  it('parte por el último separador y deja el id de un nombre repetido con el lugar', () => {
    expect(seriesHeading('Sensor · techo · Salón, planta baja (salon_2)')).toEqual({
      installation: 'Sensor · techo',
      place: 'Salón, planta baja (salon_2)',
    });
  });

  it('sin lugar, todo arriba', () => {
    expect(seriesHeading('bathroom_f2_heater')).toEqual({ installation: 'bathroom_f2_heater', place: null });
  });
});
