// Estado de las series de un edificio en una ventana: cuántos datos hay, el
// último, los huecos inesperados y los ajenos (D-70) y el estado de cada fuente.
// Lo usan el informe de huecos (`pnpm gaps`) y la API del motor (sección
// «Datos» de la web).
import type { SourceState } from '@sri/connectors';
import type { IngestSettings, Maps, Metric, Origin, Profile } from '@sri/shared';
import type { Database } from './db.ts';
import { expectedSeries, externalGap, findGaps, type ExternalGap, type Gap, type StateChange } from './series.ts';

export interface SeriesStatusQuery {
  profile: Profile;
  maps: Maps;
  settings: Pick<IngestSettings, 'gapTolerance' | 'maxRecoverySeconds'>;
  /** ms */
  from: number;
  /** ms; lo que aún no ha pasado no es un hueco, así que quien llama no pasa de ahora. */
  to: number;
}

export interface SeriesStatus {
  installation: string;
  metric: Metric;
  origin: Origin;
  connector: string;
  maxIntervalSeconds: number;
  /** Un silencio más largo que esto es un hueco (intervalo máximo × tolerancia). */
  limitSeconds: number;
  samples: number;
  /** Muestras marcadas `suspect` (p. ej. por un `linkquality` bajo, D-13). */
  suspectSamples: number;
  /** El último dato hasta el final de la ventana, aunque sea anterior a ella (ms); null si no hay ninguno. */
  lastAt: number | null;
  /** Huecos inesperados. */
  gaps: Gap[];
  /** Huecos en que faltó la red del equipo y el sistema se recuperó a tiempo. */
  externalGaps: (ExternalGap & { gap: Gap })[];
  /** El estado de la fuente al final de la ventana; null si nunca ha cambiado o no hay tabla de estados. */
  sourceState: SourceState | null;
}

export interface ClassifiedGaps {
  gaps: Gap[];
  externalGaps: (ExternalGap & { gap: Gap })[];
}

/** Los huecos de una serie, separando los ajenos (D-70). Pura. */
export function classifySeriesGaps(
  timestamps: readonly number[],
  changes: readonly StateChange[],
  window: { from: number; to: number },
  limitSeconds: number,
  maxRecoverySeconds: number,
): ClassifiedGaps {
  const gaps: Gap[] = [];
  const externalGaps: (ExternalGap & { gap: Gap })[] = [];
  for (const gap of findGaps(timestamps, window.from, window.to, limitSeconds)) {
    const excused = externalGap(gap, changes, maxRecoverySeconds, window.to);
    if (excused) externalGaps.push({ gap, ...excused });
    else gaps.push(gap);
  }
  return { gaps, externalGaps };
}

export interface SeriesStatusReport {
  series: SeriesStatus[];
  /**
   * Hay tabla `source_states` (migración 002). Sin ella no se pueden separar los
   * cortes de red: todos los huecos salen como inesperados (D-70).
   */
  sourceStates: boolean;
}

/** La ventana llega cerrada: quien llama decide hasta cuándo (nunca más allá de ahora). */
export async function seriesStatus(database: Database, query: SeriesStatusQuery): Promise<SeriesStatusReport> {
  const { profile, settings, from, to } = query;
  const statesTable = await database.query<{ exists: boolean }>(
    "SELECT to_regclass('source_states') IS NOT NULL AS exists",
  );
  const hasStates = statesTable.rows[0]?.exists === true;
  const changesByInstallation = new Map<string, StateChange[]>();
  const stateChanges = async (installation: string): Promise<StateChange[]> => {
    if (!hasStates) return [];
    const cached = changesByInstallation.get(installation);
    if (cached) return cached;
    const result = await database.query<StateChange>(
      `SELECT (extract(epoch FROM ts) * 1000)::float8 AS at, state FROM source_states
       WHERE building = $1 AND installation = $2 AND ts < to_timestamp($3 / 1000.0)
       ORDER BY ts`,
      [profile.building, installation, to],
    );
    changesByInstallation.set(installation, result.rows);
    return result.rows;
  };

  const statuses: SeriesStatus[] = [];
  for (const series of expectedSeries(profile, query.maps)) {
    const pointFilter = [profile.building, series.installation.id, series.metric, series.installation.origin];
    const inWindow = await database.query<{ t: number; suspect: boolean }>(
      `SELECT (extract(epoch FROM m.ts) * 1000)::float8 AS t, m.quality = 'suspect' AS suspect
       FROM measurements m JOIN points p ON p.id = m.point_id
       WHERE p.building = $1 AND p.installation = $2 AND p.metric = $3 AND p.origin = $4
         AND m.ts >= to_timestamp($5 / 1000.0) AND m.ts < to_timestamp($6 / 1000.0)
       ORDER BY m.ts`,
      [...pointFilter, from, to],
    );
    const last = await database.query<{ t: number | null }>(
      `SELECT (extract(epoch FROM max(m.ts)) * 1000)::float8 AS t
       FROM measurements m JOIN points p ON p.id = m.point_id
       WHERE p.building = $1 AND p.installation = $2 AND p.metric = $3 AND p.origin = $4
         AND m.ts < to_timestamp($5 / 1000.0)`,
      [...pointFilter, to],
    );
    const changes = await stateChanges(series.installation.id);
    const limitSeconds = series.maxIntervalSeconds * settings.gapTolerance;
    statuses.push({
      installation: series.installation.id,
      metric: series.metric,
      origin: series.installation.origin,
      connector: series.installation.connector,
      maxIntervalSeconds: series.maxIntervalSeconds,
      limitSeconds,
      samples: inWindow.rows.length,
      suspectSamples: inWindow.rows.filter((row) => row.suspect).length,
      lastAt: last.rows[0]?.t ?? null,
      ...classifySeriesGaps(
        inWindow.rows.map((row) => row.t),
        changes,
        { from, to },
        limitSeconds,
        settings.maxRecoverySeconds,
      ),
      sourceState: changes.at(-1)?.state ?? null,
    });
  }
  return { series: statuses, sourceStates: hasStates };
}
