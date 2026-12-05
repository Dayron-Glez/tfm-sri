import { parseScenarioDiary } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { RuleUnit } from '../applicability.ts';
import { campaignWeeks, type ComparisonRow } from '../compare.ts';
import { UNKNOWN_LEVEL, type RuleLevel } from '../rules/rule.ts';
import { stabilityChartSvg } from './stability-chart.ts';

const DIARY = parseScenarioDiary(
  [
    'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion',
    '2026-11-28;2026-12-11;casa;*;*;base;Referencia: vivienda tal como está',
    '2026-12-12;2026-12-25;casa;*;*;base;Escenario 1 & <B>: con horario',
  ].join('\n'),
  'diario de prueba',
);
const weeks = campaignWeeks(DIARY, 'casa');
const BATH: RuleUnit = { id: 'bath', zones: ['bath'], origin: 'measured' };

const row = (index: number, expected: number, inferred: RuleLevel, simulated = false): ComparisonRow => ({
  week: weeks[index]!,
  serviceId: 'MC-3',
  unit: BATH,
  expected,
  inferred,
  confidence: 'alta',
  hit: inferred === expected,
  simulated,
  dataCoverage: 1,
});

describe('stabilityChartSvg', () => {
  // La subida del escenario 1 se ve en su semana 2; la semana 1 de la referencia, sin datos suficientes.
  const rows = [row(0, 0, UNKNOWN_LEVEL), row(1, 0, 0), row(2, 1, 0), row(3, 1, 1)];
  const svg = stabilityChartSvg(rows, 'MC-3');

  it('un punto por semana, hueco si es «desconocido», y los escalones del diario', () => {
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg.match(/<circle [^>]*><title>/g)).toHaveLength(4);
    expect(svg).toContain('inferido desconocido');
    expect(svg).toMatch(/<path d="M[^"]+" fill="none" stroke="#257de0"/);
    expect(svg).toContain('nivel 1');
    expect(svg).toContain('Esc. 1 &amp; &lt;B&gt; s2');
  });

  it('escapa los textos del diario y marca la unidad con datos simulados', () => {
    expect(svg).toContain('Escenario 1 &amp; &lt;B&gt;, semana 2');
    expect(svg).not.toContain('<B>');
    const simulated = stabilityChartSvg([row(0, 0, 0, true)], 'MC-3');
    expect(simulated).toContain('bath · datos simulados');
  });

  it('una semana sin fila corta el escalón del esperado', () => {
    // La cocina tiene las cuatro semanas; el baño no tiene la tercera.
    const kitchen = (index: number): ComparisonRow => ({
      ...row(index, 0, 0),
      unit: { id: 'kitchen', zones: ['kitchen'], origin: 'measured' },
    });
    const gappy = stabilityChartSvg([row(0, 0, 0), row(1, 0, 0), row(3, 1, 1), ...[0, 1, 2, 3].map(kitchen)], 'MC-3');
    const path = /<path d="([^"]+)"/.exec(gappy)?.[1] ?? '';
    expect(path.match(/M/g)).toHaveLength(2);
  });

  it('dos periodos con la misma etiqueta son columnas distintas', () => {
    const aba = campaignWeeks(
      parseScenarioDiary(
        [
          'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion',
          '2026-11-28;2026-12-04;casa;*;*;base;Referencia: antes',
          '2026-12-05;2026-12-11;casa;*;*;base;Escenario 1: cambio',
          '2026-12-12;2026-12-18;casa;*;*;base;Referencia: vuelta',
        ].join('\n'),
        'diario A-B-A',
      ),
      'casa',
    );
    const rowsAba = aba.map((week, index): ComparisonRow => ({ ...row(0, 0, 0), week, expected: index === 1 ? 1 : 0 }));
    const svg = stabilityChartSvg(rowsAba, 'MC-3');
    expect(svg.match(/<circle [^>]*><title>/g)).toHaveLength(3);
    expect(svg.match(/stroke-dasharray/g)).toHaveLength(2);
  });

  it('nada para un servicio sin filas', () => {
    expect(stabilityChartSvg(rows, 'DE-2')).toBe('');
  });
});
