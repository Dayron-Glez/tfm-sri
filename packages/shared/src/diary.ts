// Diario de escenarios (PLAN §8.6): la verdad conocida de la campaña, en
// `docs/escenarios.csv`. Lo usan el calendario del dataset y la comparación.
// Cada base de datos se compara con el suyo, según `config/diarios.yaml` (D-109).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ServiceIdSchema } from './catalog.ts';
import { CONFIG_DIR, ConfigError, parseConfig, readConfigFile } from './load.ts';
import { WHOLE_BUILDING } from './model.ts';

export const DOCS_DIR = fileURLToPath(new URL('../../../docs/', import.meta.url));
const REPO_DIR = fileURLToPath(new URL('../../../', import.meta.url));

const COLUMNS = ['desde', 'hasta', 'edificio', 'zona', 'servicio', 'nivel_esperado', 'descripcion'] as const;

/** Las filas de todo el edificio («*» en zona y servicio) marcan el periodo: calibración o referencia. */
export const DIARY_PERIODS = ['calibracion', 'base'] as const;

const DiaryEntrySchema = z
  .object({
    /** Fechas locales, ambas incluidas. */
    from: z.iso.date(),
    to: z.iso.date(),
    building: z.string().min(1),
    zone: z.string().min(1),
    service: z.union([z.literal(WHOLE_BUILDING), ServiceIdSchema]),
    expected: z.union([
      z.enum(DIARY_PERIODS),
      z
        .string()
        .regex(/^\d+$/, 'Nivel entero, «calibracion» o «base»')
        .transform((level) => Number(level)),
    ]),
    description: z.string().min(1),
  })
  .strict()
  .refine((entry) => entry.from <= entry.to, { message: '«desde» va antes de «hasta»' })
  .refine((entry) => (entry.service === WHOLE_BUILDING) === (typeof entry.expected === 'string'), {
    message: 'Una fila de todo el edificio lleva «calibracion» o «base»; la de un servicio, su nivel',
  });
export type DiaryEntry = z.infer<typeof DiaryEntrySchema>;

export function parseScenarioDiary(text: string, label: string): DiaryEntry[] {
  const [header, ...lines] = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (header !== COLUMNS.join(';')) throw new ConfigError(`${label}: la cabecera debe ser «${COLUMNS.join(';')}»`);
  return lines.map((line, index) => {
    const [from, to, building, zone, service, expected, ...description] = line.split(';');
    return parseConfig(
      { from, to, building, zone, service, expected, description: description.join(';') },
      DiaryEntrySchema,
      `${label}, fila ${index + 2}`,
    );
  });
}

export interface DiaryLevelQuery {
  building: string;
  /** Fecha local. */
  date: string;
  serviceId: string;
  /** Zonas de la unidad: un equipo, las que sirve; una luz, la suya. */
  zones: readonly string[];
}

/**
 * Nivel que el diario fija para un servicio en una fecha y unas zonas, o
 * `undefined` si no dice nada. La fila de una de esas zonas manda sobre la de
 * todo el edificio («*»).
 */
export function diaryLevel(entries: readonly DiaryEntry[], query: DiaryLevelQuery): number | undefined {
  let wholeBuildingLevel: number | undefined;
  for (const entry of entries) {
    if (typeof entry.expected !== 'number') continue;
    if (entry.building !== query.building || entry.service !== query.serviceId) continue;
    if (query.date < entry.from || query.date > entry.to) continue;
    if (query.zones.includes(entry.zone)) return entry.expected;
    if (entry.zone === WHOLE_BUILDING) wholeBuildingLevel = entry.expected;
  }
  return wholeBuildingLevel;
}

export function loadScenarioDiary(path: string = join(DOCS_DIR, 'escenarios.csv')): DiaryEntry[] {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new ConfigError(`No se puede leer ${path}: ${(error as Error).message}`);
  }
  return parseScenarioDiary(text, path);
}

/** Las bases de datos con diario: la de la vivienda y la de simulación. */
export const DIARY_DATABASES = ['sri_real', 'sri_sim'] as const;
export type DiaryDatabase = (typeof DIARY_DATABASES)[number];

/** `config/diarios.yaml`: la ruta del diario de cada base, desde la raíz del repositorio. */
export const DiaryPathsSchema = z
  .object({ sri_real: z.string().min(1), sri_sim: z.string().min(1) })
  .strict() satisfies z.ZodType<Record<DiaryDatabase, string>>;
export type DiaryPaths = z.infer<typeof DiaryPathsSchema>;

export function loadDiaryPaths(path: string = join(CONFIG_DIR, 'diarios.yaml')): DiaryPaths {
  return readConfigFile(path, DiaryPathsSchema);
}

/**
 * El diario con que se compara cada base (D-109): la vivienda, con el de su
 * campaña; la simulación, con el diario con que se generó (D-101).
 */
export function loadDiaries(paths: DiaryPaths = loadDiaryPaths()): Record<DiaryDatabase, DiaryEntry[]> {
  return {
    sri_real: loadScenarioDiary(join(REPO_DIR, paths.sri_real)),
    sri_sim: loadScenarioDiary(join(REPO_DIR, paths.sri_sim)),
  };
}
