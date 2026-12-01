// Criterio 3 de la fase 3 (D-20, D-38): los KPIs distinguen una vivienda
// manual (`basic_house`) de una automatizada (`smart_house`). Se simulan 14
// días de seville-house con cada escenario y las lecturas pasan por el
// `dataset` y los KPIs, todo en memoria: el backfill no guarda el escenario, y
// dos en `sri_sim` se pisarían. Qué KPI separa cada servicio y con qué margen
// está en D-84.
import { expectedSeries, runBackfill } from '@sri/collector';
import { loadIngestSettings, loadMaps, loadProfile, loadScenario, loadThresholds, type Reading } from '@sri/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildDataset,
  daylightLightingKpis,
  heatingEmissionKpis,
  heatingScheduleKpis,
  occupancyLightingKpis,
  selfConsumptionKpis,
  seriesFromReadings,
  ventilationKpis,
  windowHeatingKpis,
  type Dataset,
  type DatasetSeries,
} from './index.ts';

const profile = loadProfile('seville-house');
const maps = loadMaps();
const ingest = loadIngestSettings();
const thresholds = loadThresholds();
const series = expectedSeries(profile, maps);
const maxIntervals = new Map(series.map((item) => [`${item.installation.id}/${item.metric}`, item.maxIntervalSeconds]));
const FROM = new Date('2026-12-07T00:00:00Z');
const TO = new Date('2026-12-21T00:00:00Z');
// La misma para los dos escenarios: el mismo tiempo y los mismos hábitos al empezar.
const SEED = 42;
// Con un paso mayor que el intervalo más corto (el inversor, 30 s), esas series serían todo huecos.
const STEP_SECONDS = Math.min(...series.map((item) => item.maxIntervalSeconds));
/** Los KPIs de eventos no dicen nada con un par de eventos sueltos. */
const MIN_EVENTS = 5;

async function simulate(scenarioId: string): Promise<Dataset> {
  const readings: Reading[] = [];
  await runBackfill(
    {
      profile,
      scenario: loadScenario(scenarioId),
      maps,
      settings: ingest,
      from: FROM,
      to: TO,
      stepSeconds: STEP_SECONDS,
      seed: SEED,
    },
    { reading: (reading) => readings.push(reading), raw: () => {}, sourceState: () => {}, flush: async () => {} },
  );
  return buildDataset({
    building: profile.building,
    timeZone: profile.timezone,
    from: FROM.getTime(),
    to: TO.getTime(),
    series: seriesFromReadings(readings, maxIntervals),
    thresholds: thresholds.dataset,
    ingest,
  });
}

function seriesOf(dataset: Dataset, installation: string, metric: string): DatasetSeries[] {
  return dataset.series.filter((item) => item.point.installation === installation && item.point.metric === metric);
}

function oneSeries(dataset: Dataset, installation: string, metric: string): DatasetSeries {
  const [found] = seriesOf(dataset, installation, metric);
  if (!found) throw new Error(`Falta la serie ${installation}/${metric}`);
  return found;
}

const heater = (dataset: Dataset) => [
  ...seriesOf(dataset, 'bathroom_f2_heater', 'power'),
  ...seriesOf(dataset, 'bathroom_f2_heater', 'state'),
];

interface Separation {
  service: string;
  /** El KPI clave, en palabras. */
  kpi: string;
  /** Su valor y, si sale de eventos, cuántos hubo. */
  measure: (dataset: Dataset) => { value: number | null; events?: number };
  /** Entre qué valores tiene que quedar con cada escenario, ambos incluidos. */
  basic: [min: number, max: number];
  smart: [min: number, max: number];
}

const kpi = thresholds.kpi;
const SEPARATIONS: Separation[] = [
  {
    service: 'H-1a',
    kpi: 'diferencia mediana entre el salón y la cocina, que sirve el mismo equipo (°C)',
    measure: (dataset) => ({
      value: heatingEmissionKpis(
        dataset,
        {
          zones: [
            oneSeries(dataset, 'living_room_environment', 'temperature'),
            oneSeries(dataset, 'kitchen_environment', 'temperature'),
          ],
          outdoor: oneSeries(dataset, 'weather', 'temperature'),
        },
        kpi,
      ).medianDifference,
    }),
    basic: [0, 0.5],
    smart: [1, Infinity],
  },
  {
    service: 'MC-3',
    kpi: 'dispersión de la hora de encendido del calefactor del baño (min)',
    measure: (dataset) => {
      const result = heatingScheduleKpis(
        dataset,
        { equipment: heater(dataset), outdoor: oneSeries(dataset, 'weather', 'temperature') },
        kpi,
      );
      return { value: result.startDispersionMinutes, events: result.starts };
    },
    basic: [10, Infinity],
    smart: [0, 5],
  },
  {
    service: 'DE-2',
    kpi: 'parte de las aperturas de la ventana del baño en que el calefactor para',
    measure: (dataset) => {
      const result = windowHeatingKpis(
        dataset,
        { windows: seriesOf(dataset, 'bathroom_f2_environment', 'contact'), equipment: heater(dataset) },
        kpi,
      );
      return { value: result.stoppedShare, events: result.events };
    },
    basic: [0, 0.5],
    smart: [0.9, 1],
  },
  {
    service: 'V-1a',
    kpi: 'percentil 95 del CO₂ del salón ocupado (ppm)',
    measure: (dataset) => ({
      value: ventilationKpis(
        dataset,
        {
          co2: oneSeries(dataset, 'living_room_environment', 'co2'),
          occupancy: oneSeries(dataset, 'living_room_environment', 'occupancy'),
        },
        kpi,
      ).p95Ppm,
    }),
    basic: [1000, Infinity],
    smart: [0, 900],
  },
  {
    service: 'L-1a',
    kpi: 'parte de las ausencias del dormitorio P3 con la luz olvidada',
    measure: (dataset) => {
      const result = occupancyLightingKpis(
        dataset,
        {
          occupancy: oneSeries(dataset, 'bedroom_f3_environment', 'occupancy'),
          light: [...seriesOf(dataset, 'bedroom_f3_light', 'power'), ...seriesOf(dataset, 'bedroom_f3_light', 'state')],
        },
        kpi,
      );
      return { value: result.leftOnShare, events: result.events };
    },
    basic: [0.1, 1],
    smart: [0, 0.05],
  },
  {
    service: 'L-2',
    kpi: 'pendiente de la luz artificial del salón frente a la natural',
    measure: (dataset) => ({
      value: daylightLightingKpis(
        dataset,
        {
          illuminance: oneSeries(dataset, 'living_room_environment', 'illuminance'),
          outdoor: oneSeries(dataset, 'weather', 'solar_radiation'),
          occupancy: oneSeries(dataset, 'living_room_environment', 'occupancy'),
        },
        kpi,
      ).artificialSlope,
    }),
    basic: [-0.5, 0.5],
    smart: [-Infinity, -0.8],
  },
  {
    service: 'E-4',
    kpi: 'parte de los días con lavado a la hora habitual',
    measure: (dataset) => {
      const result = selfConsumptionKpis(
        dataset,
        {
          pv: oneSeries(dataset, 'inverter', 'pv_power'),
          grid: oneSeries(dataset, 'inverter', 'grid_power'),
          shiftable: seriesOf(dataset, 'washing_machine', 'power'),
        },
        kpi,
      );
      return { value: result.onScheduleShare, events: result.cycles };
    },
    basic: [0, 0.8],
    smart: [0.95, 1],
  },
];

describe('los KPIs distinguen basic_house de smart_house (14 días de seville-house)', () => {
  const datasets = new Map<string, Dataset>();

  beforeAll(async () => {
    for (const scenarioId of ['basic_house', 'smart_house']) datasets.set(scenarioId, await simulate(scenarioId));
  }, 60_000);

  it.each(SEPARATIONS)('$service: $kpi', ({ measure, basic, smart }) => {
    for (const [scenarioId, [min, max]] of [
      ['basic_house', basic],
      ['smart_house', smart],
    ] as const) {
      const { value, events } = measure(datasets.get(scenarioId)!);
      expect(value, scenarioId).not.toBeNull();
      expect(value!, scenarioId).toBeGreaterThanOrEqual(min);
      expect(value!, scenarioId).toBeLessThanOrEqual(max);
      if (events !== undefined) expect(events, `eventos de ${scenarioId}`).toBeGreaterThanOrEqual(MIN_EVENTS);
    }
  });
});
