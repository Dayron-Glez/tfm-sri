import { loadIngestSettings, loadMaps, loadProfile, loadScenario, type Reading } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { assertBackfillDatabase, runBackfill } from './backfill-run.ts';
import { expectedSeries, findGaps } from './series.ts';

const profile = loadProfile('seville-house');
const maps = loadMaps();
const settings = loadIngestSettings();
const from = new Date('2026-12-01T00:00:00Z');
const to = new Date('2026-12-02T00:00:00Z');

async function oneDay(seed?: number): Promise<Reading[]> {
  const readings: Reading[] = [];
  await runBackfill(
    {
      profile,
      scenario: loadScenario('basic_house'),
      maps,
      settings,
      from,
      to,
      stepSeconds: 5,
      ...(seed ? { seed } : {}),
    },
    { reading: (reading) => readings.push(reading), raw: () => {}, flush: async () => {} },
  );
  return readings;
}

describe('findGaps', () => {
  const minute = 60_000;
  it('cuenta el principio y el final de la ventana', () => {
    expect(findGaps([10 * minute, 12 * minute], 0, 30 * minute, 300)).toEqual([
      { from: 0, to: 10 * minute, seconds: 600 },
      { from: 12 * minute, to: 30 * minute, seconds: 1080 },
    ]);
  });

  it('una serie sin datos es un único hueco', () => {
    expect(findGaps([], 0, 10 * minute, 60)).toHaveLength(1);
  });
});

describe('backfill de un día de la vivienda', async () => {
  const readings = await oneDay();

  it('produce todas las series esperadas, con el origin del perfil', () => {
    for (const series of expectedSeries(profile, maps)) {
      const ofSeries = readings.filter(
        (reading) => reading.installation === series.installation.id && reading.metric === series.metric,
      );
      expect(ofSeries.length, `${series.installation.id}/${series.metric}`).toBeGreaterThan(0);
      expect(ofSeries.every((reading) => reading.origin === series.installation.origin)).toBe(true);
    }
  });

  it('no deja huecos mayores que el latido o el sondeo × la tolerancia', () => {
    for (const series of expectedSeries(profile, maps)) {
      const timestamps = readings
        .filter((reading) => reading.installation === series.installation.id && reading.metric === series.metric)
        .map((reading) => Date.parse(reading.ts));
      const gaps = findGaps(
        timestamps,
        from.getTime(),
        to.getTime(),
        series.maxIntervalSeconds * settings.gapTolerance,
      );
      expect(gaps, `${series.installation.id}/${series.metric}`).toEqual([]);
    }
  });

  it('el tiempo exterior llega a horas de 15 min, como de la API', () => {
    const weather = readings.filter((reading) => reading.installation === 'weather');
    expect(
      weather.every((reading) => reading.ts.endsWith(':00:00.000Z') || /:(15|30|45):00\.000Z$/.test(reading.ts)),
    ).toBe(true);
  });

  it('es reproducible con la misma semilla', async () => {
    const again = await oneDay();
    expect(again.length).toBe(readings.length);
    expect(again.slice(0, 50)).toEqual(readings.slice(0, 50));
  });
});

describe('salvaguarda del backfill (D-11)', () => {
  it('solo escribe en sri_sim', () => {
    expect(() => assertBackfillDatabase('sri_real')).toThrow(/sri_sim/);
    expect(() => assertBackfillDatabase('sri_sim')).not.toThrow();
  });
});
