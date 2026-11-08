import { describe, expect, it } from 'vitest';
import { packageName } from '@sri/shared';

// Prueba de humo de la fase 0: un paquete importa @sri/shared por su nombre
// (enlace workspace:*), leyendo la fuente .ts sin compilar.
describe('monorepo', () => {
  it('resuelve @sri/shared desde otro paquete', () => {
    expect(packageName).toBe('@sri/shared');
  });
});
