import { describe, expect, it } from 'vitest';
import { loadScenario } from './scenario.ts';

describe('config/escenarios', () => {
  it('basic_house valida', () => {
    expect(loadScenario('basic_house').levels['L-1a']).toBe(0);
  });

  it('journal sigue el diario; los demás no (D-92)', () => {
    expect(loadScenario('journal').diary).toBe(true);
    expect(loadScenario('smart_house').diary).toBe(false);
  });

  it('acepta una ruta además de un id', () => {
    expect(loadScenario('config/escenarios/basic_house.yaml').id).toBe('basic_house');
  });
});
