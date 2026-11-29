// Diario de escenarios (PLAN §8.6): la verdad conocida de la campaña, en
// `docs/escenarios.csv`. Lo usan el calendario del dataset y la comparación.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { ServiceIdSchema } from './catalog.ts';
import { ConfigError, parseConfig } from './load.ts';
import { WHOLE_BUILDING } from './model.ts';

export const DOCS_DIR = fileURLToPath(new URL('../../../docs/', import.meta.url));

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

export function loadScenarioDiary(path: string = join(DOCS_DIR, 'escenarios.csv')): DiaryEntry[] {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new ConfigError(`No se puede leer ${path}: ${(error as Error).message}`);
  }
  return parseScenarioDiary(text, path);
}
