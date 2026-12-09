import { describe, expect, it } from 'vitest';
import { loadCatalog } from './catalog.ts';
import { DiaryPathsSchema, diaryLevel, loadDiaries, loadScenarioDiary, parseScenarioDiary } from './diary.ts';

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

  it('cada periodo de la campaña da nivel a los cuatro servicios, también el de referencia (D-92)', () => {
    const campaignPeriods = entries.filter((entry) => entry.expected === 'base');
    for (const period of campaignPeriods) {
      const services = entries
        .filter((entry) => typeof entry.expected === 'number' && entry.from === period.from && entry.to === period.to)
        .map((entry) => entry.service);
      expect(services.sort(), period.description).toEqual(['DE-2', 'E-4', 'L-1a', 'MC-3']);
    }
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

describe('diaryLevel', () => {
  const entries = parseScenarioDiary(
    [
      HEADER,
      '2026-12-01;2026-12-14;b;*;*;base;periodo',
      '2026-12-01;2026-12-07;b;*;MC-3;0;todo el edificio',
      '2026-12-08;2026-12-14;b;*;MC-3;0;todo el edificio',
      '2026-12-08;2026-12-14;b;bath;MC-3;1;solo el baño',
      '2026-12-08;2026-12-14;other;*;E-4;1;otro edificio',
    ].join('\n'),
    'x',
  );
  const level = (date: string, zones: string[], serviceId = 'MC-3', building = 'b') =>
    diaryLevel(entries, { building, date, serviceId, zones });

  it('la fila de la zona manda sobre la de todo el edificio, en sus fechas (ambas incluidas)', () => {
    expect(level('2026-12-07', ['bath'])).toBe(0);
    expect(level('2026-12-08', ['bath'])).toBe(1);
    expect(level('2026-12-14', ['bedroom', 'bath'])).toBe(1);
    expect(level('2026-12-14', ['bedroom'])).toBe(0);
  });

  it('sin fila del servicio, del edificio o de la fecha, no dice nada', () => {
    expect(level('2026-12-15', ['bath'])).toBeUndefined();
    expect(level('2026-12-10', ['bath'], 'E-4')).toBeUndefined();
    expect(level('2026-12-10', [], 'E-4', 'other')).toBe(1);
  });
});

describe('config/diarios.yaml (D-109)', () => {
  const diaries = loadDiaries();
  const e4InScenario1 = (database: 'sri_real' | 'sri_sim') =>
    diaryLevel(diaries[database], { building: 'seville-house', date: '2026-12-12', serviceId: 'E-4', zones: [] });

  it('la vivienda se compara con docs/escenarios.csv', () => {
    expect(diaries.sri_real).toEqual(loadScenarioDiary());
  });

  it('la simulación, con el diario con que se generó: E-4 sube en el escenario 1 (D-101)', () => {
    expect(e4InScenario1('sri_sim')).toBe(1);
    expect(e4InScenario1('sri_real')).toBe(0);
  });

  it('solo admite las dos bases, cada una con su ruta', () => {
    expect(DiaryPathsSchema.safeParse({ sri_real: 'a.csv' }).success).toBe(false);
    expect(DiaryPathsSchema.safeParse({ sri_real: 'a.csv', sri_sim: 'b.csv', otra: 'c.csv' }).success).toBe(false);
  });
});
