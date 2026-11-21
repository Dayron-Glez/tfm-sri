// Contrato común de los adaptadores (PLAN.md §8.3). Un adaptador lee datos en
// su protocolo nativo y entrega lecturas canónicas y los mensajes crudos tal
// como llegaron (para reprocesarlos si un mapa estaba mal, D-12).
import {
  ReadingSchema,
  type ConnectedInstallation,
  type ConnectorType,
  type IngestSettings,
  type Maps,
  type Metric,
  type Profile,
  type Quality,
  type Reading,
  METRIC_UNITS,
} from '@sri/shared';

export type Z2mInstallation = Extract<ConnectedInstallation, { connector: 'mqtt-z2m' }>;
export type ModbusInstallation = Extract<ConnectedInstallation, { connector: 'modbus-tcp' }>;
export type HttpPollInstallation = Extract<ConnectedInstallation, { connector: 'http-poll' }>;

export interface RawMessage {
  /** ISO UTC */
  receivedAt: string;
  connector: ConnectorType;
  /** Topic, `host:puerto/unidad` o URL. */
  source: string;
  payload: unknown;
}

/**
 * Estado de una fuente sondeada (D-70): lee, o está cortada porque falta su red
 * (ajeno al sistema), porque el equipo no responde con la red presente, o por
 * una causa que no se puede saber (equipo tras un router, o red nunca vista).
 */
export const SOURCE_STATES = ['reading', 'network-down', 'device-down', 'unknown-down'] as const;
export type SourceState = (typeof SOURCE_STATES)[number];

export interface SourceStateChange {
  /** ISO UTC */
  at: string;
  building: string;
  installation: string;
  connector: ConnectorType;
  state: SourceState;
}

export interface ReadingSink {
  reading(reading: Reading): void;
  raw(message: RawMessage): void;
  /** Solo se llama cuando el estado cambia. */
  sourceState?(change: SourceStateChange): void;
}

export interface ConnectorHealth {
  type: ConnectorType;
  installations: string[];
  connected: boolean;
  /** ISO UTC del último dato recibido. */
  lastReadingAt: string | null;
  readings: number;
  errors: number;
  lastError: string | null;
  /** Información propia del protocolo, p. ej. el estado del puente de Zigbee2MQTT. */
  detail?: string;
}

/** Lo que un adaptador necesita: las instalaciones del perfil que usan su protocolo. */
export interface ConnectorContext {
  profile: Profile;
  installations: ConnectedInstallation[];
  maps: Maps;
  settings: IngestSettings;
  /** Reloj inyectable para las pruebas. */
  now?: () => Date;
}

export interface Connector {
  readonly type: ConnectorType;
  /** Empieza a leer; los fallos de conexión no la rechazan: el adaptador reintenta solo. */
  start(sink: ReadingSink): Promise<void>;
  stop(): Promise<void>;
  health(): ConnectorHealth;
}

/** Lectura canónica de una instalación del perfil, validada con su esquema. */
export function canonicalReading(
  building: string,
  installation: ConnectedInstallation,
  metric: Metric,
  value: number,
  timestamp: string,
  quality: Quality = 'ok',
): Reading {
  return ReadingSchema.parse({
    ts: timestamp,
    building,
    zone: installation.zone,
    installation: installation.id,
    installationType: installation.type,
    metric,
    value,
    unit: METRIC_UNITS[metric],
    origin: installation.origin,
    quality,
  });
}

/**
 * Texto de un error para el informe de salud. Algunas librerías (modbus-serial)
 * lanzan objetos que no son `Error`, con `name`, `message` y `errno`: con
 * `String(error)` quedaban como «[object Object]» y no se sabía la causa.
 */
export function errorMessage(error: unknown): string {
  if (typeof error !== 'object' || error === null) return String(error);
  const { name, message, code, errno } = error as Record<string, unknown>;
  const text = typeof message === 'string' && message !== '' ? message : safeJson(error);
  const label = typeof name === 'string' && name !== '' && name !== 'Error' ? `${name}: ${text}` : text;
  const id = [code, errno].find((value) => typeof value === 'string' || typeof value === 'number');
  return id === undefined || text.includes(String(id)) ? label : `${label} (${String(id)})`;
}

function safeJson(value: object): string {
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/** Contadores de `health()` comunes a todos los adaptadores. */
export class HealthTracker {
  connected = false;
  private readonly type: ConnectorType;
  private readonly installationIds: string[];
  private lastReadingAt: string | null = null;
  private readings = 0;
  private errors = 0;
  private lastError: string | null = null;

  constructor(type: ConnectorType, installationIds: string[]) {
    this.type = type;
    this.installationIds = installationIds;
  }

  recordReadings(count: number, timestamp: string): void {
    if (count === 0) return;
    this.readings += count;
    this.lastReadingAt = timestamp;
  }

  recordError(error: unknown): void {
    this.errors += 1;
    this.lastError = errorMessage(error);
  }

  snapshot(detail?: string): ConnectorHealth {
    return {
      type: this.type,
      installations: this.installationIds,
      connected: this.connected,
      lastReadingAt: this.lastReadingAt,
      readings: this.readings,
      errors: this.errors,
      lastError: this.lastError,
      ...(detail === undefined ? {} : { detail }),
    };
  }
}
