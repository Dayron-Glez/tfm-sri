// Series sintéticas para los tests de los KPIs: un dataset de verdad (con sus
// huecos y cortes de luz) a partir de muestras en minutos desde el inicio.
import { loadIngestSettings, loadThresholds, type InstallationType, type Metric } from '@sri/shared';
import { buildDataset, type Dataset, type DatasetSeries } from '../dataset/dataset.ts';
import type { RawSeries } from '../dataset/gaps.ts';

export const MINUTE = 60_000;
export const thresholds = loadThresholds();
const ingest = loadIngestSettings();

/** 1/12/2026 a las 00:00 en Madrid (UTC+1). */
export const START = Date.parse('2026-11-30T23:00:00Z');
export const at = (minutes: number) => START + minutes * MINUTE;

export interface SeriesSpec {
  installation: string;
  installationType?: InstallationType;
  zone: string;
  metric: Metric;
  /** Latido esperado; un silencio de más de 1,5 veces es un hueco. */
  maxIntervalSeconds?: number;
  /** [minutos desde `START`, valor] */
  samples: readonly (readonly [number, number])[];
}

export function rawSeries(spec: SeriesSpec): RawSeries {
  return {
    point: {
      installation: spec.installation,
      installationType: spec.installationType ?? 'environment_sensor',
      zone: spec.zone,
      metric: spec.metric,
      origin: 'measured',
    },
    samples: spec.samples.map(([minutes, value]) => ({ ts: at(minutes), value, quality: 'ok' as const })),
    maxIntervalSeconds: spec.maxIntervalSeconds ?? 600,
  };
}

/** Una muestra cada `everyMinutes` de `from` a `to` (sin incluirlo), con el valor que dé `value`. */
export function every(
  everyMinutes: number,
  from: number,
  to: number,
  value: (minutes: number) => number,
): [number, number][] {
  const samples: [number, number][] = [];
  for (let minutes = from; minutes < to; minutes += everyMinutes) samples.push([minutes, value(minutes)]);
  return samples;
}

export function dataset(specs: readonly SeriesSpec[], days = 1): Dataset {
  return buildDataset({
    building: 'test',
    timeZone: 'Europe/Madrid',
    from: START,
    to: at(days * 24 * 60),
    series: specs.map(rawSeries),
    thresholds: thresholds.dataset,
    ingest,
  });
}

export function seriesOf(data: Dataset, installation: string, metric: Metric): DatasetSeries {
  const found = data.series.find((item) => item.point.installation === installation && item.point.metric === metric);
  if (!found) throw new Error(`Sin serie ${installation}/${metric}`);
  return found;
}
