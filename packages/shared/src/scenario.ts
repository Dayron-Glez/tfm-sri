// Escenarios del simulador: nivel efectivo de cada servicio. Se ejecutan sobre
// cualquier perfil (D-38).
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

const LevelsSchema = z.record(z.string().min(1), z.number().int().min(0));

/** Probabilidad de que un día esté despejado, parcialmente nublado o cubierto. */
export const SkySchema = z
  .object({
    clear: z.number().min(0).max(1),
    partlyCloudy: z.number().min(0).max(1),
    overcast: z.number().min(0).max(1),
  })
  .strict()
  .refine((sky) => Math.abs(sky.clear + sky.partlyCloudy + sky.overcast - 1) < 1e-9, {
    message: 'Las probabilidades del cielo suman 1',
  });
export type Sky = z.infer<typeof SkySchema>;

/** Cómo se comportan los ocupantes (escenarios difíciles, D-20, D-94). Por defecto, los hábitos de siempre. */
export const ConditionsSchema = z
  .object({
    /** Desviación típica de la hora de entrada y de salida de cada franja de ocupación. */
    occupancyJitterMinutes: z.number().min(0).default(20),
    /** Probabilidad de que un día no se use una franja. */
    skippedRangeChance: z.number().min(0).max(1).default(0.1),
  })
  .strict();
export type Conditions = z.infer<typeof ConditionsSchema>;

/** Desde el día `fromDay` de la simulación (el primero es 1), otros niveles o otro cielo. */
export const ScenarioChangeSchema = z
  .object({
    fromDay: z.number().int().min(1),
    levels: LevelsSchema.default({}),
    sky: SkySchema.optional(),
  })
  .strict();
export type ScenarioChange = z.infer<typeof ScenarioChangeSchema>;

export const ScenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/),
    description: z.string().min(1),
    seed: z.number().int().default(1),
    /** Los niveles del diario (`docs/escenarios.csv`) mandan en sus fechas y zonas; `levels`, en el resto (D-92). */
    diary: z.boolean().default(false),
    levels: LevelsSchema,
    conditions: ConditionsSchema.default({ occupancyJitterMinutes: 20, skippedRangeChance: 0.1 }),
    /** En orden de día; cada cambio sigue hasta el siguiente que toque lo mismo. */
    changes: z
      .array(ScenarioChangeSchema)
      .default([])
      .refine(
        (changes) => changes.every((change, index) => index === 0 || changes[index - 1]!.fromDay < change.fromDay),
        {
          message: 'Los cambios van en orden de día, sin repetir día',
        },
      ),
  })
  .strict();
export type Scenario = z.infer<typeof ScenarioSchema>;

export function loadScenario(idOrPath: string): Scenario {
  const path = /[\\/]|\.ya?ml$/i.test(idOrPath) ? idOrPath : join(CONFIG_DIR, 'escenarios', `${idOrPath}.yaml`);
  return readConfigFile(path, ScenarioSchema);
}
