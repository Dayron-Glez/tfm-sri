import { describe, expect, it } from 'vitest';
import { heatingEmissionKpis } from './heating-emission.ts';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
/** De 07:00 a 24:00, en intervalos de 5 min (manana, tarde y noche). */
const USE_INTERVALS = (DAY - 7 * 60) / 5;
const wave = (minutes: number) => 1.5 * Math.sin((2 * Math.PI * minutes) / 180);

const zone = (name: string, value: (minutes: number) => number, samples = every(5, 0, DAY, value)): SeriesSpec => ({
  installation: `${name}_environment`,
  zone: name,
  metric: 'temperature',
  samples,
});
const outdoor = (value: (minutes: number) => number): SeriesSpec => ({
  installation: 'weather',
  installationType: 'weather_service',
  zone: 'exterior',
  metric: 'temperature',
  samples: every(5, 0, DAY, value),
});
const heater = (isOn: (minutes: number) => boolean): SeriesSpec => ({
  installation: 'ducted',
  installationType: 'ducted_ac',
  zone: 'living_room',
  metric: 'power',
  maxIntervalSeconds: 120,
  samples: every(1, 0, DAY, (minutes) => (isOn(minutes) ? 1500 : 2)),
});

function kpis(
  specs: readonly SeriesSpec[],
  options: { zones?: string[]; outdoor?: boolean; equipment?: boolean } = {},
) {
  const data = dataset(specs);
  return heatingEmissionKpis(
    data,
    {
      zones: (options.zones ?? ['living_room', 'kitchen']).map((name) =>
        seriesOf(data, `${name}_environment`, 'temperature'),
      ),
      outdoor: options.outdoor ? seriesOf(data, 'weather', 'temperature') : undefined,
      equipment: options.equipment ? seriesOf(data, 'ducted', 'power') : undefined,
    },
    thresholds.kpi,
  );
}

describe('KPIs de H-1a', () => {
  it('control por estancia: una diferencia estable entre zonas del mismo equipo', () => {
    const result = kpis([zone('living_room', (m) => 21 + wave(m)), zone('kitchen', (m) => 19 + wave(m))]);
    expect(result.medianDifference).toBeCloseTo(2);
    expect(result.pairs).toEqual([expect.objectContaining({ zones: ['living_room', 'kitchen'], intervals: 204 })]);
  });

  it('control central: sin diferencia y muy correlacionadas', () => {
    const result = kpis([zone('living_room', (m) => 20 + wave(m)), zone('kitchen', (m) => 20 + wave(m))]);
    expect(result.medianDifference).toBeCloseTo(0);
    expect(result.correlation).toBeCloseTo(1);
  });

  it('una subida corta de la cocina sin que actúe el equipo no cuenta como diferencia (D-17)', () => {
    const cooking = (m: number) => (m >= 14 * 60 && m < 15 * 60 ? 3 : 0);
    const result = kpis([zone('living_room', (m) => 20 + wave(m)), zone('kitchen', (m) => 20 + wave(m) + cooking(m))]);
    expect(result.medianDifference).toBeCloseTo(0);
  });

  it('sin control: las zonas siguen a la exterior', () => {
    const outside = (m: number) => 10 + 5 * Math.sin((2 * Math.PI * m) / DAY);
    const result = kpis(
      [zone('living_room', (m) => outside(m) + 6), zone('kitchen', (m) => outside(m) + 5), outdoor(outside)],
      { outdoor: true },
    );
    for (const item of result.zones) {
      expect(item.outdoorCorrelation).toBeCloseTo(1);
      expect(item.deviation).toBeGreaterThan(1);
    }
  });

  it('sin serie del equipo, solo cuentan las franjas de uso', () => {
    const nightOnly = (m: number) => (m < 7 * 60 ? 3 : 0);
    const result = kpis([
      zone('living_room', (m) => 20 + wave(m) + nightOnly(m)),
      zone('kitchen', (m) => 20 + wave(m)),
    ]);
    expect(result.useIntervals).toBe(USE_INTERVALS);
    expect(result.medianDifference).toBeCloseTo(0);
  });

  it('con la serie del equipo, «en uso» es cuando está en marcha', () => {
    const running = (m: number) => m >= 10 * 60 && m < 15 * 60;
    const specs = [
      zone('living_room', (m) => 20 + wave(m) + (running(m) ? 2 : 0)),
      zone('kitchen', (m) => 20 + wave(m)),
      heater(running),
    ];
    const withEquipment = kpis(specs, { equipment: true });
    expect(withEquipment.useIntervals).toBe(60);
    expect(withEquipment.medianDifference).toBeCloseTo(2);
    expect(kpis(specs).medianDifference).toBeCloseTo(0);
  });

  it('los huecos quedan fuera y una zona sin datos no da diferencia', () => {
    const withGap = every(5, 0, DAY, (m) => 20 + wave(m)).filter(([m]) => m < 14 * 60 || m >= 17 * 60);
    const result = kpis([zone('living_room', (m) => 20 + wave(m)), zone('kitchen', () => 0, withGap)]);
    // El hueco va de la última muestra (13:55) a la siguiente (17:00).
    expect(result.pairs[0]?.intervals).toBe(USE_INTERVALS - (17 * 60 - (14 * 60 - 5)) / 5);
    expect(result.zones[0]?.outdoorCorrelation).toBeNull();

    const empty = kpis([zone('living_room', (m) => 20 + wave(m)), zone('kitchen', () => 0, [])]);
    expect(empty.pairs[0]).toMatchObject({ intervals: 0, medianDifference: null, correlation: null });
    expect([empty.medianDifference, empty.correlation]).toEqual([null, null]);
  });

  it('con tres zonas, la mayor diferencia y la menor correlación', () => {
    const result = kpis(
      [
        zone('living_room', (m) => 20 + wave(m)),
        zone('kitchen', (m) => 20 + wave(m)),
        zone('hall', (m) => 22 - wave(m)),
      ],
      { zones: ['living_room', 'kitchen', 'hall'] },
    );
    expect(result.pairs).toHaveLength(3);
    expect(result.medianDifference).toBeCloseTo(2, 0);
    expect(result.correlation).toBeCloseTo(-1);
  });
});
