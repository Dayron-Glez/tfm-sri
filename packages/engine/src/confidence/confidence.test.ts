import { describe, expect, it } from 'vitest';
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { datasetDays } from '../dataset/select-days.ts';
import { dataset, every, thresholds } from '../kpi/test-series.ts';
import type { ServiceRule } from '../rules/rule.ts';
import { confidenceOf, daySubsamples, levelConfidence, levelConfidences } from './confidence.ts';

const DAY = 24 * 60;
const settings = thresholds.confidence;
const DAYS = Array.from({ length: 10 }, (_, index) => `2026-12-${String(index + 1).padStart(2, '0')}`);

/** Una regla de prueba: nivel 1 si la serie tiene alguna muestra por encima de 0. */
const anyEventRule: ServiceRule = {
  serviceId: 'DE-2',
  requires: RULE_CAPABILITIES['DE-2'],
  levels: [0, 1],
  evaluate: (_dataset, inputs) => ({
    level: inputs.flat().some((series) => series.samples.some((sample) => sample.value > 0)) ? 1 : 0,
    evidence: [],
  }),
};

/** Diez días con un evento de una hora en los días indicados (desde 0). */
function withEventsOn(eventDays: readonly number[]) {
  const data = dataset(
    [
      {
        installation: 'sensor',
        zone: 'bathroom',
        metric: 'contact',
        samples: every(10, 0, 10 * DAY, (minutes) =>
          eventDays.includes(Math.floor(minutes / DAY)) && minutes % DAY >= 600 && minutes % DAY < 660 ? 1 : 0,
        ),
      },
    ],
    10,
  );
  return { data, inputs: [data.series] };
}

describe('daySubsamples', () => {
  const subsamples = daySubsamples(DAYS, settings);

  it('sortea el 80 % de los días, sin repetir y en orden, tantas veces como pide la configuración', () => {
    expect(subsamples).toHaveLength(settings.samples);
    for (const days of subsamples) {
      expect(days).toHaveLength(8);
      expect(new Set(days).size).toBe(8);
      expect([...days].sort()).toEqual(days);
    }
  });

  it('con la misma semilla sale lo mismo, y las submuestras cambian entre sí', () => {
    expect(daySubsamples(DAYS, settings)).toEqual(subsamples);
    expect(new Set(subsamples.map((days) => days.join())).size).toBeGreaterThan(10);
    expect(daySubsamples(DAYS, { ...settings, seed: settings.seed + 1 })).not.toEqual(subsamples);
  });

  it('cada día entra en torno al 80 % de las veces', () => {
    for (const day of DAYS) {
      const share = subsamples.filter((days) => days.includes(day)).length / subsamples.length;
      expect(share).toBeGreaterThan(0.7);
      expect(share).toBeLessThan(0.9);
    }
  });

  it('con un solo día, ese día', () => {
    expect(daySubsamples(['2026-12-01'], { ...settings, samples: 3 })).toEqual([
      ['2026-12-01'],
      ['2026-12-01'],
      ['2026-12-01'],
    ]);
  });
});

describe('levelConfidence', () => {
  it('un nivel que se ve todos los días tiene confianza alta', () => {
    const { data, inputs } = withEventsOn([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(datasetDays(data)).toEqual(DAYS);
    const result = levelConfidence(anyEventRule, data, inputs, 1, thresholds);
    expect(result).toEqual({ confidence: 'alta', agreement: 1, samples: settings.samples, daysPerSample: 8 });
  });

  it('un nivel que depende de un solo día baja a lo que ese día entra en las submuestras', () => {
    const { data, inputs } = withEventsOn([3]);
    const result = levelConfidence(anyEventRule, data, inputs, 1, thresholds);
    expect(result.agreement).toBeGreaterThan(0.7);
    expect(result.agreement).toBeLessThan(0.9);
    expect(result.confidence).toBe('media');
  });

  it('la ventana entera no cambia: las submuestras no tocan el dataset original', () => {
    const { data, inputs } = withEventsOn([3]);
    const before = data.series[0]?.samples.length;
    levelConfidence(anyEventRule, data, inputs, 1, thresholds);
    expect(data.series[0]?.samples.length).toBe(before);
  });
});

describe('levelConfidences', () => {
  it('varias reglas a la vez dan lo mismo que cada una por su cuenta, aunque compartan la serie', () => {
    const { data, inputs } = withEventsOn([3]);
    const noEventRule: ServiceRule = {
      ...anyEventRule,
      evaluate: (dataset, ruleInputs, settings) => {
        const { level } = anyEventRule.evaluate(dataset, ruleInputs, settings);
        return { level: level === 1 ? 0 : 1, evidence: [] };
      },
    };
    const cases = [
      { rule: anyEventRule, inputs, level: 1 },
      { rule: noEventRule, inputs, level: 1 },
      { rule: anyEventRule, inputs, level: 0 },
    ] as const;
    expect(levelConfidences(cases, data, thresholds)).toEqual(
      cases.map(({ rule, level }) => levelConfidence(rule, data, inputs, level, thresholds)),
    );
    expect(levelConfidences([], data, thresholds)).toEqual([]);
  });
});

describe('confidenceOf', () => {
  it('corta en el 90 % y el 70 %', () => {
    expect([0.95, 0.9, 0.8, 0.7, 0.5].map((agreement) => confidenceOf(agreement, settings))).toEqual([
      'alta',
      'alta',
      'media',
      'media',
      'baja',
    ]);
  });
});
