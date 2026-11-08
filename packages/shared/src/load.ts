import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const CONFIG_DIR = fileURLToPath(new URL('../../../config/', import.meta.url));

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function readConfigFile<S extends z.ZodType>(path: string, schema: S): z.infer<S> {
  let content: unknown;
  try {
    const text = readFileSync(path, 'utf8');
    content = /\.ya?ml$/i.test(path) ? parseYaml(text) : JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`No se puede leer ${path}: ${(error as Error).message}`);
  }
  return parseConfig(content, schema, path);
}

export function parseConfig<S extends z.ZodType>(content: unknown, schema: S, label: string): z.infer<S> {
  const result = schema.safeParse(content);
  if (!result.success) {
    throw new ConfigError(`${label} no es válido:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
