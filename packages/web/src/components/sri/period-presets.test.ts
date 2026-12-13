import { describe, expect, it } from 'vitest';
import {
  MAX_WINDOW_DAYS,
  buildingToday,
  calendarBounds,
  dateToDay,
  dayMark,
  dayToDate,
  lastSelectableDay,
  latestPickableDay,
  matchingPreset,
  monthFromIndex,
  monthIndex,
  monthsCaption,
  nextRange,
  periodForDatabase,
  periodPresets,
  periodToRange,
  periodTriggerLabel,
  rangeProblem,
  rangeSummary,
  resolvePeriod,
  shownRange,
  windowDays,
} from './period-presets.ts';

// El 12/12/2026 es sábado.
const TODAY = '2026-12-12';

const windows = (today: string) => Object.fromEntries(periodPresets(today).map((preset) => [preset.id, preset.window]));

describe('periodos rápidos', () => {
  it('relativos a hoy, de días completos ya cerrados', () => {
    expect(periodPresets(TODAY).map((preset) => preset.label)).toEqual([
      'Últimos 7 días',
      'Últimos 14 días',
      'Últimos 30 días',
      'Semana pasada',
      'Mes pasado',
    ]);
    expect(windows(TODAY)).toEqual({
      'last-7': { from: '2026-12-05', to: '2026-12-12' },
      'last-14': { from: '2026-11-28', to: '2026-12-12' },
      'last-30': { from: '2026-11-12', to: '2026-12-12' },
      'last-week': { from: '2026-11-30', to: '2026-12-07' },
      'last-month': { from: '2026-11-01', to: '2026-12-01' },
    });
  });

  it('el de por defecto no lleva fechas; los demás se guardan como fechas fijas', () => {
    const [byDefault, ...rest] = periodPresets(TODAY);
    expect(byDefault!.period).toEqual({});
    for (const preset of rest) expect(preset.period).toEqual(preset.window);
  });

  it('la semana pasada va de lunes a domingo, también un lunes y un domingo', () => {
    expect(windows('2026-12-14')['last-week']).toEqual({ from: '2026-12-07', to: '2026-12-14' });
    expect(windows('2026-12-13')['last-week']).toEqual({ from: '2026-11-30', to: '2026-12-07' });
  });

  it('el mes pasado cruza el año', () => {
    expect(windows('2027-01-01')['last-month']).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(windows('2027-03-31')['last-month']).toEqual({ from: '2027-02-01', to: '2027-03-01' });
  });

  it('ninguno pasa de 62 días ni acaba después de hoy', () => {
    for (const today of ['2026-12-12', '2027-01-01', '2027-03-01', '2027-08-31']) {
      for (const { window } of periodPresets(today)) {
        expect(window.to <= today).toBe(true);
        const days = windowDays(window.from, window.to);
        expect(days).toBeGreaterThanOrEqual(1);
        expect(days).toBeLessThanOrEqual(MAX_WINDOW_DAYS);
        expect(rangeProblem(periodToRange(window, today), 'sri_real', today)).toBeUndefined();
      }
    }
  });
});

describe('hoy', () => {
  it('en la zona del edificio, no en la del navegador', () => {
    expect(buildingToday(new Date('2026-12-08T23:30:00Z'), 'Europe/Madrid')).toBe('2026-12-09');
    expect(buildingToday(new Date('2026-12-09T04:30:00Z'), 'America/New_York')).toBe('2026-12-08');
  });
});

describe('periodo del hash', () => {
  it('se resuelve como en la API: sin hasta, hoy; sin desde, 7 días antes', () => {
    expect(resolvePeriod({}, TODAY)).toEqual({ from: '2026-12-05', to: '2026-12-12' });
    expect(resolvePeriod({ to: '2026-12-08' }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-08' });
    expect(resolvePeriod({ from: '2026-12-01' }, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-12' });
  });

  it('el disparador dice el nombre del periodo rápido si las fechas coinciden', () => {
    expect(periodTriggerLabel({}, TODAY)).toBe('Últimos 7 días');
    // Lo que deja «Ampliar a 14 días» con la ventana por defecto.
    expect(periodTriggerLabel({ from: '2026-11-28', to: '2026-12-12' }, TODAY)).toBe('Últimos 14 días');
    expect(periodTriggerLabel({ from: '2026-12-05', to: '2026-12-12' }, TODAY)).toBe('Últimos 7 días');
    expect(periodTriggerLabel({ from: '2026-11-30', to: '2026-12-07' }, TODAY)).toBe('Semana pasada');
    expect(periodTriggerLabel({ from: '2026-11-29', to: '2026-12-06' }, TODAY)).toBe('29/11/2026 – 5/12/2026');
    // Un enlace de otro día deja de coincidir y enseña sus fechas.
    expect(periodTriggerLabel({ from: '2026-11-28', to: '2026-12-12' }, '2026-12-13')).toBe('28/11/2026 – 11/12/2026');
  });

  it('matchingPreset no encuentra nada fuera de los periodos rápidos', () => {
    expect(matchingPreset({ from: '2026-12-01', to: '2026-12-03' }, TODAY)).toBeUndefined();
  });

  it('pasa a días incluidos para el calendario', () => {
    expect(periodToRange({}, TODAY)).toEqual({ from: '2026-12-05', to: '2026-12-11' });
    expect(periodToRange({ from: '2026-11-28', to: '2026-12-12' }, TODAY)).toEqual({
      from: '2026-11-28',
      to: '2026-12-11',
    });
  });
});

describe('rango del calendario', () => {
  it('primer clic, el principio; segundo, el final', () => {
    const start = nextRange(undefined, '2026-12-01');
    expect(start).toEqual({ from: '2026-12-01' });
    expect(nextRange(start, '2026-12-01')).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(nextRange(start, '2026-12-08')).toEqual({ from: '2026-12-01', to: '2026-12-08' });
  });

  it('un día anterior al principio o un rango ya completo empiezan otro', () => {
    expect(nextRange({ from: '2026-12-05' }, '2026-12-01')).toEqual({ from: '2026-12-01' });
    expect(nextRange({ from: '2026-12-01', to: '2026-12-08' }, '2026-12-10')).toEqual({ from: '2026-12-10' });
  });

  it('en la base real el último día es ayer; en la simulada no hay tope', () => {
    expect(lastSelectableDay('sri_real', TODAY)).toBe('2026-12-11');
    expect(lastSelectableDay('sri_sim', TODAY)).toBeUndefined();
  });

  it('mientras se elige el final, no más de 62 días desde el principio', () => {
    expect(latestPickableDay(undefined, 'sri_real', TODAY)).toBe('2026-12-11');
    expect(latestPickableDay({ from: '2026-12-01', to: '2026-12-03' }, 'sri_sim', TODAY)).toBeUndefined();
    expect(latestPickableDay({ from: '2026-12-01' }, 'sri_sim', TODAY)).toBe('2027-01-31');
    expect(latestPickableDay({ from: '2026-12-01' }, 'sri_real', TODAY)).toBe('2026-12-11');
    expect(latestPickableDay({ from: '2026-09-01' }, 'sri_real', TODAY)).toBe('2026-11-01');
    expect(windowDays('2026-09-01', '2026-11-02')).toBe(MAX_WINDOW_DAYS);
  });

  it('solo se aplica lo que la API acepta', () => {
    expect(rangeProblem(undefined, 'sri_real', TODAY)).toBe('Elige el primer día y el último.');
    expect(rangeProblem({ from: '2026-12-01' }, 'sri_real', TODAY)).toBe('Elige el último día.');
    expect(rangeProblem({ from: '2026-12-01', to: '2026-12-12' }, 'sri_real', TODAY)).toMatch(/como mucho, ayer/);
    expect(rangeProblem({ from: '2026-12-01', to: '2026-12-12' }, 'sri_sim', TODAY)).toBeUndefined();
    expect(rangeProblem({ from: '2026-12-11', to: '2026-12-11' }, 'sri_real', TODAY)).toBeUndefined();
    expect(rangeProblem({ from: '2026-09-01', to: '2026-11-01' }, 'sri_real', TODAY)).toBeUndefined();
    expect(rangeProblem({ from: '2026-09-01', to: '2026-11-02' }, 'sri_real', TODAY)).toBe(
      'La ventana no puede pasar de 62 días.',
    );
  });

  it('al pasar a la base real, una ventana con días de hoy en adelante vuelve a la de por defecto', () => {
    const future = { from: '2026-12-20', to: '2027-01-03' };
    expect(periodForDatabase(future, 'sri_real', TODAY)).toEqual({ from: undefined, to: undefined });
    expect(periodForDatabase(future, 'sri_sim', TODAY)).toEqual(future);
    expect(periodForDatabase({ from: '2026-12-05', to: '2026-12-13' }, 'sri_real', TODAY)).toEqual({
      from: undefined,
      to: undefined,
    });
    const lastWeek = { from: '2026-11-30', to: '2026-12-07' };
    expect(periodForDatabase(lastWeek, 'sri_real', TODAY)).toEqual(lastWeek);
    expect(periodForDatabase({}, 'sri_real', TODAY)).toEqual({ from: undefined, to: undefined });
  });

  it('resume el rango con sus días', () => {
    expect(rangeSummary({ from: '2026-11-28', to: '2026-12-11' })).toBe('28 nov – 11 dic · 14 días');
    expect(rangeSummary({ from: '2026-12-07', to: '2026-12-07' })).toBe('7 dic · 1 día');
  });

  it('los días van y vuelven del calendario sin moverse', () => {
    for (const day of ['2026-10-25', '2026-03-29', '2026-12-31', '2027-01-01', '2028-02-29']) {
      const date = dayToDate(day);
      expect(date.getHours()).toBe(0);
      expect(dateToDay(date)).toBe(day);
    }
  });
});

describe('meses del calendario', () => {
  it('dice los meses que se ven, con el año', () => {
    expect(monthsCaption(new Date(2026, 10, 1), 2)).toBe('noviembre y diciembre de 2026');
    expect(monthsCaption(new Date(2026, 11, 1), 2)).toBe('diciembre de 2026 y enero de 2027');
    expect(monthsCaption(new Date(2026, 11, 1), 1)).toBe('diciembre de 2026');
  });
});

describe('meses del calendario', () => {
  it('el número seguido ida y vuelta, también al cruzar el año', () => {
    expect(monthIndex(new Date(2026, 11, 31))).toBe(2026 * 12 + 11);
    expect(monthFromIndex(2026 * 12 + 11)).toEqual(new Date(2026, 11, 1));
    expect(monthFromIndex(monthIndex(new Date(2027, 0, 15)))).toEqual(new Date(2027, 0, 1));
  });
});

describe('límites del calendario', () => {
  const range = { from: '2026-12-05', to: '2026-12-11' };

  it('en la base real, hasta el mes de ayer, y con dos meses el primero es el anterior', () => {
    // Hoy es el 12/12: ayer, el 11/12.
    const bounds = calendarBounds(range, TODAY, '2026-12-11', 2);
    expect(bounds).toEqual({
      firstYear: 2025,
      lastYear: 2026,
      firstMonth: 2025 * 12,
      lastFirstMonth: 2026 * 12 + 10,
    });
  });

  it('con un solo mes, el primero puede ser el último', () => {
    expect(calendarBounds(range, TODAY, '2026-12-11', 1).lastFirstMonth).toBe(2026 * 12 + 11);
  });

  it('sin tope (la simulada), hasta el año que viene', () => {
    const bounds = calendarBounds(range, TODAY, undefined, 2);
    expect(bounds.lastYear).toBe(2027);
    expect(bounds.lastFirstMonth).toBe(2027 * 12 + 10);
  });

  it('el rango marcado siempre cabe, aunque sea de otro año', () => {
    const old = calendarBounds({ from: '2023-03-01', to: '2023-03-09' }, TODAY, '2026-12-11', 2);
    expect(old.firstYear).toBe(2023);
    const future = calendarBounds({ from: '2029-03-01' }, TODAY, undefined, 2);
    expect(future.lastYear).toBe(2029);
  });
});

describe('vista previa del rango', () => {
  const half = { from: '2026-12-03' };

  it('mientras falta el último día, el rango llega hasta el día bajo el ratón', () => {
    expect(shownRange(half, '2026-12-08', '2026-12-11')).toEqual({ from: '2026-12-03', to: '2026-12-08' });
  });

  it('sin vista previa si el día empezaría otro rango o no se puede marcar', () => {
    expect(shownRange(half, '2026-12-01', '2026-12-11')).toBe(half);
    expect(shownRange(half, '2026-12-12', '2026-12-11')).toBe(half);
    expect(shownRange(half, undefined, '2026-12-11')).toBe(half);
  });

  it('con el rango completo, el ratón no cambia nada', () => {
    const full = { from: '2026-12-03', to: '2026-12-05' };
    expect(shownRange(full, '2026-12-09', undefined)).toBe(full);
    expect(shownRange(undefined, '2026-12-09', undefined)).toBeUndefined();
  });
});

describe('marca de cada día', () => {
  const range = { from: '2026-12-03', to: '2026-12-05' };

  it('extremos, días de en medio y fuera del rango', () => {
    expect(dayMark('2026-12-03', range)).toBe('start');
    expect(dayMark('2026-12-04', range)).toBe('middle');
    expect(dayMark('2026-12-05', range)).toBe('end');
    expect(dayMark('2026-12-02', range)).toBeUndefined();
    expect(dayMark('2026-12-06', range)).toBeUndefined();
  });

  it('un rango de un día, o a medias, es un solo día', () => {
    expect(dayMark('2026-12-03', { from: '2026-12-03', to: '2026-12-03' })).toBe('single');
    expect(dayMark('2026-12-03', { from: '2026-12-03' })).toBe('single');
    expect(dayMark('2026-12-04', { from: '2026-12-03' })).toBeUndefined();
  });

  it('sin rango, nada', () => {
    expect(dayMark('2026-12-03', undefined)).toBeUndefined();
  });
});
