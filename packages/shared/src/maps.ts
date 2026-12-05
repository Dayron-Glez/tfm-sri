// Mapas de campos (Zigbee2MQTT) y registros (Modbus) en `config/mapas/`. El
// adaptador los lee en un sentido y el simulador en el otro (D-37).
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';
import { METRIC_UNITS, MetricSchema, type Metric } from './model.ts';

const MAPS_DIR = join(CONFIG_DIR, 'mapas');

const MapSourceSchema = z
  .object({
    reference: z.string().min(1),
    verified: z.boolean(),
  })
  .strict();

// ─── Zigbee2MQTT ────────────────────────────────────────────────────────────

const Z2mNumberField = z
  .object({
    field: z.string().min(1),
    metric: MetricSchema,
    kind: z.literal('number'),
    /** canónico = nativo × scale */
    scale: z.number().positive().default(1),
  })
  .strict();

const Z2mBooleanField = z
  .object({
    field: z.string().min(1),
    metric: MetricSchema,
    kind: z.literal('boolean'),
  })
  .strict();

const Z2mEnumField = z
  .object({
    field: z.string().min(1),
    metric: MetricSchema,
    kind: z.literal('enum'),
    values: z.record(z.string(), z.number()),
  })
  .strict();

/** Campo que no se traduce a canónico (queda en raw_messages); el simulador publica `example`. */
const Z2mUnmappedField = z
  .object({
    field: z.string().min(1),
    metric: z.null(),
    unit: z.string().optional(),
    example: z.union([z.number(), z.string(), z.boolean()]),
  })
  .strict();

const Z2mMappedField = z.discriminatedUnion('kind', [Z2mNumberField, Z2mBooleanField, Z2mEnumField]);
export type Z2mMappedField = z.infer<typeof Z2mMappedField>;
export type Z2mUnmappedField = z.infer<typeof Z2mUnmappedField>;

/** Cómo informa el dispositivo real. Solo lo usa el simulador. */
const ReportingSchema = z
  .object({
    minIntervalSeconds: z.number().nonnegative(),
    maxIntervalSeconds: z.number().positive(),
    changeThreshold: z.partialRecord(MetricSchema, z.number().nonnegative()).default({}),
  })
  .strict()
  .refine((reporting) => reporting.minIntervalSeconds <= reporting.maxIntervalSeconds, {
    message: 'minIntervalSeconds no puede superar maxIntervalSeconds',
  });
export type Reporting = z.infer<typeof ReportingSchema>;

export const Z2mModelMapSchema = z
  .object({
    model: z.string().min(1),
    vendor: z.string().min(1),
    description: z.string().min(1),
    source: MapSourceSchema,
    fields: z.array(z.union([Z2mMappedField, Z2mUnmappedField])).min(1),
    reporting: ReportingSchema,
  })
  .strict()
  .superRefine((map, ctx) => {
    const fieldNames = map.fields.map((field) => field.field);
    fieldNames.forEach((name, index) => {
      if (fieldNames.indexOf(name) !== index) {
        ctx.addIssue({ code: 'custom', message: `Campo repetido: ${name}`, path: ['fields', index] });
      }
    });
    for (const metric of Object.keys(map.reporting.changeThreshold)) {
      if (!map.fields.some((field) => field.metric === metric)) {
        ctx.addIssue({
          code: 'custom',
          message: `changeThreshold usa ${metric}, que no está en fields`,
          path: ['reporting', 'changeThreshold'],
        });
      }
    }
  });
export type Z2mModelMap = z.infer<typeof Z2mModelMapSchema>;

export function mappedFields(map: Z2mModelMap): Z2mMappedField[] {
  return map.fields.filter((field): field is Z2mMappedField => field.metric !== null);
}

// ─── Modbus ─────────────────────────────────────────────────────────────────

export const REGISTER_TYPES = ['u16', 'i16', 'u32', 'i32'] as const;
export type RegisterType = (typeof REGISTER_TYPES)[number];

const ModbusRegisterSchema = z
  .object({
    name: z.string().min(1),
    address: z.number().int().min(0).max(65535),
    type: z.enum(REGISTER_TYPES),
    /** valor = bruto / gain (convenio de Huawei) */
    gain: z.number().positive(),
    unit: z.string(),
    metric: MetricSchema.nullable(),
    /** -1 invierte el signo para cumplir el convenio canónico */
    sign: z.union([z.literal(1), z.literal(-1)]).default(1),
    /** Valor fijo que expone el simulador en registros sin métrica. */
    example: z.number().optional(),
  })
  .strict()
  .refine((register) => register.metric === null || register.unit === METRIC_UNITS[register.metric], {
    message: 'La unidad del registro no es la canónica de su métrica',
    path: ['unit'],
  });
export type ModbusRegister = z.infer<typeof ModbusRegisterSchema>;

const DerivedMetricSchema = z
  .object({
    metric: MetricSchema,
    sumOf: z.array(MetricSchema).min(2),
  })
  .strict();

export const ModbusMapSchema = z
  .object({
    id: z.string().min(1),
    description: z.string().min(1),
    source: MapSourceSchema,
    function: z.literal('holding'),
    /**
     * Espera tras abrir la conexión antes de la primera petición. Es del equipo:
     * el Huawei SUN2000 no contesta a lo que llega en los primeros segundos (D-60).
     */
    connectSettleSeconds: z.number().min(0).default(1),
    /**
     * Registros separados por hasta tantas palabras sin mapear se leen en una
     * sola petición (D-71). 0 = solo los contiguos. Si el equipo rechaza el
     * hueco, el adaptador vuelve a leer ese bloque registro a registro.
     */
    maxReadGapWords: z.number().int().min(0).default(0),
    registers: z.array(ModbusRegisterSchema).min(1),
    derived: z.array(DerivedMetricSchema).default([]),
  })
  .strict()
  .superRefine((map, ctx) => {
    const ownerByAddress = new Map<number, string>();
    map.registers.forEach((register, index) => {
      const lastAddress = register.address + registerWordCount(register.type);
      for (let address = register.address; address < lastAddress; address++) {
        const owner = ownerByAddress.get(address);
        if (owner) {
          ctx.addIssue({
            code: 'custom',
            message: `${register.name} se solapa con ${owner} en ${address}`,
            path: ['registers', index],
          });
        }
        ownerByAddress.set(address, register.name);
      }
    });
    const availableMetrics = new Set(
      map.registers.map((register) => register.metric).filter((metric): metric is Metric => metric !== null),
    );
    map.derived.forEach((derived, index) => {
      for (const metric of derived.sumOf) {
        if (!availableMetrics.has(metric)) {
          ctx.addIssue({
            code: 'custom',
            message: `derived usa ${metric}, que ningún registro da`,
            path: ['derived', index],
          });
        }
      }
    });
  });
export type ModbusMap = z.infer<typeof ModbusMapSchema>;

export function registerWordCount(type: RegisterType): 1 | 2 {
  return type === 'u16' || type === 'i16' ? 1 : 2;
}

/** Palabras de 16 bits, big-endian con la palabra alta primero → valor canónico. */
export function decodeRegister(register: ModbusRegister, words: readonly number[]): number {
  const [highWord = 0, lowWord = 0] = words;
  let rawValue: number;
  switch (register.type) {
    case 'u16':
      rawValue = highWord;
      break;
    case 'i16':
      rawValue = highWord >= 0x8000 ? highWord - 0x10000 : highWord;
      break;
    case 'u32':
      rawValue = highWord * 0x10000 + lowWord;
      break;
    case 'i32': {
      const unsigned = highWord * 0x10000 + lowWord;
      rawValue = unsigned >= 0x80000000 ? unsigned - 0x100000000 : unsigned;
      break;
    }
  }
  return (rawValue / register.gain) * register.sign;
}

/** Inverso de `decodeRegister`; redondea al entero y satura al rango del tipo. */
export function encodeRegister(register: ModbusRegister, value: number): number[] {
  const rawValue = Math.round(value * register.sign * register.gain);
  const bits = registerWordCount(register.type) * 16;
  const isSigned = register.type === 'i16' || register.type === 'i32';
  const minimum = isSigned ? -(2 ** (bits - 1)) : 0;
  const maximum = isSigned ? 2 ** (bits - 1) - 1 : 2 ** bits - 1;
  const clamped = Math.min(maximum, Math.max(minimum, rawValue));
  const unsigned = clamped < 0 ? clamped + 2 ** bits : clamped;
  return bits === 16 ? [unsigned] : [Math.floor(unsigned / 0x10000), unsigned % 0x10000];
}

// ─── HTTP ───────────────────────────────────────────────────────────────────

const HttpFieldSchema = z
  .object({
    /** Nombre de la variable en la API; el perfil pide las suyas en `source.vars`. */
    var: z.string().min(1),
    /** Ruta del valor en el JSON de respuesta, con puntos: `current.temperature_2m`. */
    path: z.string().min(1),
    metric: MetricSchema,
    unit: z.string(),
  })
  .strict()
  .refine((field) => field.unit === METRIC_UNITS[field.metric], {
    message: 'La unidad del campo no es la canónica de su métrica',
    path: ['unit'],
  });

export const HttpMapSchema = z
  .object({
    /** Lo que el perfil llama `source.provider`. */
    id: z.string().min(1),
    description: z.string().min(1),
    source: MapSourceSchema,
    /** Plantilla con `{lat}`, `{lon}` y `{vars}` (las variables separadas por comas). */
    url: z.string().startsWith('https://'),
    /** Ruta de la marca de tiempo de los valores en la respuesta. */
    timePath: z.string().min(1),
    /** La API devuelve la hora sin zona; se interpreta en UTC. */
    timeZone: z.literal('UTC'),
    fields: z.array(HttpFieldSchema).min(1),
  })
  .strict();
export type HttpMap = z.infer<typeof HttpMapSchema>;

export function httpUrl(map: HttpMap, location: { lat: number; lon: number }, vars: readonly string[]): string {
  return map.url
    .replace('{lat}', String(location.lat))
    .replace('{lon}', String(location.lon))
    .replace('{vars}', vars.map(encodeURIComponent).join(','));
}

export interface HttpFieldValues {
  /** ISO UTC, o `null` si la respuesta no trae hora. */
  observedAt: string | null;
  values: { metric: Metric; value: number }[];
}

/** Respuesta JSON → valores canónicos de las variables pedidas; ignora las que no vienen o no son números. */
export function readHttpFields(map: HttpMap, body: unknown, vars: readonly string[]): HttpFieldValues {
  const values = map.fields
    .filter((field) => vars.includes(field.var))
    .flatMap((field) => {
      const value = valueAtPath(body, field.path);
      return typeof value === 'number' && Number.isFinite(value) ? [{ metric: field.metric, value }] : [];
    });
  const time = valueAtPath(body, map.timePath);
  return { observedAt: typeof time === 'string' ? toUtcIso(time) : null, values };
}

function valueAtPath(body: unknown, path: string): unknown {
  let current = body;
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null || !(key in current)) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** «2026-11-08T17:30» (sin zona, en UTC) → «2026-11-08T17:30:00.000Z». */
function toUtcIso(time: string): string | null {
  const hasZone = /(Z|[+-]\d{2}:\d{2})$/.test(time);
  const date = new Date(hasZone ? time : `${time}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// ─── Ficheros exportados ────────────────────────────────────────────────────

const FileColumnSchema = z
  .object({
    /** La cabecera tal como viene, con su unidad: «Active power(kW)». */
    header: z.string().min(1),
    metric: MetricSchema,
    /** Multiplica el valor del fichero hasta la unidad canónica (kW → W: 1000). */
    factor: z.number().positive().default(1),
    /** -1 invierte el signo para cumplir el convenio canónico */
    sign: z.union([z.literal(1), z.literal(-1)]).default(1),
  })
  .strict();

const FileDeviceSchema = z
  .object({
    id: z.string().min(1),
    /** Expresión regular sobre `deviceColumn`: qué filas son de este equipo. */
    match: z.string().min(1),
    columns: z.array(FileColumnSchema).min(1),
  })
  .strict();

/**
 * Exportaciones de una plataforma (FusionSolar): una hoja con unas filas de
 * metadatos, la cabecera y una fila por intervalo. La hora viene en la hora
 * local del edificio (D-97).
 */
export const FileMapSchema = z
  .object({
    /** Lo que el perfil llama `fileBackup.map`. */
    id: z.string().min(1),
    description: z.string().min(1),
    source: MapSourceSchema,
    format: z.literal('xlsx'),
    sheet: z.string().min(1),
    /** Fila de la cabecera, contando desde 1; los datos empiezan en la siguiente. */
    headerRow: z.number().int().min(1),
    timeColumn: z.string().min(1),
    deviceColumn: z.string().min(1),
    /** Cada cuánto trae una fila: lo que vale cada dato importado. */
    intervalSeconds: z.number().int().positive(),
    /** Textos de celda sin dato («N/A», «-»): no se inventa nada. */
    missingValues: z.array(z.string()).default([]),
    /** Las celdas en cursiva son complementarias, solo de referencia, y se descartan. */
    skipItalic: z.boolean().default(false),
    devices: z.array(FileDeviceSchema).min(1),
    derived: z.array(DerivedMetricSchema).default([]),
  })
  .strict()
  .superRefine((map, ctx) => {
    map.devices.forEach((device, index) => {
      try {
        new RegExp(device.match);
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: `match no es una expresión regular: ${device.match}`,
          path: ['devices', index],
        });
      }
    });
    const available = new Set(map.devices.flatMap((device) => device.columns.map((column) => column.metric)));
    map.derived.forEach((derived, index) => {
      for (const metric of derived.sumOf) {
        if (!available.has(metric)) {
          ctx.addIssue({
            code: 'custom',
            message: `derived usa ${metric}, que ninguna columna da`,
            path: ['derived', index],
          });
        }
      }
    });
  });
export type FileMap = z.infer<typeof FileMapSchema>;

/** Las métricas que da un mapa de ficheros, con las derivadas. */
export function fileMapMetrics(map: FileMap): Metric[] {
  const metrics = new Set<Metric>(map.devices.flatMap((device) => device.columns.map((column) => column.metric)));
  for (const derived of map.derived) metrics.add(derived.metric);
  return [...metrics];
}

// ─── Carga ──────────────────────────────────────────────────────────────────

export interface Maps {
  z2mByModel: Map<string, Z2mModelMap>;
  modbusById: Map<string, ModbusMap>;
  httpById: Map<string, HttpMap>;
  fileById: Map<string, FileMap>;
}

export function loadMaps(directory: string = MAPS_DIR): Maps {
  const z2mByModel = new Map<string, Z2mModelMap>();
  for (const file of jsonFilesIn(join(directory, 'z2m'))) {
    const map = readConfigFile(file, Z2mModelMapSchema);
    z2mByModel.set(map.model, map);
  }
  const modbusById = new Map<string, ModbusMap>();
  for (const file of jsonFilesIn(join(directory, 'modbus'))) {
    const map = readConfigFile(file, ModbusMapSchema);
    modbusById.set(map.id, map);
  }
  const httpById = new Map<string, HttpMap>();
  for (const file of jsonFilesIn(join(directory, 'http'))) {
    const map = readConfigFile(file, HttpMapSchema);
    httpById.set(map.id, map);
  }
  const fileById = new Map<string, FileMap>();
  for (const file of jsonFilesIn(join(directory, 'file'))) {
    const map = readConfigFile(file, FileMapSchema);
    fileById.set(map.id, map);
  }
  return { z2mByModel, modbusById, httpById, fileById };
}

function jsonFilesIn(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .map((file) => join(directory, file));
}
