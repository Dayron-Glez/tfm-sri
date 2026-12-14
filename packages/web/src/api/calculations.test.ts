import { describe, expect, it } from 'vitest';
import { isEngineCalculation } from './calculations.ts';

describe('cálculos del motor', () => {
  it('la estimación, la evidencia de un servicio y la comparación', () => {
    expect(isEngineCalculation(['building', 'casa', 'estimate', 'sri_real', undefined, undefined])).toBe(true);
    expect(isEngineCalculation(['building', 'casa', 'service', 'MC-3', 'sri_real', undefined, undefined])).toBe(true);
    expect(isEngineCalculation(['building', 'casa', 'comparison', 'sri_real'])).toBe(true);
  });

  it('las lecturas no: el perfil, el estado de los datos y la lista de edificios', () => {
    expect(isEngineCalculation(['building', 'casa', 'detail'])).toBe(false);
    expect(isEngineCalculation(['building', 'casa', 'data-status', 'sri_real'])).toBe(false);
    expect(isEngineCalculation(['building-list'])).toBe(false);
  });
});
