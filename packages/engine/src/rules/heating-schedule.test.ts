import { describe, expect, it } from 'vitest';
import { dataset, every, seriesOf, thresholds, type SeriesSpec } from '../kpi/test-series.ts';
import { heatingScheduleRule } from './heating-schedule.ts';
import { UNKNOWN_LEVEL } from './rule.ts';

const DAY = 24 * 60;

/** Un calefactor que arranca cada día a la hora dada (en minutos) y se queda una hora en marcha. */
const heater = (startMinutes: readonly number[]): SeriesSpec => ({
  installation: 'heater',
  installationType: 'heating_emitter',
  zone: 'bathroom',
  metric: 'power',
  maxIntervalSeconds: 120,
  samples: every(1, 0, startMinutes.length * DAY, (minutes) => {
    const start = startMinutes[Math.floor(minutes / DAY)] ?? 0;
    const minuteOfDay = minutes % DAY;
    return minuteOfDay >= start && minuteOfDay < start + 60 ? 1500 : 0;
  }),
});
const temperature: SeriesSpec = {
  installation: 'bathroom_environment',
  zone: 'bathroom',
  metric: 'temperature',
  samples: every(5, 0, 6 * DAY, () => 20),
};

function evaluate(specs: readonly SeriesSpec[], days: number) {
  const data = dataset(specs, days);
  return heatingScheduleRule.evaluate(data, [data.series], thresholds);
}

describe('regla de MC-3', () => {
  it('arranca cada día a la misma hora: horario (1)', () => {
    const result = evaluate([heater([420, 420, 425, 420, 415, 420])], 6);
    expect(result.level).toBe(1);
    expect(result.evidence.map((item) => item.kpi)).toEqual([
      'días con arranques',
      'dispersión de la hora de arranque (min)',
      'parte de los días a la hora habitual',
    ]);
  });

  it('arranca a horas distintas: a mano (0)', () => {
    const result = evaluate([heater([360, 510, 435, 600, 400, 560])], 6);
    expect(result.level).toBe(0);
    expect(result.evidence[1]?.explanation).toContain('Se enciende a mano');
  });

  it('con arranques en menos días que el mínimo, desconocido', () => {
    const result = evaluate([heater([420, 420, 420])], 3);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.explanation).toContain(`Hacen falta ${thresholds.rules['MC-3'].minDays}`);
    expect(result.evidence[0]?.required).toBe(thresholds.rules['MC-3'].minDays);
  });

  it('solo con temperaturas, sin potencia ni estado del equipo, desconocido (D-86)', () => {
    const result = evaluate([temperature], 6);
    expect(result.level).toBe(UNKNOWN_LEVEL);
    expect(result.evidence[0]?.kpi).toBe('serie del equipo');
  });
});
