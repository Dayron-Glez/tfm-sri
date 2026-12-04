import { describe, expect, it } from 'vitest';
import { addDays, localMidnight, localTime } from './time.ts';

describe('addDays', () => {
  it('cuenta días de calendario, también al cambiar de mes y de año', () => {
    expect(addDays('2026-11-28', 7)).toBe('2026-12-05');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-12-05', -7)).toBe('2026-11-28');
    // El día del cambio de hora sigue siendo un día.
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
  });
});

const MADRID = 'Europe/Madrid';

describe('localMidnight', () => {
  it('en invierno, Madrid va una hora por delante de UTC', () => {
    expect(new Date(localMidnight('2026-11-21', MADRID)).toISOString()).toBe('2026-11-20T23:00:00.000Z');
  });

  it('en verano, dos horas', () => {
    expect(new Date(localMidnight('2026-07-01', MADRID)).toISOString()).toBe('2026-06-30T22:00:00.000Z');
  });

  it('los días de cambio de hora empiezan con el desfase de la víspera', () => {
    for (const date of ['2026-03-29', '2026-10-25']) {
      const start = localMidnight(date, MADRID);
      expect(localTime(start, MADRID)).toMatchObject({ date, minuteOfDay: 0 });
    }
  });

  it('en UTC coincide con la medianoche UTC, y rechaza otro formato', () => {
    expect(localMidnight('2026-12-02', 'UTC')).toBe(Date.parse('2026-12-02T00:00:00Z'));
    expect(() => localMidnight('02/12/2026', MADRID)).toThrow('AAAA-MM-DD');
  });
});
