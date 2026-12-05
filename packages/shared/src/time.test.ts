import { describe, expect, it } from 'vitest';
import { addDays, localDateTime, localMidnight, localTime } from './time.ts';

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

describe('localDateTime', () => {
  it('una hora local de invierno y otra de verano', () => {
    expect(new Date(localDateTime('2026-11-09 13:05:00', MADRID)).toISOString()).toBe('2026-11-09T12:05:00.000Z');
    expect(new Date(localDateTime('2026-07-01T08:30', MADRID)).toISOString()).toBe('2026-07-01T06:30:00.000Z');
  });

  it('el día del cambio de hora, antes y después', () => {
    expect(new Date(localDateTime('2026-03-29 01:55:00', MADRID)).toISOString()).toBe('2026-03-29T00:55:00.000Z');
    expect(new Date(localDateTime('2026-03-29 03:05:00', MADRID)).toISOString()).toBe('2026-03-29T01:05:00.000Z');
    expect(new Date(localDateTime('2026-10-25 03:05:00', MADRID)).toISOString()).toBe('2026-10-25T02:05:00.000Z');
  });

  it('la hora que se repite al atrasar el reloj: la primera, o la segunda si se pide', () => {
    expect(new Date(localDateTime('2026-10-25 02:30:00', MADRID)).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(new Date(localDateTime('2026-10-25 02:30:00', MADRID, 'second')).toISOString()).toBe(
      '2026-10-25T01:30:00.000Z',
    );
    expect(localDateTime('2026-11-09 13:05:00', MADRID, 'second')).toBe(localDateTime('2026-11-09 13:05:00', MADRID));
  });

  it('la hora que no existe al adelantarlo es la de después', () => {
    expect(new Date(localDateTime('2026-03-29 02:30:00', MADRID)).toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('rechaza otro formato y las fechas u horas imposibles', () => {
    expect(() => localDateTime('09/11/2026 13:05', MADRID)).toThrow('AAAA-MM-DD hh:mm:ss');
    for (const impossible of ['2026-11-31 10:00:00', '2026-02-30 12:05', '2026-11-09 24:30:00']) {
      expect(() => localDateTime(impossible, MADRID)).toThrow('imposible');
    }
  });
});
