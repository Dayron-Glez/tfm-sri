import { describe, expect, it } from 'vitest';
import { formatCount, formatNumber, formatPercent, unjudgedEvidence } from './rule.ts';

describe('formato de las explicaciones', () => {
  it('números con coma decimal y sin ceros de más', () => {
    expect([formatNumber(2.16), formatNumber(2), formatNumber(-0.987, 2), formatNumber(1252.4, 0)]).toEqual([
      '2,2',
      '2',
      '-0,99',
      '1252',
    ]);
  });

  it('porcentajes redondeados', () => {
    expect([formatPercent(0.333), formatPercent(1)]).toEqual(['33 %', '100 %']);
  });

  it('singular con uno y plural con el resto, también con cero', () => {
    expect([0, 1, 2].map((count) => formatCount(count, 'vez', 'veces'))).toEqual(['0 veces', '1 vez', '2 veces']);
  });
});

describe('evidencia de un «desconocido»', () => {
  const reasons = { missing: 'Hacen falta 5.', otherReason: 'No se puede medir la hora.' };

  it('por no llegar al mínimo: lleva lo que hace falta', () => {
    const evidence = unjudgedEvidence(
      { kpi: 'días con arranques', kind: 'count', value: 3, explanation: '3 días.' },
      5,
      reasons,
    );
    expect(evidence).toEqual({
      kpi: 'días con arranques',
      kind: 'count',
      value: 3,
      explanation: '3 días. Hacen falta 5.',
      required: 5,
    });
  });

  it('si ya llega al mínimo, el motivo es otro: sin required', () => {
    const evidence = unjudgedEvidence(
      { kpi: 'días con arranques', kind: 'count', value: 6, explanation: '6 días.' },
      5,
      reasons,
    );
    expect(evidence.required).toBeUndefined();
    expect(evidence.explanation).toBe('6 días. No se puede medir la hora.');
  });

  it('sin valor, como si fuera cero', () => {
    expect(unjudgedEvidence({ kpi: 'x', kind: 'count', value: null, explanation: 'Nada.' }, 1, reasons).required).toBe(
      1,
    );
  });
});
