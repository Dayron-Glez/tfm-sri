// Dataset (PLAN §9.1, D-75): la entrada común de los KPIs. Una rejilla fija en
// la que cada serie tiene sus muestras, sus intervalos remuestreados y sus
// huecos con su causa, más el calendario y los cortes de luz. Todo es puro: el
// bootstrap de la fase 4 lo vuelve a usar sin consultar la base de datos.
import type { StateChange } from '@sri/collector';
import {
  METRIC_KIND,
  type DatasetThresholds,
  type DiaryEntry,
  type IngestSettings,
  type Reading,
  type Timestamp,
} from '@sri/shared';
import { calendarSlots, diaryPeriods, type CalendarSlot } from './calendar.ts';
import { classifyGaps, findPowerCuts, type GapKind, type RawSeries, type SeriesGap, type SeriesPoint } from './gaps.ts';
import { gridStarts, overlap, resample, type Bucket, type Interval, type Sample } from './resample.ts';

export interface DatasetInput {
  building: string;
  timeZone: string;
  from: Timestamp;
  to: Timestamp;
  series: readonly RawSeries[];
  /** Cambios de estado de cada fuente, por instalación (D-70). */
  stateChanges?: ReadonlyMap<string, readonly StateChange[]>;
  thresholds: DatasetThresholds;
  ingest: Pick<IngestSettings, 'gapTolerance' | 'maxRecoverySeconds'>;
  diary?: readonly DiaryEntry[];
}

export interface DatasetBucket extends Bucket {
  /** La causa del hueco que toca el intervalo, si hay alguno. */
  gap: GapKind | null;
}

export interface DatasetSeries {
  point: SeriesPoint;
  /** Las muestras originales, ordenadas: los KPIs de eventos las necesitan sin remuestrear. */
  samples: readonly Sample[];
  gaps: SeriesGap[];
  /** Alineados con `Dataset.calendar`. */
  buckets: DatasetBucket[];
}

export interface Dataset {
  building: string;
  timeZone: string;
  /** Alineados con el paso. */
  from: Timestamp;
  to: Timestamp;
  stepMinutes: number;
  calendar: CalendarSlot[];
  series: DatasetSeries[];
  /** Tramos con `load_power` ≈ 0 (D-13): MC-3 no debe tomar la vuelta de la luz como un arranque. */
  powerCuts: Interval[];
}

/**
 * La parte (0-1) de la ventana del dataset en que una serie tiene datos: lo
 * que no cae en ninguno de sus huecos, sea cual sea su causa.
 */
export function seriesCoverage(series: DatasetSeries, window: Interval): number {
  const length = window.to - window.from;
  if (length <= 0) return 0;
  const missing = series.gaps.reduce((sum, gap) => sum + overlap(gap, window), 0);
  return Math.max(0, 1 - missing / length);
}

export function buildDataset(input: DatasetInput): Dataset {
  const stepMs = input.thresholds.stepMinutes * 60_000;
  const grid = { from: Math.floor(input.from / stepMs) * stepMs, to: Math.ceil(input.to / stepMs) * stepMs, stepMs };
  const window = { from: grid.from, to: grid.to };
  const { powerCutBelowWatts, powerCutMinSeconds } = input.thresholds;
  const powerCuts = input.series
    .filter((item) => item.point.metric === 'load_power')
    .flatMap((item) => findPowerCuts(item.samples, powerCutBelowWatts, powerCutMinSeconds))
    .sort((first, second) => first.from - second.from);
  const gaps = classifyGaps(input.series, window, input.ingest, input.stateChanges ?? new Map(), powerCuts);

  return {
    building: input.building,
    timeZone: input.timeZone,
    from: grid.from,
    to: grid.to,
    stepMinutes: input.thresholds.stepMinutes,
    calendar: calendarSlots(
      gridStarts(grid),
      input.timeZone,
      input.thresholds.bands,
      diaryPeriods(input.diary ?? [], input.building),
    ),
    series: input.series.map((item, index) => {
      const seriesGaps = gaps[index] ?? [];
      const buckets = resample(item.samples, METRIC_KIND[item.point.metric], grid, seriesGaps);
      return {
        point: item.point,
        samples: [...item.samples].sort((first, second) => first.ts - second.ts),
        gaps: seriesGaps,
        buckets: buckets.map((bucket) => ({
          ...bucket,
          gap:
            seriesGaps.find((gap) => overlap(gap, { from: bucket.start, to: bucket.start + stepMs }) > 0)?.kind ?? null,
        })),
      };
    }),
    powerCuts,
  };
}

/**
 * Lecturas canónicas → una serie por instalación, métrica y origen. El intervalo
 * máximo esperado de cada una sale de `expectedSeries` (clave `instalación/métrica`).
 */
export function seriesFromReadings(
  readings: readonly Reading[],
  maxIntervalSeconds: ReadonlyMap<string, number>,
): RawSeries[] {
  const byKey = new Map<string, RawSeries & { samples: Sample[] }>();
  for (const reading of readings) {
    const key = `${reading.installation}/${reading.metric}/${reading.origin}`;
    let series = byKey.get(key);
    if (!series) {
      const interval = maxIntervalSeconds.get(`${reading.installation}/${reading.metric}`);
      if (interval === undefined) continue;
      series = {
        point: {
          installation: reading.installation,
          installationType: reading.installationType,
          zone: reading.zone,
          metric: reading.metric,
          origin: reading.origin,
        },
        samples: [],
        maxIntervalSeconds: interval,
      };
      byKey.set(key, series);
    }
    series.samples.push({ ts: Date.parse(reading.ts), value: reading.value, quality: reading.quality ?? 'ok' });
  }
  return [...byKey.values()];
}
