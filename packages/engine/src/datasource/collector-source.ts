// `DataSource` sobre la base de datos del collector (sri_real | sri_sim). Para
// el motor, la base de datos es un dato externo: cada fila pasa por zod en
// lugar de convertirse con un cast.
import type { Database, StateChange } from '@sri/collector';
import { SOURCE_STATES } from '@sri/connectors';
import { InstallationTypeSchema, MetricSchema, OriginSchema, QualitySchema, type Timestamp } from '@sri/shared';
import { z } from 'zod';
import { asList, type Capability } from '../capabilities.ts';
import { pointInScope, type DataSource, type PointScope, type StoredPoint, type StoredSeries } from './datasource.ts';

const PointRowsSchema = z.array(
  z.object({
    id: z.number().int(),
    zone: z.string(),
    installation: z.string(),
    installationType: InstallationTypeSchema,
    metric: MetricSchema,
    unit: z.string(),
    origin: OriginSchema,
  }),
);
const SampleRowsSchema = z.array(z.object({ ts: z.number(), value: z.number(), quality: QualitySchema }));
const StateRowsSchema = z.array(z.object({ installation: z.string(), at: z.number(), state: z.enum(SOURCE_STATES) }));

export class CollectorSource implements DataSource {
  private readonly database: Database;

  /** Quien abre la base de datos la cierra. */
  constructor(database: Database) {
    this.database = database;
  }

  async findPoints(building: string, capability: Capability, scope?: PointScope): Promise<StoredPoint[]> {
    const result = await this.database.query(
      `SELECT id, zone, installation, installation_type AS "installationType", metric, unit, origin
       FROM points
       WHERE building = $1 AND installation_type = ANY($2) AND metric = ANY($3)
       ORDER BY id`,
      [building, asList(capability.installationType), asList(capability.metric)],
    );
    return PointRowsSchema.parse(result.rows).filter((point) => pointInScope(point, capability, scope));
  }

  async getSeries(point: StoredPoint, from: Timestamp, to: Timestamp): Promise<StoredSeries> {
    const result = await this.database.query(
      `SELECT ts, value, quality FROM (
         (SELECT (extract(epoch FROM ts) * 1000)::float8 AS ts, value, quality FROM measurements
          WHERE point_id = $1 AND ts < to_timestamp($2 / 1000.0)
          ORDER BY ts DESC LIMIT 1)
         UNION ALL
         (SELECT (extract(epoch FROM ts) * 1000)::float8, value, quality FROM measurements
          WHERE point_id = $1 AND ts >= to_timestamp($2 / 1000.0) AND ts < to_timestamp($3 / 1000.0))
       ) AS samples
       ORDER BY ts`,
      [point.id, from, to],
    );
    return { point, samples: SampleRowsSchema.parse(result.rows) };
  }

  async getSourceStates(building: string, from: Timestamp, to: Timestamp): Promise<Map<string, StateChange[]>> {
    // Desde el último cambio anterior a `from`: antes del primero, el estado no se conoce.
    const result = await this.database.query(
      `SELECT installation, (extract(epoch FROM ts) * 1000)::float8 AS at, state
       FROM source_states AS change
       WHERE building = $1 AND ts < to_timestamp($3 / 1000.0)
         AND ts >= COALESCE(
           (SELECT max(ts) FROM source_states AS earlier
            WHERE earlier.building = change.building AND earlier.installation = change.installation
              AND earlier.ts <= to_timestamp($2 / 1000.0)),
           '-infinity')
       ORDER BY installation, ts`,
      [building, from, to],
    );
    const changes = new Map<string, StateChange[]>();
    for (const row of StateRowsSchema.parse(result.rows)) {
      const installationChanges = changes.get(row.installation) ?? [];
      installationChanges.push({ at: row.at, state: row.state });
      changes.set(row.installation, installationChanges);
    }
    return changes;
  }
}
