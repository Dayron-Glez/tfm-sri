// Experimento de sensibilidad (D-20, D-94): qué se simula y qué se perturba para
// las curvas y los escenarios difíciles. Lo lee `sri sensitivity`.
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

const ShareSchema = z.number().min(0).max(1);

export const SensitivitySchema = z
  .object({
    building: z.string().min(1),
    /** Primer día local del edificio: la simulación empieza a su medianoche. */
    from: z.iso.date(),
    days: z.number().int().min(1),
    seeds: z.array(z.number().int()).min(1),
    /** Escenarios de referencia: las curvas se miden con ellos. */
    reference: z.array(z.string().min(1)).min(1),
    /** Escenarios difíciles: se infieren con todos los días, con su confianza. */
    difficult: z.array(z.string().min(1)).default([]),
    curves: z
      .object({
        /** Días de datos desde el primero. */
        days: z.array(z.number().int().min(1)).min(1),
        /** Parte de la ventana que falta en cada instalación. */
        gapShare: z.array(ShareSchema).min(1),
        /** Desviación típica del error relativo de cada lectura continua. */
        noise: z.array(z.number().min(0)).min(1),
      })
      .strict(),
    /** Duración de cada hueco. */
    gapHours: z.number().positive(),
    /** Acierto con el que un servicio «ya se infiere»: de ahí salen los días que necesita. */
    target: ShareSchema,
  })
  .strict()
  .refine((settings) => settings.curves.days.every((days) => days <= settings.days), {
    message: 'Las curvas no pueden pedir más días de los que se simulan',
    path: ['curves', 'days'],
  });
export type Sensitivity = z.infer<typeof SensitivitySchema>;

export function loadSensitivity(path: string = join(CONFIG_DIR, 'sensibilidad.yaml')): Sensitivity {
  return readConfigFile(path, SensitivitySchema);
}
