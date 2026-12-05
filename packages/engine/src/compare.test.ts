import { parseScenarioDiary } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { RuleUnit } from './applicability.ts';
import {
  campaignWeeks,
  compareWithDiary,
  coverageSummary,
  periodLabel,
  type CampaignWeek,
  type WeekInference,
} from './compare.ts';
import type { RuleResult } from './infer.ts';
import { UNKNOWN_LEVEL, type RuleLevel } from './rules/rule.ts';

// Un diario de juguete: una semana de calibración y tres periodos de 14 días.
// MC-3 sube en el periodo 2 y baja en el 3; L-1a solo tiene nivel en el baño.
const DIARY = parseScenarioDiary(
  [
    'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion',
    '2026-11-21;2026-11-27;casa;*;*;calibracion;Calibración',
    '2026-11-28;2026-12-11;casa;*;*;base;Referencia',
    '2026-11-28;2026-12-11;casa;bath;MC-3;0;Referencia',
    '2026-11-28;2026-12-11;casa;bath;L-1a;0;Referencia',
    '2026-12-12;2026-12-25;casa;*;*;base;Escenario 1',
    '2026-12-12;2026-12-25;casa;bath;MC-3;1;Escenario 1',
    '2026-12-12;2026-12-25;casa;bath;L-1a;0;Escenario 1',
    '2026-12-26;2027-01-08;casa;*;*;base;Escenario 2',
    '2026-12-26;2027-01-08;casa;bath;MC-3;0;Escenario 2',
    '2026-12-26;2027-01-08;casa;bath;L-1a;2;Escenario 2',
  ].join('\n'),
  'diario de prueba',
);

const BATH: RuleUnit = { id: 'bath', zones: ['bath'], origin: 'measured' };
const KITCHEN: RuleUnit = { id: 'kitchen', zones: ['kitchen'], origin: 'measured' };

function result(
  serviceId: string,
  unit: RuleUnit,
  level: RuleLevel,
  usesSimulatedData = false,
  dataCoverage = 1,
): RuleResult {
  return {
    serviceId,
    unit,
    level,
    confidence: 'alta',
    agreement: 1,
    usesSimulatedData,
    series: [],
    dataCoverage,
    evidence: [],
  };
}

/** Una inferencia por semana, con los resultados que da `results` para cada una (en orden). */
function weekly(results: (week: CampaignWeek, index: number) => RuleResult[]): WeekInference[] {
  return campaignWeeks(DIARY, 'casa').map((week, index) => ({
    week,
    inference: { building: 'casa', from: 0, to: 0, days: 7, results: results(week, index) },
  }));
}

describe('periodLabel', () => {
  it('es lo que va antes de «:», o la descripción entera', () => {
    const [, reference] = DIARY;
    expect(periodLabel(reference!)).toBe('Referencia');
    expect(periodLabel({ ...reference!, description: 'Sin dos puntos' })).toBe('Sin dos puntos');
  });
});

describe('campaignWeeks', () => {
  it('parte cada periodo de referencia o escenario en semanas, sin la calibración', () => {
    const weeks = campaignWeeks(DIARY, 'casa');
    expect(weeks.map((week) => [week.first, week.last, week.number])).toEqual([
      ['2026-11-28', '2026-12-04', 1],
      ['2026-12-05', '2026-12-11', 2],
      ['2026-12-12', '2026-12-18', 1],
      ['2026-12-19', '2026-12-25', 2],
      ['2026-12-26', '2027-01-01', 1],
      ['2027-01-02', '2027-01-08', 2],
    ]);
    expect(weeks[5]!.next).toBe('2027-01-09');
  });

  it('la ventana de cada semana empieza con su periodo: es acumulada (D-93)', () => {
    const weeks = campaignWeeks(DIARY, 'casa');
    expect(weeks.map((week) => [week.windowFirst, week.next])).toEqual([
      ['2026-11-28', '2026-12-05'],
      ['2026-11-28', '2026-12-12'],
      ['2026-12-12', '2026-12-19'],
      ['2026-12-12', '2026-12-26'],
      ['2026-12-26', '2027-01-02'],
      ['2026-12-26', '2027-01-09'],
    ]);
  });

  it('acorta la última semana de un periodo que no es múltiplo de 7', () => {
    const diary = parseScenarioDiary(
      'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion\n2026-11-28;2026-12-07;casa;*;*;base;Diez días',
      'diario corto',
    );
    expect(campaignWeeks(diary, 'casa').map((week) => [week.first, week.next])).toEqual([
      ['2026-11-28', '2026-12-05'],
      ['2026-12-05', '2026-12-08'],
    ]);
  });

  it('solo usa los periodos del edificio', () => {
    expect(campaignWeeks(DIARY, 'otra')).toEqual([]);
  });
});

describe('compareWithDiary', () => {
  // MC-3: acierta siempre salvo la primera semana del escenario 1 (la subida se ve en la semana 2).
  const MC3 = [0, 0, 0, 1, 0, 0];

  it('compara solo las unidades con nivel en el diario', () => {
    const comparison = compareWithDiary(
      weekly(() => [result('MC-3', BATH, 0), result('MC-3', KITCHEN, 0)]),
      DIARY,
      { simulation: false },
    );
    expect(new Set(comparison.rows.map((row) => row.unit.id))).toEqual(new Set(['bath']));
    expect(comparison.rows).toHaveLength(6);
  });

  it('da aciertos y matriz de confusión por servicio, con «desconocido» como fallo', () => {
    const comparison = compareWithDiary(
      weekly((_, index) => [
        result('MC-3', BATH, MC3[index]!),
        result('L-1a', BATH, index === 0 ? UNKNOWN_LEVEL : index >= 4 ? 2 : 0),
      ]),
      DIARY,
      { simulation: false },
    );
    const [lighting, heating] = comparison.real.services;
    expect(heating).toMatchObject({ serviceId: 'MC-3', compared: 6, hits: 5 });
    expect(heating!.accuracy).toBeCloseTo(5 / 6);
    expect(heating!.confusion).toEqual([
      { expected: 0, inferred: 0, count: 4 },
      { expected: 1, inferred: 0, count: 1 },
      { expected: 1, inferred: 1, count: 1 },
    ]);
    expect(lighting).toMatchObject({ serviceId: 'L-1a', compared: 6, hits: 5 });
    expect(lighting!.confusion).toContainEqual({ expected: 0, inferred: UNKNOWN_LEVEL, count: 1 });
  });

  it('da la semana en que se detecta cada subida y bajada, y la de estabilización', () => {
    const comparison = compareWithDiary(
      weekly((_, index) => [result('MC-3', BATH, MC3[index]!), result('L-1a', BATH, [0, 0, 0, 0, 2, 0][index]!)]),
      DIARY,
      { simulation: false },
    );
    expect(
      comparison.real.changes.map((change) => [
        change.serviceId,
        change.period.from,
        change.direction,
        change.detectionWeek,
        change.stabilizationWeek,
      ]),
    ).toEqual([
      ['MC-3', '2026-12-12', 'up', 2, 2],
      ['L-1a', '2026-12-26', 'up', 1, null],
      ['MC-3', '2026-12-26', 'down', 1, 1],
    ]);
  });

  it('un cambio que no se ve deja la detección en null', () => {
    const comparison = compareWithDiary(
      weekly(() => [result('MC-3', BATH, 0)]),
      DIARY,
      { simulation: false },
    );
    expect(comparison.real.changes[0]).toMatchObject({ direction: 'up', detectionWeek: null, stabilizationWeek: null });
  });

  it('no da cambios de un periodo sin semanas comparadas', () => {
    const weeks = weekly((_, index) => [result('MC-3', BATH, MC3[index]!)]).slice(0, 3);
    const comparison = compareWithDiary(weeks, DIARY, { simulation: false });
    expect(comparison.real.changes).toEqual([
      expect.objectContaining({ serviceId: 'MC-3', direction: 'up', weeksCompared: 1, detectionWeek: null }),
    ]);
  });

  it('los resultados con datos simulados van al resumen simulado, nunca al real (D-28)', () => {
    const comparison = compareWithDiary(
      weekly(() => [result('MC-3', BATH, 0), result('L-1a', BATH, 0, true)]),
      DIARY,
      { simulation: false },
    );
    expect(comparison.real.services.map((service) => service.serviceId)).toEqual(['MC-3']);
    expect(comparison.simulated.services.map((service) => service.serviceId)).toEqual(['L-1a']);
  });

  it('en una base de simulación todo va al resumen simulado', () => {
    const comparison = compareWithDiary(
      weekly(() => [result('MC-3', BATH, 0)]),
      DIARY,
      { simulation: true },
    );
    expect(comparison.real.services).toEqual([]);
    expect(comparison.simulated.services[0]).toMatchObject({ serviceId: 'MC-3', compared: 6 });
    expect(comparison.rows.every((row) => row.simulated)).toBe(true);
  });
});

describe('coverageSummary', () => {
  it('por servicio, la cobertura media, la mínima y las semanas con pocos datos, con lo real aparte', () => {
    // MC-3 real pierde la mitad de la semana 4 (el inversor sin red, por ejemplo); L-1a es simulado.
    const comparison = compareWithDiary(
      weekly((_, index) => [
        result('MC-3', BATH, 0, false, index === 3 ? 0.5 : 1),
        result('L-1a', BATH, 0, true, 0.95),
      ]),
      DIARY,
      { simulation: false },
    );
    expect(comparison.rows.find((row) => row.week.number === 1)?.dataCoverage).toBe(1);
    expect(coverageSummary(comparison.rows)).toEqual([
      { serviceId: 'MC-3', simulated: false, compared: 6, mean: expect.closeTo(5.5 / 6, 10), min: 0.5, lowWeeks: 1 },
      { serviceId: 'L-1a', simulated: true, compared: 6, mean: expect.closeTo(0.95, 10), min: 0.95, lowWeeks: 0 },
    ]);
  });
});
