import { loadScenarioDiary, loadThresholds } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { calendarSlots, diaryPeriods, isoWeek } from './calendar.ts';
import { gridStarts } from './resample.ts';

const fiveMinutes = 5 * 60_000;
const bands = loadThresholds().dataset.bands;
const periods = diaryPeriods(loadScenarioDiary(), 'seville-house');
const slotsBetween = (from: string, to: string) =>
  calendarSlots(
    gridStarts({ from: Date.parse(from), to: Date.parse(to), stepMs: fiveMinutes }),
    'Europe/Madrid',
    bands,
    periods,
  );
const slotsOn = (date: string, slots: ReturnType<typeof slotsBetween>) => slots.filter((slot) => slot.date === date);

describe('calendario en hora local (D-75)', () => {
  it('el día del cambio al horario de invierno tiene 25 h (25/10/2026)', () => {
    const slots = slotsBetween('2026-10-24T20:00:00Z', '2026-10-26T02:00:00Z');
    expect(slotsOn('2026-10-25', slots)).toHaveLength(25 * 12);
    // De 2:00 a 3:00 se repite: la primera vez en verano (UTC+2) y la segunda en invierno (UTC+1).
    expect(slots.filter((slot) => slot.date === '2026-10-25' && slot.minuteOfDay === 150)).toHaveLength(2);
  });

  it('el día del cambio al horario de verano tiene 23 h (28/03/2027)', () => {
    const slots = slotsBetween('2027-03-27T20:00:00Z', '2027-03-29T02:00:00Z');
    expect(slotsOn('2027-03-28', slots)).toHaveLength(23 * 12);
    expect(slots.some((slot) => slot.date === '2027-03-28' && slot.minuteOfDay === 150)).toBe(false);
  });

  it('el día, la franja y la semana son los de la hora local', () => {
    // 23:30 UTC del 26/11 son las 00:30 del 27/11 en Madrid.
    const [slot] = slotsBetween('2026-11-26T23:30:00Z', '2026-11-26T23:35:00Z');
    expect(slot).toMatchObject({
      date: '2026-11-27',
      weekday: 5,
      minuteOfDay: 30,
      band: 'madrugada',
      isoWeek: '2026-W48',
    });
  });

  it('semana ISO: la del jueves, también al cambiar de año', () => {
    expect(isoWeek('2026-11-26')).toBe('2026-W48');
    expect(isoWeek('2027-01-01')).toBe('2026-W53');
    expect(isoWeek('2027-01-04')).toBe('2027-W01');
  });

  it('cada intervalo sabe en qué periodo del diario cae', () => {
    const [calibration] = slotsBetween('2026-11-25T12:00:00Z', '2026-11-25T12:05:00Z');
    const [before] = slotsBetween('2026-11-20T12:00:00Z', '2026-11-20T12:05:00Z');
    expect(calibration?.period?.expected).toBe('calibracion');
    expect(before?.period).toBeNull();
  });
});
