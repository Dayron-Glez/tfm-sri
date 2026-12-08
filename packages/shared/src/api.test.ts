import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BuildingDetailSchema } from './api.ts';

describe('contrato de la API', () => {
  it('no importa nada de Node, para que la web lo pueda usar', () => {
    const source = readFileSync(new URL('./api.ts', import.meta.url), 'utf8');
    const imports = [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1]);
    expect(imports).toEqual(['zod', './model.ts']);
    const model = readFileSync(new URL('./model.ts', import.meta.url), 'utf8');
    expect([...model.matchAll(/from '([^']+)'/g)].map((match) => match[1])).toEqual(['zod']);
  });

  it('rechaza campos de más: el contrato es estricto', () => {
    const detail = {
      id: 'x',
      timezone: 'UTC',
      zones: [],
      installations: [],
      domains: [],
      services: [],
      ruleServices: [],
      warnings: [],
    };
    expect(BuildingDetailSchema.parse(detail)).toEqual(detail);
    expect(BuildingDetailSchema.safeParse({ ...detail, extra: 1 }).success).toBe(false);
  });
});
