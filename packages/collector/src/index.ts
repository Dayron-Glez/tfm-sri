// Collector: lecturas canónicas → TimescaleDB (sri_real | sri_sim), PLAN.md §8.5.
export { openDatabase, currentDatabase, type Database } from './db.ts';
export { migrate } from './migrate.ts';
