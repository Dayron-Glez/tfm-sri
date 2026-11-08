// Collector: lecturas canónicas → TimescaleDB (sri_real | sri_sim), PLAN.md §8.5.
export { openDatabase, currentDatabase, type Database } from './db.ts';
export { migrate } from './migrate.ts';
export { MeasurementWriter, pointKey, type WriterCounts, type WriterOptions } from './writer.ts';
