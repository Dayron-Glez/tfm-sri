// El visor es un sistema aparte (#250, D-127): ni declara ni importa ningún
// paquete del sistema que publica. Solo habla NGSI-LD con el broker.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const PACKAGE_DIR = fileURLToPath(new URL('../', import.meta.url));
const SOURCE_DIR = fileURLToPath(new URL('./', import.meta.url));
const PackageSchema = z.object({
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
});

describe('independencia del visor', () => {
  it('no declara ningún paquete @sri/*', () => {
    const manifest = PackageSchema.parse(JSON.parse(readFileSync(`${PACKAGE_DIR}package.json`, 'utf8')));
    const names = [...Object.keys(manifest.dependencies), ...Object.keys(manifest.devDependencies)];
    expect(names.filter((name) => name.startsWith('@sri/'))).toEqual([]);
  });

  it('no importa nada de fuera de su carpeta salvo zod y node:', () => {
    for (const file of readdirSync(SOURCE_DIR).filter((name) => name.endsWith('.ts'))) {
      const source = readFileSync(`${SOURCE_DIR}${file}`, 'utf8');
      const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1] ?? '');
      const outside = imports.filter(
        (name) => !name.startsWith('./') && !name.startsWith('node:') && name !== 'zod' && name !== 'vitest',
      );
      expect(outside, file).toEqual([]);
    }
  });
});
