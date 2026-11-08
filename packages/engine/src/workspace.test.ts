import { describe, expect, it } from 'vitest';
import { METRICS } from '@sri/shared';

// Prueba de humo: un paquete importa @sri/shared por su nombre (enlace
// workspace:*), leyendo la fuente .ts sin compilar (D-30).
describe('monorepo', () => {
  it('resuelve @sri/shared desde otro paquete', () => {
    expect(METRICS).toContain('temperature');
  });
});
