import { DailySeriesSchema } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { dataset, every, seriesOf } from '../kpi/test-series.ts';
import { dailySeries } from './daily.ts';

const DAY = 24 * 60;

describe('dailySeries: un valor al día, nunca por horas (D-96)', () => {
  const data = dataset(
    [
      // Temperatura: 20 °C el primer día y 22 °C el segundo.
      {
        installation: 'sensor',
        zone: 'z',
        metric: 'temperature',
        samples: every(5, 0, 2 * DAY, (m) => (m < DAY ? 20 : 22)),
      },
      // Ocupación: 3 h el primer día (de 8 a 11) y ninguna el segundo.
      {
        installation: 'sensor',
        zone: 'z',
        metric: 'occupancy',
        samples: every(5, 0, 2 * DAY, (m) => (m >= 8 * 60 && m < 11 * 60 ? 1 : 0)),
      },
      // Energía: el contador sube 0,5 kWh cada día.
      {
        installation: 'meter',
        installationType: 'circuit_meter',
        zone: 'z',
        metric: 'energy',
        samples: every(5, 0, 2 * DAY, (m) => (m / DAY) * 0.5),
      },
    ],
    2,
  );

  it('una métrica continua da la media del día', () => {
    const daily = dailySeries(data, seriesOf(data, 'sensor', 'temperature'));
    expect(daily.aggregate).toBe('mean');
    expect(daily.unit).toBe('°C');
    expect(daily.points.map((point) => point.date)).toEqual(['2026-12-01', '2026-12-02']);
    expect(daily.points[0]!.value).toBeCloseTo(20);
    expect(daily.points[1]!.value).toBeCloseTo(22);
  });

  it('una métrica de estado da las horas del día con valor 1', () => {
    const daily = dailySeries(data, seriesOf(data, 'sensor', 'occupancy'));
    expect(daily).toMatchObject({ aggregate: 'hours_active', unit: 'h' });
    expect(daily.points[0]!.value).toBeCloseTo(3);
    expect(daily.points[1]!.value).toBe(0);
  });

  it('un contador da lo que sube en el día', () => {
    const daily = dailySeries(data, seriesOf(data, 'meter', 'energy'));
    expect(daily.aggregate).toBe('daily_increase');
    expect(daily.points[0]!.value).toBeCloseTo(0.5, 2);
  });

  it('cumple el contrato: solo fechas, sin horas', () => {
    const daily = dailySeries(data, seriesOf(data, 'sensor', 'occupancy'));
    expect(() => DailySeriesSchema.parse(daily)).not.toThrow();
    for (const point of daily.points) expect(point.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('un día sin datos da null, no 0', () => {
    const gappy = dataset(
      [{ installation: 'sensor', zone: 'z', metric: 'temperature', samples: every(5, 0, DAY, () => 20) }],
      2,
    );
    expect(dailySeries(gappy, seriesOf(gappy, 'sensor', 'temperature')).points[1]!.value).toBeNull();
  });
});
