import { expectedSeries, runBackfill } from '@sri/collector';
import {
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenario,
  loadScenarioDiary,
  loadThresholds,
  type Reading,
} from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { buildDataset, seriesFromReadings, type DatasetInput } from './dataset.ts';
import type { RawSeries } from './gaps.ts';

const minute = 60_000;
const thresholds = loadThresholds().dataset;
const ingest = loadIngestSettings();

const point = (installation: string, metric: RawSeries['point']['metric'], origin: 'measured' | 'simulated') => ({
  installation,
  installationType: 'circuit_meter' as const,
  zone: 'a',
  metric,
  origin,
});

const input = (series: RawSeries[], from = 0, to = 60 * minute): DatasetInput => ({
  building: 'x',
  timeZone: 'Europe/Madrid',
  from,
  to,
  series,
  thresholds,
  ingest,
});

describe('dataset (D-75)', () => {
  it('alinea la rejilla con el paso y todas las series con el calendario', () => {
    const dataset = buildDataset(
      input(
        [{ point: point('plug', 'power', 'measured'), samples: [], maxIntervalSeconds: 60 }],
        2 * minute,
        58 * minute,
      ),
    );
    expect([dataset.from, dataset.to]).toEqual([0, 60 * minute]);
    expect(dataset.calendar).toHaveLength(12);
    expect(dataset.series[0]?.buckets).toHaveLength(12);
  });

  it('conserva el origin de cada serie', () => {
    const series = [
      { point: point('plug', 'power', 'measured'), samples: [], maxIntervalSeconds: 60 },
      { point: point('virtual', 'power', 'simulated'), samples: [], maxIntervalSeconds: 60 },
    ];
    expect(buildDataset(input(series)).series.map((item) => item.point.origin)).toEqual(['measured', 'simulated']);
  });

  it('un hueco queda sin valor y marcado con su causa; nunca se rellena', () => {
    const samples = [0, 1, 2, 3, 40, 41].map((at) => ({ ts: at * minute, value: 100, quality: 'ok' as const }));
    const heater = Array.from({ length: 60 }, (_, at) => ({ ts: at * minute, value: 5, quality: 'ok' as const }));
    const [plug] = buildDataset(
      input([
        { point: point('plug', 'power', 'measured'), samples, maxIntervalSeconds: 60 },
        { point: point('heater', 'power', 'measured'), samples: heater, maxIntervalSeconds: 60 },
      ]),
    ).series;
    const inGap = plug?.buckets.filter((bucket) => bucket.start >= 5 * minute && bucket.start < 40 * minute);
    expect(inGap?.every((bucket) => bucket.value === null && bucket.gap === 'device')).toBe(true);
    expect(plug?.buckets[0]).toMatchObject({ value: 100, gap: 'device' });
    expect(plug?.buckets.at(-1)).toMatchObject({ value: null, gap: 'device' });
  });

  it('marca los cortes de luz con el load_power del inversor (D-13)', () => {
    const load = [0, 10, 15, 30].map((at, index) => ({
      ts: at * minute,
      value: index === 1 || index === 2 ? 0 : 400,
      quality: 'ok' as const,
    }));
    const dataset = buildDataset(
      input([{ point: point('inverter', 'load_power', 'measured'), samples: load, maxIntervalSeconds: 600 }]),
    );
    expect(dataset.powerCuts).toEqual([{ from: 10 * minute, to: 30 * minute }]);
  });
});

describe('dataset de un día simulado de seville-house', async () => {
  const profile = loadProfile('seville-house');
  const maps = loadMaps();
  const from = new Date('2026-12-01T00:00:00Z');
  const to = new Date('2026-12-02T00:00:00Z');
  const readings: Reading[] = [];
  await runBackfill(
    { profile, scenario: loadScenario('basic_house'), maps, settings: ingest, from, to, stepSeconds: 5, seed: 7 },
    { reading: (reading) => readings.push(reading), raw: () => {}, flush: async () => {} },
  );
  const intervals = new Map(
    expectedSeries(profile, maps).map((series) => [
      `${series.installation.id}/${series.metric}`,
      series.maxIntervalSeconds,
    ]),
  );
  const dataset = buildDataset({
    ...input(seriesFromReadings(readings, intervals), from.getTime(), to.getTime()),
    building: profile.building,
    timeZone: profile.timezone,
    diary: loadScenarioDiary(),
  });

  it('tiene todas las series que produce el perfil, con 288 intervalos de 5 min', () => {
    expect(dataset.series).toHaveLength(expectedSeries(profile, maps).length);
    for (const series of dataset.series) expect(series.buckets).toHaveLength(288);
  });

  it('sin huecos inesperados en una simulación limpia', () => {
    expect(dataset.series.flatMap((series) => series.gaps)).toEqual([]);
  });

  it('el 1/12 cae en la referencia del diario', () => {
    expect(dataset.calendar[100]?.period?.expected).toBe('base');
  });
});
