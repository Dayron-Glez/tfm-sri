// Escenarios del simulador: nivel efectivo de cada servicio. Se ejecutan sobre
// cualquier perfil (D-38).
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

export const ScenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/),
    description: z.string().min(1),
    seed: z.number().int().default(1),
    /** Los niveles del diario (`docs/escenarios.csv`) mandan en sus fechas y zonas; `levels`, en el resto (D-92). */
    diary: z.boolean().default(false),
    levels: z.record(z.string().min(1), z.number().int().min(0)),
  })
  .strict();
export type Scenario = z.infer<typeof ScenarioSchema>;

export function loadScenario(idOrPath: string): Scenario {
  const path = /[\\/]|\.ya?ml$/i.test(idOrPath) ? idOrPath : join(CONFIG_DIR, 'escenarios', `${idOrPath}.yaml`);
  return readConfigFile(path, ScenarioSchema);
}
