// D-49: FIWARE es opcional. Ningún paquete del núcleo depende del exportador.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

const PACKAGES_DIR = fileURLToPath(new URL('../../', import.meta.url));
const PackageSchema = z.object({
  name: z.string(),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
});

describe('independencia del núcleo (D-49)', () => {
  it('ningún otro paquete declara @sri/ngsi-ld-export entre sus dependencias', () => {
    const packages = readdirSync(PACKAGES_DIR).map((name) =>
      PackageSchema.parse(JSON.parse(readFileSync(`${PACKAGES_DIR}${name}/package.json`, 'utf8'))),
    );
    expect(packages.map((item) => item.name)).toContain('@sri/ngsi-ld-export');
    const dependents = packages.filter(
      (item) => '@sri/ngsi-ld-export' in item.dependencies || '@sri/ngsi-ld-export' in item.devDependencies,
    );
    expect(dependents).toEqual([]);
  });
});
