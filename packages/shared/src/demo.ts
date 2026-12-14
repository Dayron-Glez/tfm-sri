// La demo del despliegue (D-117, #202): qué campaña simulada se genera en sri_sim para enseñar el sistema
// sin hardware. Son datos, no código (config/demo.yaml): con la misma semilla y el mismo diario salen las
// mismas cifras simuladas que en la memoria.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

const REPO_DIR = fileURLToPath(new URL('../../../', import.meta.url));

export const DemoConfigSchema = z.strictObject({
  /** El edificio simulado: el id de su perfil en config/edificios/. */
  building: z.string().min(1),
  /** El escenario del simulador (config/escenarios/). */
  scenario: z.string().min(1),
  /** El primer día, a las 00:00 UTC. */
  from: z.iso.date(),
  days: z.number().int().positive(),
  seed: z.number().int(),
  /** Cada cuánto se simula una lectura: con más de 30 s, las series del inversor salen como huecos. */
  stepSeconds: z.number().int().positive().max(30),
  /** El diario con que se genera un escenario de diario, desde la raíz del repositorio (D-101). */
  diary: z.string().min(1),
});

export type DemoConfig = z.infer<typeof DemoConfigSchema>;

export function loadDemoConfig(path: string = join(CONFIG_DIR, 'demo.yaml')): DemoConfig {
  return readConfigFile(path, DemoConfigSchema);
}

/** La ruta del diario de la demo, que en la configuración va desde la raíz del repositorio. */
export function demoDiaryPath(config: DemoConfig): string {
  return join(REPO_DIR, config.diary);
}
