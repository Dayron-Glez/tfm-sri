import { describe, expect, it } from 'vitest';
import { loadCatalog } from './catalog.ts';
import { loadScenarioDiary, parseScenarioDiary } from './diary.ts';

const HEADER = 'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion';

describe('docs/escenarios.csv', () => {
  const entries = loadScenarioDiary();

  it('valida y empieza por la semana de calibración', () => {
    expect(entries[0]).toEqual({
      from: '2026-11-21',
      to: '2026-11-27',
      building: 'seville-house',
      zone: '*',
      service: '*',
      expected: 'calibracion',
      description: 'Semana de calibración (no se evalúa)',
    });
  });

  it('los periodos de todo el edificio van seguidos, sin solaparse', () => {
    const periods = entries.filter((entry) => entry.service === '*');
    periods.slice(1).forEach((period, index) => expect(period.from > (periods[index]?.to ?? '')).toBe(true));
  });

  // PLAN §8.6: «Comprobar los números de nivel contra el catálogo antes de la campaña».
  it('cada nivel esperado existe en el catálogo', () => {
    const catalog = loadCatalog();
    for (const entry of entries.filter((item) => typeof item.expected === 'number')) {
      const service = catalog.services.find((candidate) => candidate.id === entry.service);
      expect(service, entry.service).toBeDefined();
      expect(entry.expected).toBeLessThanOrEqual(service?.max_level ?? -1);
    }
  });

  it('rechaza una cabecera distinta, un nivel que no es un número y un periodo en una fila de servicio', () => {
    expect(() => parseScenarioDiary('desde;hasta\n', 'x')).toThrow('cabecera');
    expect(() => parseScenarioDiary(`${HEADER}\n2026-12-12;2026-12-25;b;*;MC-3;uno;x`, 'x')).toThrow();
    expect(() => parseScenarioDiary(`${HEADER}\n2026-12-12;2026-12-25;b;*;MC-3;base;x`, 'x')).toThrow();
    expect(parseScenarioDiary(`${HEADER}\n2026-12-12;2026-12-25;b;z;MC-3;1;con; punto y coma`, 'x')[0]).toMatchObject({
      expected: 1,
      description: 'con; punto y coma',
    });
  });
});
