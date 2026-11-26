// Calendario de la rejilla en la hora local del perfil, con los cambios de hora
// (D-75): día, semana ISO, franja y periodo del diario de escenarios.
import { WHOLE_BUILDING, localTime, type DiaryEntry, type TimeBand, type Timestamp } from '@sri/shared';

const DAY_MS = 86_400_000;

export interface CalendarSlot {
  start: Timestamp;
  /** Fecha local, «2026-11-26». */
  date: string;
  /** Semana ISO de la fecha local, «2026-W48». */
  isoWeek: string;
  /** 0 = domingo. */
  weekday: number;
  minuteOfDay: number;
  /** id de la franja de `config/umbrales.yaml`. */
  band: string;
  /** La fila del diario de todo el edificio que cubre la fecha (calibración o referencia), si hay. */
  period: DiaryEntry | null;
}

export function isoWeek(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const midnight = Date.UTC(year, month - 1, day);
  const mondayBased = (new Date(midnight).getUTCDay() + 6) % 7;
  // La semana ISO es la de su jueves.
  const thursday = midnight + (3 - mondayBased) * DAY_MS;
  const weekYear = new Date(thursday).getUTCFullYear();
  const week = Math.floor((thursday - Date.UTC(weekYear, 0, 1)) / DAY_MS / 7) + 1;
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

/** Las filas del diario que marcan el periodo de un edificio («*» en zona y servicio). */
export function diaryPeriods(diary: readonly DiaryEntry[], building: string): DiaryEntry[] {
  return diary.filter(
    (entry) => entry.building === building && entry.zone === WHOLE_BUILDING && entry.service === WHOLE_BUILDING,
  );
}

export function calendarSlots(
  starts: readonly Timestamp[],
  timeZone: string,
  bands: readonly TimeBand[],
  periods: readonly DiaryEntry[],
): CalendarSlot[] {
  return starts.map((start) => {
    const local = localTime(start, timeZone);
    const band = bands.find((candidate) => local.minuteOfDay >= candidate.from && local.minuteOfDay < candidate.to);
    return {
      start,
      date: local.date,
      isoWeek: isoWeek(local.date),
      weekday: local.weekday,
      minuteOfDay: local.minuteOfDay,
      band: band?.id ?? '',
      period: periods.find((entry) => entry.from <= local.date && local.date <= entry.to) ?? null,
    };
  });
}
