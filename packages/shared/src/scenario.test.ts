import { describe, expect, it } from 'vitest';
import { loadScenario } from './scenario.ts';

describe('config/escenarios', () => {
  it('casa_basica valida', () => {
    expect(loadScenario('casa_basica').levels['L-1a']).toBe(0);
  });

  it('acepta una ruta además de un id', () => {
    expect(loadScenario('config/escenarios/casa_basica.yaml').id).toBe('casa_basica');
  });
});
