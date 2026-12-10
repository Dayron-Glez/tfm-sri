import { loadProfile } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { buildingSummary } from './building-view.ts';

describe('buildingSummary', () => {
  it('da el nombre del perfil y, si no lo tiene, el id (D-108)', () => {
    const profile = loadProfile('sim-building-2');
    expect(buildingSummary(profile).name).toBe('Edificio simulado 2');

    const unnamed = { ...profile };
    delete unnamed.name;
    expect(buildingSummary(unnamed).name).toBe('sim-building-2');
  });
});
