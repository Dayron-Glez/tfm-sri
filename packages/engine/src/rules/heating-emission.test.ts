import { describe, expect, it } from 'vitest';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { heatingEmissionRule } from './heating-emission.ts';
import { UNKNOWN_LEVEL } from './rule.ts';

const DAY = 24 * 60;
const wave = (minutes: number) => 20 + 1.5 * Math.sin((2 * Math.PI * minutes) / 180);
const zone = (name: string, offset: number, days: number): SeriesSpec => ({
  installation: `${name}_environment`,
  zone: name,
  metric: 'temperature',
  samples: every(5, 0, days * DAY, (minutes) => wave(minutes) + offset),
});

function evaluate(offsets: Record<string, number>, days = 2) {
  const names = Object.keys(offsets);
  const data = dataset(
    names.map((name) => zone(name, offsets[name] ?? 0, days)),
    days,
  );
  const zones = names.map((name) => seriesOf(data, `${name}_environment`, 'temperature'));
  return heatingEmissionRule.evaluate(data, [zones], thresholds);
}

describe('regla de H-1a', () => {
  it('solo devuelve el 0 y el 2 (D-86)', () => {
    expect(heatingEmissionRule.levels).toEqual([0, 2]);
  });

  it('zonas a temperaturas distintas: control por estancia (2)', () => {
    const result = evaluate({ living_room: 0, kitchen: -2 });
    expect(result.level).toBe(2);
    expect(result.evidence.map((item) => item.value)).toEqual([34, 2]);
    expect(result.evidence[1]?.explanation).toContain('2 °C');
  });

  it('zonas a la par: sin control por estancia (0)', () => {
    expect(evaluate({ living_room: 0, kitchen: 0.3 }).level).toBe(0);
  });

  it('justo en el umbral cuenta como control por estancia', () => {
    const degrees = thresholds.rules['H-1a'].roomControlDegrees;
    expect(evaluate({ living_room: degrees, kitchen: 0 }).level).toBe(2);
  });

  it('con menos horas de uso que el mínimo, o una sola zona, desconocido', () => {
    const oneDay = evaluate({ living_room: 0, kitchen: -2 }, 1);
    expect(oneDay.level).toBe(UNKNOWN_LEVEL);
    expect(oneDay.evidence[0]?.explanation).toContain('Hacen falta 24 h');
    expect(oneDay.evidence[0]?.required).toBe(24);
    expect(evaluate({ living_room: 0 }).level).toBe(UNKNOWN_LEVEL);
  });
});
