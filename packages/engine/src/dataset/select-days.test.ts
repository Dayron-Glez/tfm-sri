import { describe, expect, it } from 'vitest';
import { activeRuns } from '../kpi/runs.ts';
import { at, dataset, every } from '../kpi/test-series.ts';
import { datasetDays, selectDays } from './select-days.ts';

const DAY = 24 * 60;
const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03'];

// Un calefactor que se enciende de 7:00 a 8:00 cada día y, el día 1, sigue de 23:00 a 1:00 del día 2.
const heater = {
  installation: 'heater',
  installationType: 'heating_emitter' as const,
  zone: 'bathroom',
  metric: 'power' as const,
  maxIntervalSeconds: 600,
  samples: every(5, 0, 3 * DAY, (minutes) => {
    const minuteOfDay = minutes % DAY;
    const onAtNight = minutes >= 23 * 60 && minutes < DAY + 60;
    return (minuteOfDay >= 7 * 60 && minuteOfDay < 8 * 60) || onAtNight ? 1500 : 0;
  }),
};
const full = dataset([heater], 3);
const runsOf = (data: typeof full) => {
  const [series] = data.series;
  return activeRuns(series?.samples ?? [], (watts) => watts > 10, 0, series?.gaps ?? []);
};

describe('datasetDays', () => {
  it('da las fechas locales de la rejilla, en orden', () => {
    expect(datasetDays(full)).toEqual(DAYS);
  });
});

describe('selectDays', () => {
  const selected = selectDays(full, new Set([DAYS[0]!, DAYS[2]!]));
  const [series] = selected.series;

  it('los días que no entran quedan como un hueco excluded, sin muestras ni valores', () => {
    expect(series?.gaps).toEqual([{ from: at(DAY), to: at(2 * DAY), seconds: 86_400, kind: 'excluded' }]);
    expect(series?.samples.some((sample) => sample.ts >= at(DAY) && sample.ts < at(2 * DAY))).toBe(false);
    const dayTwo = series?.buckets.filter((bucket) => bucket.start >= at(DAY) && bucket.start < at(2 * DAY)) ?? [];
    expect(dayTwo.length).toBe(DAY / 5);
    expect(dayTwo.every((bucket) => bucket.value === null && bucket.gap === 'excluded')).toBe(true);
  });

  it('la rejilla y el calendario no cambian, y los días elegidos conservan sus datos', () => {
    expect(selected.calendar).toBe(full.calendar);
    expect(series?.buckets.length).toBe(full.series[0]?.buckets.length);
    expect(series?.buckets.slice(0, DAY / 5)).toEqual(full.series[0]?.buckets.slice(0, DAY / 5));
  });

  it('un tramo que entra en un día quitado se corta, y no une los días de antes y después', () => {
    expect(runsOf(full).map((run) => [run.from, run.ended])).toEqual([
      [at(7 * 60), true],
      [at(23 * 60), true],
      [at(DAY + 7 * 60), true],
      [at(2 * DAY + 7 * 60), true],
    ]);
    expect(runsOf(selected).map((run) => [run.from, run.ended])).toEqual([
      [at(7 * 60), true],
      [at(23 * 60), false],
      [at(2 * DAY + 7 * 60), true],
    ]);
  });

  it('quita justo las muestras de los días excluidos, también del primero y del último', () => {
    const onlyMiddle = selectDays(full, new Set([DAYS[1] ?? '']));
    const samples = full.series[0]?.samples ?? [];
    expect(onlyMiddle.series[0]?.samples).toEqual(
      samples.filter((sample) => sample.ts >= at(DAY) && sample.ts < at(2 * DAY)),
    );
    expect(series?.samples).toEqual(samples.filter((sample) => sample.ts < at(DAY) || sample.ts >= at(2 * DAY)));
  });

  it('con todos los días, devuelve el mismo dataset', () => {
    expect(selectDays(full, new Set(DAYS))).toBe(full);
  });
});
