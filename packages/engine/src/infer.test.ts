import { describe, expect, it } from 'vitest';
import type { Applicability, RuleUnit, ServiceApplicability } from './applicability.ts';
import type { Dataset } from './dataset/dataset.ts';
import { inferLevels } from './infer.ts';
import { dataset, every, thresholds, type SeriesSpec } from './kpi/test-series.ts';
import { UNKNOWN_LEVEL } from './rules/rule.ts';
import { windowHeatingRule } from './rules/window-heating.ts';

const DAY = 24 * 60;
const SEVEN = 7 * 60;
const DAYS = 6;
const between = (from: number, to: number) => (minutes: number) => minutes % DAY >= from && minutes % DAY < to;

/** El calefactor del baño para al minuto de abrir la ventana, cada día. */
const specs: SeriesSpec[] = [
  {
    installation: 'heater',
    installationType: 'heating_emitter',
    zone: 'bathroom',
    metric: 'power',
    maxIntervalSeconds: 120,
    samples: every(1, 0, DAYS * DAY, (minutes) => (between(SEVEN, SEVEN + 21)(minutes) ? 1500 : 3)),
  },
  {
    installation: 'bathroom_environment',
    zone: 'bathroom',
    metric: 'contact',
    maxIntervalSeconds: 120,
    samples: every(1, 0, DAYS * DAY, (minutes) => (between(SEVEN + 20, SEVEN + 30)(minutes) ? 0 : 1)),
  },
];

const unit: RuleUnit = { id: 'heater', zones: ['bathroom'], equipment: 'heater', origin: 'measured' };
const service = (serviceId: string, units: RuleUnit[]): ServiceApplicability => ({
  serviceId,
  state: 'rule',
  presence: { present: true, source: 'installations', installations: [] },
  coverage: { units, toInstall: [] },
});
const applicability = (units: RuleUnit[]): Applicability => ({
  building: 'test',
  services: [service('DE-2', units), service('MC-3', [])],
  warnings: [],
});

const simulated = (data: Dataset): Dataset => ({
  ...data,
  series: data.series.map((series) => ({ ...series, point: { ...series.point, origin: 'simulated' } })),
});

describe('inferLevels', () => {
  const data = dataset(specs, DAYS);

  it('ejecuta cada regla en cada unidad de la aplicabilidad, con su confianza y sus series', () => {
    const inference = inferLevels(data, applicability([unit]), thresholds, [windowHeatingRule]);
    expect(inference).toMatchObject({ building: 'test', days: DAYS });
    expect(inference.results).toHaveLength(1);
    const [result] = inference.results;
    expect(result).toMatchObject({
      serviceId: 'DE-2',
      unit,
      level: 1,
      usesSimulatedData: false,
    });
    expect(result?.series.map((point) => `${point.installation}/${point.metric}`).sort()).toEqual([
      'bathroom_environment/contact',
      'heater/power',
    ]);
    expect(result?.evidence.length).toBeGreaterThan(0);
  });

  it('da la cobertura de datos de la serie que menos tiene de las que usa la regla', () => {
    const [full] = inferLevels(data, applicability([unit]), thresholds, [windowHeatingRule]).results;
    expect(full?.dataCoverage).toBeCloseTo(1, 3);
    // La ventana pierde el último día entero.
    const [heater, contact] = specs;
    const lastDayOff = (spec: SeriesSpec): SeriesSpec => ({
      ...spec,
      samples: spec.samples.filter(([minutes]) => minutes < (DAYS - 1) * DAY),
    });
    const gappy = dataset([lastDayOff(heater!), contact!], DAYS);
    const [partial] = inferLevels(gappy, applicability([unit]), thresholds, [windowHeatingRule]).results;
    expect(partial?.dataCoverage).toBeCloseTo((DAYS - 1) / DAYS, 2);
  });

  it('con 6 días y un mínimo de 5 aperturas, las submuestras de 5 días aún dan el mismo nivel', () => {
    const [result] = inferLevels(data, applicability([unit]), thresholds, [windowHeatingRule]).results;
    expect(result).toMatchObject({ agreement: 1, confidence: 'alta' });
  });

  it('un nivel desconocido también tiene confianza: la de seguir sin saberse', () => {
    const short = dataset(
      specs.map((spec) => ({ ...spec, samples: spec.samples.filter(([minutes]) => minutes < 3 * DAY) })),
      3,
    );
    const [result] = inferLevels(short, applicability([unit]), thresholds, [windowHeatingRule]).results;
    expect(result).toMatchObject({ level: UNKNOWN_LEVEL, confidence: 'alta' });
  });

  it('marca el resultado si usa alguna serie simulada', () => {
    const simulatedUnit: RuleUnit = { ...unit, origin: 'simulated' };
    const [result] = inferLevels(simulated(data), applicability([simulatedUnit]), thresholds, [
      windowHeatingRule,
    ]).results;
    expect(result?.usesSimulatedData).toBe(true);
  });

  it('sin unidades, sin resultados', () => {
    expect(inferLevels(data, applicability([]), thresholds, [windowHeatingRule]).results).toEqual([]);
  });
});
