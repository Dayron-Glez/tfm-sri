import type { DailySeries } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { dailyChartOption, partialDayCount, seriesTitle } from './service-view.ts';

const series: DailySeries = {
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

describe('gráfica por días', () => {
  it('un punto por día, con la fecha y sin hora', () => {
    const option = dailyChartOption(series);
    expect(option.xAxis).toMatchObject({ data: ['7/12/2026', '8/12/2026', '9/12/2026'] });
  });

  it('las sumas van en barras y las medias en línea', () => {
    expect(dailyChartOption(series).series).toMatchObject([{ type: 'bar' }]);
    expect(dailyChartOption({ ...series, aggregate: 'mean', unit: '°C' }).series).toMatchObject([{ type: 'line' }]);
  });

  it('marca los días con pocos datos y deja vacíos los días sin datos', () => {
    const [bars] = dailyChartOption(series).series as { data: { value: number | null; itemStyle: object }[] }[];
    expect(bars!.data[0]!.itemStyle).toEqual({});
    expect(bars!.data[1]!.itemStyle).toEqual({ opacity: 0.35 });
    expect(bars!.data[2]!.value).toBeNull();
  });

  it('cuenta los días parciales (con datos) y activa la descripción accesible', () => {
    expect(partialDayCount(series)).toBe(1);
    expect(dailyChartOption(series).aria).toEqual({ enabled: true });
  });

  it('el título dice la instalación y la métrica', () => {
    expect(seriesTitle(series)).toBe('bathroom_f2_heater · state');
  });
});
