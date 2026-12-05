// Importación de las exportaciones de una plataforma (FusionSolar) en las
// series de una instalación con respaldo por ficheros (D-97). Solo rellena los
// huecos de la fuente en directo: donde ya hay datos no escribe, para no mezclar
// dos fuentes en los mismos minutos (los contadores de energía de una y otra no
// tienen por qué coincidir al decimal). Reimportar no duplica nada.
import {
  fileImportReadings,
  parseExportSheet,
  type ExportSkips,
  type ExportValue,
  type ExportWorksheet,
  type RawMessage,
} from '@sri/connectors';
import {
  fileMapMetrics,
  isConnected,
  type FileMap,
  type IngestSettings,
  type Maps,
  type Metric,
  type Profile,
  type Reading,
} from '@sri/shared';
import type { Database } from './db.ts';
import { expectedSeries, type ExpectedSeries } from './series.ts';
import { MeasurementWriter } from './writer.ts';

/**
 * Las lecturas importadas que caen en un hueco de la serie: más lejos que el
 * límite de su métrica de cualquier dato ya guardado (de la fuente en directo o
 * de una importación anterior, que cae en el mismo instante). `storedByMetric`,
 * ordenado.
 */
export function gapFillingReadings(
  readings: readonly Reading[],
  storedByMetric: ReadonlyMap<Metric, readonly number[]>,
  limitByMetric: ReadonlyMap<Metric, number>,
): Reading[] {
  return readings.filter((reading) => {
    const stored = storedByMetric.get(reading.metric) ?? [];
    const limit = limitByMetric.get(reading.metric) ?? 0;
    const at = Date.parse(reading.ts);
    // `stored` va ordenado: basta mirar los dos datos que rodean el instante.
    const next = firstAtOrAfter(stored, at);
    const neighbours = [stored[next - 1], stored[next]].filter((timestamp) => timestamp !== undefined);
    return !neighbours.some((timestamp) => Math.abs(timestamp - at) < limit);
  });
}

/** El índice del primer instante `>= at` de una lista ordenada (su longitud si no hay). */
function firstAtOrAfter(sorted: readonly number[], at: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((sorted[middle] ?? Number.POSITIVE_INFINITY) < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/**
 * Lo que separa, en ms, una lectura importada de un dato guardado para que
 * cuente como hueco: lo de la fuente en directo (intervalo × tolerancia). Una
 * métrica que solo da la exportación usa el paso de la exportación: así nunca
 * se escribe junto a un dato ya guardado, y reimportar no la repite.
 */
export function importLimits(
  series: readonly ExpectedSeries[],
  installationId: string,
  map: FileMap,
  gapTolerance: number,
): Map<Metric, number> {
  const limits = new Map<Metric, number>();
  for (const metric of fileMapMetrics(map)) limits.set(metric, map.intervalSeconds * gapTolerance * 1000);
  for (const item of series) {
    if (item.installation.id === installationId && limits.has(item.metric)) {
      limits.set(item.metric, item.maxIntervalSeconds * gapTolerance * 1000);
    }
  }
  return limits;
}

export interface ExportSheet {
  /** El nombre del fichero, para los mensajes crudos. */
  name: string;
  worksheet: ExportWorksheet;
}

export interface ImportOptions {
  profile: Profile;
  maps: Maps;
  settings: Pick<IngestSettings, 'gapTolerance'>;
  installationId: string;
  sheets: readonly ExportSheet[];
  /** ISO UTC de la importación. */
  importedAt: string;
}

export interface ImportSummary {
  /** Lecturas que dan los ficheros. */
  read: number;
  /** Las que caen en huecos de la fuente en directo y se escriben. */
  written: number;
  skips: ExportSkips;
}

export async function importExports(database: Database, options: ImportOptions): Promise<ImportSummary> {
  const { profile, maps } = options;
  const installation = profile.installations.find((item) => item.id === options.installationId);
  if (!installation || !isConnected(installation)) {
    throw new Error(`${options.installationId}: no es una instalación conectada de ${profile.building}`);
  }
  const map = installation.fileBackup && maps.fileById.get(installation.fileBackup.map);
  if (!map) throw new Error(`${installation.id}: no tiene respaldo por ficheros (fileBackup) con un mapa que exista`);

  const values: ExportValue[] = [];
  const raw: RawMessage[] = [];
  const skips: ExportSkips = { missing: 0, italic: 0, invalid: 0, rows: 0 };
  for (const sheet of options.sheets) {
    const parsed = parseExportSheet({
      map,
      worksheet: sheet.worksheet,
      timeZone: profile.timezone,
      sourceName: sheet.name,
      importedAt: options.importedAt,
    });
    // Sin «push(...lista)»: con meses de exportaciones, el spread desborda la pila.
    for (const value of parsed.values) values.push(value);
    for (const message of parsed.raw) raw.push(message);
    for (const key of Object.keys(skips) as (keyof ExportSkips)[]) skips[key] += parsed.skips[key];
  }
  const readings = fileImportReadings({ building: profile.building, installation, map, values });
  if (readings.length === 0) return { read: 0, written: 0, skips };

  const limitByMetric = importLimits(
    expectedSeries(profile, maps),
    installation.id,
    map,
    options.settings.gapTolerance,
  );
  // Van en orden de instante (fileImportReadings).
  const first = Date.parse(readings[0]?.ts ?? '');
  const last = Date.parse(readings.at(-1)?.ts ?? '');
  const margin = Math.max(0, ...limitByMetric.values());
  const stored = await storedTimestamps(database, {
    building: profile.building,
    installation: installation.id,
    origin: installation.origin,
    from: first - margin,
    to: last + margin,
  });
  const filling = gapFillingReadings(readings, stored, limitByMetric);

  // Medidas y mensajes crudos, juntos o nada: si fallara a medias, reimportar ya
  // no recuperaría los crudos de las medidas escritas.
  const client = await database.connect();
  const writer = new MeasurementWriter(client, { flushMilliseconds: 60_000 });
  try {
    await client.query('BEGIN');
    for (const reading of filling) writer.add(reading);
    // El mensaje crudo de cada fila que aporta algo (una derivada, las filas de
    // sus sumandos): reimportar no lo repite, porque ya no aporta nada.
    const used = usedSources(filling, values, map.derived);
    for (const message of raw) if (used.has(message.source)) writer.addRaw(message);
    await writer.flush();
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { read: readings.length, written: writer.counts.measurements, skips };
}

async function storedTimestamps(
  database: Database,
  query: { building: string; installation: string; origin: string; from: number; to: number },
): Promise<Map<Metric, number[]>> {
  const result = await database.query<{ metric: Metric; t: number }>(
    `SELECT p.metric, (extract(epoch FROM m.ts) * 1000)::float8 AS t
     FROM measurements m JOIN points p ON p.id = m.point_id
     WHERE p.building = $1 AND p.installation = $2 AND p.origin = $3
       AND m.ts >= to_timestamp($4 / 1000.0) AND m.ts <= to_timestamp($5 / 1000.0)
     ORDER BY m.ts`,
    [query.building, query.installation, query.origin, query.from, query.to],
  );
  const byMetric = new Map<Metric, number[]>();
  for (const row of result.rows) {
    const list = byMetric.get(row.metric);
    if (list) list.push(row.t);
    else byMetric.set(row.metric, [row.t]);
  }
  return byMetric;
}

/** Las filas (`fichero#fila`) de las que salen las lecturas que se escriben. */
function usedSources(
  written: readonly Reading[],
  values: readonly ExportValue[],
  derived: readonly { metric: Metric; sumOf: readonly Metric[] }[],
): Set<string> {
  const sourcesByValue = new Map<string, string[]>();
  for (const value of values) {
    const key = `${value.ts}|${value.metric}`;
    const list = sourcesByValue.get(key);
    if (list) list.push(value.source);
    else sourcesByValue.set(key, [value.source]);
  }
  const used = new Set<string>();
  for (const reading of written) {
    const parts = derived.find((item) => item.metric === reading.metric)?.sumOf ?? [reading.metric];
    for (const part of parts) for (const source of sourcesByValue.get(`${reading.ts}|${part}`) ?? []) used.add(source);
  }
  return used;
}
