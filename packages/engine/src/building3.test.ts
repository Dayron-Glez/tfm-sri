// El piso de Madrid (sim-building-3, #249) entra en la red de demo NGSI-LD solo
// con su perfil: el simulador lo simula y el motor le saca una estimación del
// SRI sin tocar el código.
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
import { estimateSri } from './scoring/estimate.ts';

vi.setConfig({ testTimeout: 60_000 });

const profile = loadProfile('sim-building-3');
const maps = loadMaps();
const series = expectedSeries(profile, maps);
const applicability = classifyServices(profile, loadCatalog(), series);

describe('edificio 3: el piso de la red de demo (#249)', () => {
  it('aplica las reglas de lo que tiene: radiadores con enchufe, ventanas y luz con presencia', () => {
    expect(applicability.services).toHaveLength(54);
    const withRule = applicability.services
      .filter((service) => service.state === 'rule')
      .map((service) => service.serviceId);
    expect(withRule.sort()).toEqual(['DE-2', 'L-1a', 'MC-3']);
  });

  it('una semana simulada con smart_house da una estimación con puntuación', async () => {
    const ingest = loadIngestSettings();
    const thresholds = loadThresholds();
    const from = new Date('2026-12-07T00:00:00Z');
    const to = new Date('2026-12-14T00:00:00Z');
    const readings: Reading[] = [];
    await runBackfill(
      {
        profile,
        scenario: loadScenario('smart_house'),
        maps,
        settings: ingest,
        from,
        to,
        stepSeconds: 30,
        seed: 5,
      },
      { reading: (reading) => readings.push(reading), raw: () => {}, sourceState: () => {}, flush: async () => {} },
    );
    const intervals = new Map(
      series.map((item) => [`${item.installation.id}/${item.metric}`, item.maxIntervalSeconds]),
    );
    const dataset = buildDataset({
      building: profile.building,
      timeZone: profile.timezone,
      from: from.getTime(),
      to: to.getTime(),
      series: seriesFromReadings(readings, intervals),
      thresholds: thresholds.dataset,
      ingest,
    });
    const { results } = inferLevels(dataset, applicability, thresholds);
    expect(results.find((result) => result.serviceId === 'L-1a')?.level).toBe(2);
    expect(estimateSri(loadCatalog(), applicability, results).total).toBeGreaterThan(0);
  });
});
