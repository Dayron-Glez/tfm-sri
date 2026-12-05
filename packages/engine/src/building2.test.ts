// Fase 4b (PLAN §10.3): el edificio 2 entra sin tocar el motor. La batería del
// simulador, con E-3 3 (carga con el excedente de la FV) y E-3 1 (a horas fijas
// desde la red), pasa por el dataset y la regla de E-3 tal cual (D-46).
import { expectedSeries, runBackfill } from '@sri/collector';
import {
  loadCatalog,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenario,
  loadThresholds,
  type Reading,
} from '@sri/shared';
import { describe, expect, it, vi } from 'vitest';
import { buildDataset, classifyServices, inferLevels, seriesFromReadings } from './index.ts';
import { storageRule } from './rules/storage.ts';

vi.setConfig({ testTimeout: 60_000 });

const profile = loadProfile('sim-building-2');
const maps = loadMaps();
const ingest = loadIngestSettings();
const thresholds = loadThresholds();
const series = expectedSeries(profile, maps);
const intervals = new Map(series.map((item) => [`${item.installation.id}/${item.metric}`, item.maxIntervalSeconds]));
const FROM = new Date('2026-12-07T00:00:00Z');
const TO = new Date('2026-12-14T00:00:00Z');

async function storageLevel(level: number) {
  const readings: Reading[] = [];
  const scenario = loadScenario('basic_house');
  await runBackfill(
    {
      profile,
      scenario: { ...scenario, levels: { ...scenario.levels, 'E-3': level } },
      maps,
      settings: ingest,
      from: FROM,
      to: TO,
      stepSeconds: 30,
      seed: 5,
    },
    { reading: (reading) => readings.push(reading), raw: () => {}, sourceState: () => {}, flush: async () => {} },
  );
  const dataset = buildDataset({
    building: profile.building,
    timeZone: profile.timezone,
    from: FROM.getTime(),
    to: TO.getTime(),
    series: seriesFromReadings(readings, intervals),
    thresholds: thresholds.dataset,
    ingest,
  });
  const applicability = classifyServices(profile, loadCatalog(), series);
  const [result] = inferLevels(dataset, applicability, thresholds, [storageRule]).results;
  return result;
}

describe('edificio 2: la batería con la regla de E-3 (D-46)', () => {
  it('con el excedente de la FV es nivel 3; a horas fijas desde la red, nivel 1', async () => {
    expect((await storageLevel(3))?.level).toBe(3);
    expect((await storageLevel(1))?.level).toBe(1);
  });
});
