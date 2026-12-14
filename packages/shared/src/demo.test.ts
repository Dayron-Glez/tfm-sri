import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DemoConfigSchema, demoDiaryPath, loadDemoConfig } from './demo.ts';
import { loadProfile } from './profile.ts';
import { loadScenario } from './scenario.ts';

describe('config/demo.yaml', () => {
  const demo = loadDemoConfig();

  it('es la campaña simulada de la memoria (D-93): journal, semilla 42, 44 días desde el 27/11', () => {
    expect(demo).toMatchObject({ scenario: 'journal', seed: 42, from: '2026-11-27', days: 44 });
  });

  it('su edificio, su escenario y su diario existen', () => {
    expect(loadProfile(demo.building).building).toBe(demo.building);
    expect(loadScenario(demo.scenario).diary).toBe(true);
    expect(existsSync(demoDiaryPath(demo))).toBe(true);
  });
});

describe('esquema de la demo', () => {
  const valid = {
    building: 'casa',
    scenario: 'journal',
    from: '2026-11-27',
    days: 7,
    seed: 1,
    stepSeconds: 5,
    diary: 'docs/diario.csv',
  };

  it('acepta una demo completa', () => {
    expect(DemoConfigSchema.parse(valid)).toEqual(valid);
  });

  it('rechaza fechas que no son días, pasos de más de 30 s y campos de más', () => {
    expect(DemoConfigSchema.safeParse({ ...valid, from: '27/11/2026' }).success).toBe(false);
    expect(DemoConfigSchema.safeParse({ ...valid, stepSeconds: 60 }).success).toBe(false);
    expect(DemoConfigSchema.safeParse({ ...valid, extra: true }).success).toBe(false);
  });
});
