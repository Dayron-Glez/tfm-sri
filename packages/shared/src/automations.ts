// Automatizaciones locales como datos (`config/automatizaciones.yaml`): qué
// sensor vigilar, qué enchufe cortar y con qué esperas. Cada regla se activa o
// desactiva según el calendario de la campaña (escenarios), nunca en el código.
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

export const AutomationRuleSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'solo minúsculas, cifras y guiones'),
    description: z.string(),
    enabled: z.boolean(),
    /** Condición que dispara la regla: un campo de un dispositivo Zigbee2MQTT con un valor dado. */
    when: z
      .object({
        device: z.string().min(1),
        field: z.string().min(1),
        equals: z.union([z.boolean(), z.number(), z.string()]),
        /** La condición tiene que mantenerse este tiempo seguido antes de actuar. */
        forSeconds: z.number().min(0),
      })
      .strict(),
    /** Enchufe que se corta mientras dura la condición. */
    target: z
      .object({
        device: z.string().min(1),
        /**
         * Solo se corta si el enchufe consume al menos esto: así no actúa con el
         * aparato apagado ni en espera.
         */
        onlyIfPowerAtLeast: z.number().min(0).optional(),
      })
      .strict(),
    /**
     * Devolver la corriente cuando la condición desaparece. Solo con aparatos que
     * al recibir corriente quedan en espera y no arrancan solos.
     */
    restoreWhenCleared: z.boolean(),
    /**
     * Solo devolver la corriente si la condición termina antes de este tiempo
     * desde el corte. Pasado, el enchufe queda cortado hasta que alguien lo
     * encienda: así no se enciende una luz de madrugada porque alguien se mueve.
     */
    restoreWithinSeconds: z.number().positive().optional(),
  })
  .strict();
export type AutomationRule = z.infer<typeof AutomationRuleSchema>;

export const AutomationSettingsSchema = z
  .object({
    rules: z.array(AutomationRuleSchema),
  })
  .strict()
  .refine((settings) => new Set(settings.rules.map((rule) => rule.id)).size === settings.rules.length, {
    message: 'Hay ids de regla repetidos',
  });
export type AutomationSettings = z.infer<typeof AutomationSettingsSchema>;

export function loadAutomationSettings(path: string = join(CONFIG_DIR, 'automatizaciones.yaml')): AutomationSettings {
  return readConfigFile(path, AutomationSettingsSchema);
}
