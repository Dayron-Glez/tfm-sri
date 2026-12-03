import { loadIngestSettings, loadMaps, loadProfile, loadScenario, parseScenarioDiary, type Reading } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { assertBackfillDatabase, runBackfill } from './backfill-run.ts';
import { expectedSeries, externalGap, findGaps, networkDownInGap } from './series.ts';

const profile = loadProfile('seville-house');
const maps = loadMaps();
const settings = loadIngestSettings();
const from = new Date('2026-12-01T00:00:00Z');
const to = new Date('2026-12-02T00:00:00Z');

async function oneDay(seed?: number): Promise<Reading[]> {
  const readings: Reading[] = [];
  await runBackfill(
    {
      profile,
      scenario: loadScenario('basic_house'),
      maps,
      settings,
      from,
      to,
      stepSeconds: 5,
      ...(seed ? { seed } : {}),
    },
    { reading: (reading) => readings.push(reading), raw: () => {}, flush: async () => {} },
  );
  return readings;
}

describe('findGaps', () => {
  const minute = 60_000;
  it('cuenta el principio y el final de la ventana', () => {
    expect(findGaps([10 * minute, 12 * minute], 0, 30 * minute, 300)).toEqual([
      { from: 0, to: 10 * minute, seconds: 600 },
      { from: 12 * minute, to: 30 * minute, seconds: 1080 },
    ]);
  });

  it('una serie sin datos es un único hueco', () => {
    expect(findGaps([], 0, 10 * minute, 60)).toHaveLength(1);
  });
});

describe('networkDownInGap (D-70)', () => {
  const minute = 60_000;
  const gap = { from: 10 * minute, to: 70 * minute, seconds: 3600 };

  it('cuenta solo los tramos sin red dentro del hueco', () => {
    const changes = [
      { at: 0, state: 'reading' as const },
      { at: 11 * minute, state: 'network-down' as const },
      { at: 67 * minute, state: 'reading' as const },
    ];
    expect(networkDownInGap(gap, changes)).toEqual({ seconds: 56 * 60, lastEndedAt: 67 * minute });
  });

  it('los tramos con el equipo caído y la red presente no cuentan', () => {
    const changes = [
      { at: 11 * minute, state: 'network-down' as const },
      { at: 30 * minute, state: 'device-down' as const },
      { at: 69 * minute, state: 'reading' as const },
    ];
    expect(networkDownInGap(gap, changes)).toEqual({ seconds: 19 * 60, lastEndedAt: 30 * minute });
  });

  it('un corte que sigue al final de la ventana llega hasta el final del hueco', () => {
    const changes = [{ at: 5 * minute, state: 'network-down' as const }];
    expect(networkDownInGap(gap, changes)).toEqual({ seconds: 3600, lastEndedAt: 70 * minute });
  });

  it('sin cambios de estado, no se sabe nada', () => {
    expect(networkDownInGap(gap, [])).toEqual({ seconds: 0, lastEndedAt: null });
  });
});

describe('externalGap (D-70)', () => {
  const minute = 60_000;
  const gap = { from: 10 * minute, to: 70 * minute, seconds: 3600 };
  const downUntil = (end: number) => [
    { at: 11 * minute, state: 'network-down' as const },
    { at: end, state: 'reading' as const },
  ];

  it('es ajeno si el resto del hueco no pasa de la recuperación máxima', () => {
    expect(externalGap(gap, downUntil(67 * minute), 300, 100 * minute)).toEqual({
      networkSeconds: 56 * 60,
      recoverySeconds: 3 * 60,
    });
  });

  it('no lo es si el sistema tarda más en volver a leer, o si no faltó la red', () => {
    expect(externalGap(gap, downUntil(60 * minute), 300, 100 * minute)).toBeNull();
    expect(externalGap(gap, [], 300, 100 * minute)).toBeNull();
  });

  it('un corte que sigue al final de la ventana aún no tiene recuperación', () => {
    const atEnd = { from: 10 * minute, to: 100 * minute, seconds: 5400 };
    expect(externalGap(atEnd, [{ at: 9 * minute, state: 'network-down' }], 300, 100 * minute)).toEqual({
      networkSeconds: 5400,
      recoverySeconds: null,
    });
  });
});

describe('backfill de un día de la vivienda', async () => {
  const readings = await oneDay();

  it('produce todas las series esperadas, con el origin del perfil', () => {
    for (const series of expectedSeries(profile, maps)) {
      const ofSeries = readings.filter(
        (reading) => reading.installation === series.installation.id && reading.metric === series.metric,
      );
      expect(ofSeries.length, `${series.installation.id}/${series.metric}`).toBeGreaterThan(0);
      expect(ofSeries.every((reading) => reading.origin === series.installation.origin)).toBe(true);
    }
  });

  it('no deja huecos mayores que el latido o el sondeo × la tolerancia', () => {
    for (const series of expectedSeries(profile, maps)) {
      const timestamps = readings
        .filter((reading) => reading.installation === series.installation.id && reading.metric === series.metric)
        .map((reading) => Date.parse(reading.ts));
      const gaps = findGaps(
        timestamps,
        from.getTime(),
        to.getTime(),
        series.maxIntervalSeconds * settings.gapTolerance,
      );
      expect(gaps, `${series.installation.id}/${series.metric}`).toEqual([]);
    }
  });

  it('el tiempo exterior llega a horas de 15 min, como de la API', () => {
    const weather = readings.filter((reading) => reading.installation === 'weather');
    expect(
      weather.every((reading) => reading.ts.endsWith(':00:00.000Z') || /:(15|30|45):00\.000Z$/.test(reading.ts)),
    ).toBe(true);
  });

  it('es reproducible con la misma semilla', async () => {
    const again = await oneDay();
    expect(again.length).toBe(readings.length);
    expect(again.slice(0, 50)).toEqual(readings.slice(0, 50));
  });
});

describe('backfill con un escenario que sigue el diario (D-92)', () => {
  const journal = { ...loadScenario('basic_house'), id: 'journal', diary: true };
  const run = (diary?: string) =>
    runBackfill(
      {
        profile,
        scenario: journal,
        ...(diary === undefined
          ? {}
          : {
              diary: parseScenarioDiary(
                `desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion\n${diary}`,
                'test',
              ),
            }),
        maps,
        settings,
        from,
        to: new Date(from.getTime() + 60_000),
        stepSeconds: 5,
      },
      { reading: () => {}, raw: () => {}, flush: async () => {} },
    );

  it('pasa el diario a la simulación', async () => {
    await expect(run()).rejects.toThrow(/diario/);
    await expect(run('2026-12-01;2026-12-01;seville-house;*;L-1a;3;x')).rejects.toThrow(/no está implementado/);
    await expect(run('2026-12-01;2026-12-01;seville-house;*;L-1a;2;x')).resolves.toMatchObject({});
  });
});

describe('salvaguarda del backfill (D-11)', () => {
  it('solo escribe en sri_sim', () => {
    expect(() => assertBackfillDatabase('sri_real')).toThrow(/sri_sim/);
    expect(() => assertBackfillDatabase('sri_sim')).not.toThrow();
  });
});
