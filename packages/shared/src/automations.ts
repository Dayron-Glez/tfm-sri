// Automatizaciones locales como datos (`config/automatizaciones.yaml`): qué
// condiciones vigilar en un dispositivo, qué enchufe encender o apagar y con
// qué esperas. Cada regla se activa o desactiva según el calendario de la
// campaña (escenarios), nunca en el código.
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

const ClockTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'hora en formato HH:MM');

export const AutomationConditionSchema = z
  .object({
    field: z.string().min(1),
    equals: z.union([z.boolean(), z.number(), z.string()]),
  })
  .strict();
export type AutomationCondition = z.infer<typeof AutomationConditionSchema>;

export const AutomationRuleSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/, 'solo minúsculas, cifras y guiones'),
    description: z.string(),
    enabled: z.boolean(),
    /** Disparo: todas las condiciones sobre los campos de un dispositivo Zigbee2MQTT a la vez. */
    when: z
      .object({
        device: z.string().min(1),
        conditions: z.array(AutomationConditionSchema).min(1),
        /** Las condiciones tienen que mantenerse este tiempo seguido antes de actuar. */
        forSeconds: z.number().min(0),
      })
      .strict(),
    /** Qué hacer con el enchufe objetivo. */
    then: z
      .object({
        device: z.string().min(1),
        state: z.enum(['ON', 'OFF']),
        /**
         * Para apagar: solo si el enchufe consume al menos esto, así no actúa con
         * el aparato apagado ni en espera.
         */
        onlyIfPowerAtLeast: z.number().min(0).optional(),
      })
      .strict(),
    /**
     * Devolver el enchufe a como estaba cuando las condiciones dejan de cumplirse.
     * Para cortar un aparato de calor, solo si al recibir corriente queda en espera.
     */
    restoreWhenCleared: z.boolean(),
    /**
     * Solo devolverlo si las condiciones terminan antes de este tiempo desde la
     * acción. Pasado, el enchufe se queda como lo dejó la regla.
     */
    restoreWithinSeconds: z.number().positive().optional(),
    /** Franja en la que la regla no enciende nada (puede cruzar la medianoche). */
    quietHours: z.object({ from: ClockTimeSchema, to: ClockTimeSchema }).strict().optional(),
  })
  .strict();
export type AutomationRule = z.infer<typeof AutomationRuleSchema>;

export const AutomationSettingsSchema = z
  .object({
    /** Perfil del edificio: zona horaria del horario de silencio y tipo de cada instalación. */
    building: z.string().min(1),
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
