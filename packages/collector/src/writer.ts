// Escritura por lotes: lecturas canónicas → points + measurements, y mensajes
// crudos → raw_messages. Una medida repetida (mismo punto e instante) se ignora:
// la primera no se sobrescribe nunca.
import type { RawMessage } from '@sri/connectors';
import type { Reading } from '@sri/shared';
import type { Database } from './db.ts';

/** Si la base de datos no responde, se guardan hasta tantas filas para reintentar; después, se descartan las más antiguas. */
const MAX_PENDING_ROWS = 500_000;

export interface WriterOptions {
  /** Escribe cada tantos milisegundos (además de cuando se llama a `flush`). */
  flushMilliseconds: number;
  /** Escribe antes si se acumulan tantas lecturas. */
  maxBatchRows?: number;
}

export interface WriterCounts {
  /** Medidas nuevas (las repetidas no cuentan). */
  measurements: number;
  rawMessages: number;
  /** Filas descartadas por no poder escribirlas a tiempo. */
  dropped: number;
}

export function pointKey(reading: Reading): string {
  return [reading.building, reading.zone, reading.installation, reading.metric, reading.origin].join('|');
}

export class MeasurementWriter {
  readonly counts: WriterCounts = { measurements: 0, rawMessages: 0, dropped: 0 };
  private readonly database: Database;
  private readonly options: WriterOptions;
  private readonly pointIds = new Map<string, number>();
  private pendingReadings: Reading[] = [];
  private pendingRaw: RawMessage[] = [];
  private flushChain: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastError: string | null = null;

  constructor(database: Database, options: WriterOptions) {
    this.database = database;
    this.options = options;
  }

  start(): void {
    this.timer = setInterval(() => {
      this.flush().catch((error: unknown) => {
        this.lastError = (error as Error).message;
      });
    }, this.options.flushMilliseconds);
  }

  add(reading: Reading): void {
    this.pendingReadings.push(reading);
    if (this.pendingReadings.length >= (this.options.maxBatchRows ?? Number.POSITIVE_INFINITY)) {
      this.flush().catch((error: unknown) => {
        this.lastError = (error as Error).message;
      });
    }
  }

  addRaw(message: RawMessage): void {
    this.pendingRaw.push(message);
  }

  /** Último error de escritura (la siguiente escritura lo reintenta). */
  get error(): string | null {
    return this.lastError;
  }

  /** Escribe lo pendiente; las escrituras van en serie, nunca a la vez. */
  flush(): Promise<void> {
    this.flushChain = this.flushChain.catch(() => {}).then(() => this.write());
    return this.flushChain;
  }

  async close(): Promise<void> {
    clearInterval(this.timer);
    await this.flush();
  }

  private async write(): Promise<void> {
    const readings = this.pendingReadings;
    const rawMessages = this.pendingRaw;
    this.pendingReadings = [];
    this.pendingRaw = [];
    try {
      if (readings.length > 0) this.counts.measurements += await this.insertMeasurements(readings);
      if (rawMessages.length > 0) this.counts.rawMessages += await this.insertRawMessages(rawMessages);
      this.lastError = null;
    } catch (error) {
      // Se reintenta en la siguiente escritura, sin perder el orden.
      this.pendingReadings = readings.concat(this.pendingReadings);
      this.pendingRaw = rawMessages.concat(this.pendingRaw);
      this.dropExcess();
      throw error;
    }
  }

  private dropExcess(): void {
    const excessReadings = this.pendingReadings.length - MAX_PENDING_ROWS;
    if (excessReadings > 0) this.pendingReadings.splice(0, excessReadings);
    const excessRaw = this.pendingRaw.length - MAX_PENDING_ROWS;
    if (excessRaw > 0) this.pendingRaw.splice(0, excessRaw);
    this.counts.dropped += Math.max(0, excessReadings) + Math.max(0, excessRaw);
  }

  private async insertMeasurements(readings: Reading[]): Promise<number> {
    const pointIds: number[] = [];
    for (const reading of readings) pointIds.push(await this.pointId(reading));
    const result = await this.database.query(
      `INSERT INTO measurements (ts, point_id, value, quality)
       SELECT * FROM unnest($1::timestamptz[], $2::integer[], $3::double precision[], $4::text[])
       ON CONFLICT (point_id, ts) DO NOTHING`,
      [
        readings.map((reading) => reading.ts),
        pointIds,
        readings.map((reading) => reading.value),
        readings.map((reading) => reading.quality ?? 'ok'),
      ],
    );
    return result.rowCount ?? 0;
  }

  private async insertRawMessages(messages: RawMessage[]): Promise<number> {
    const result = await this.database.query(
      `INSERT INTO raw_messages (received_at, connector, source, payload)
       SELECT * FROM unnest($1::timestamptz[], $2::text[], $3::text[], $4::jsonb[])`,
      [
        messages.map((message) => message.receivedAt),
        messages.map((message) => message.connector),
        messages.map((message) => message.source),
        messages.map((message) => JSON.stringify(message.payload)),
      ],
    );
    return result.rowCount ?? 0;
  }

  private async pointId(reading: Reading): Promise<number> {
    const key = pointKey(reading);
    const cached = this.pointIds.get(key);
    if (cached !== undefined) return cached;
    const identity = [reading.building, reading.zone, reading.installation, reading.metric, reading.origin];
    const inserted = await this.database.query<{ id: number }>(
      `INSERT INTO points (building, zone, installation, metric, origin, installation_type, unit)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (building, zone, installation, metric, origin) DO NOTHING
       RETURNING id`,
      [...identity, reading.installationType, reading.unit],
    );
    const id =
      inserted.rows[0]?.id ??
      (
        await this.database.query<{ id: number }>(
          `SELECT id FROM points
           WHERE building = $1 AND zone = $2 AND installation = $3 AND metric = $4 AND origin = $5`,
          identity,
        )
      ).rows[0]?.id;
    if (id === undefined) throw new Error(`No se pudo crear el punto ${key}`);
    this.pointIds.set(key, id);
    return id;
  }
}
