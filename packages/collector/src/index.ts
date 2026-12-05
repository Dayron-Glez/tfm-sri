// Collector: lecturas canónicas → TimescaleDB (sri_real | sri_sim), PLAN.md §8.5.
export { openDatabase, currentDatabase, type Database } from './db.ts';
export { migrate } from './migrate.ts';
export { MeasurementWriter, pointKey, type WriterCounts, type WriterOptions } from './writer.ts';
export {
  runBackfill,
  assertBackfillDatabase,
  BACKFILL_DATABASE,
  type BackfillOptions,
  type BackfillSink,
} from './backfill-run.ts';
export {
  expectedSeries,
  usableIntervalSeconds,
  findGaps,
  externalGap,
  networkDownInGap,
  type ExpectedSeries,
  type ExternalGap,
  type Gap,
  type NetworkDownInGap,
  type StateChange,
} from './series.ts';
export {
  classifySeriesGaps,
  seriesStatus,
  type ClassifiedGaps,
  type SeriesStatus,
  type SeriesStatusQuery,
  type SeriesStatusReport,
} from './series-status.ts';
