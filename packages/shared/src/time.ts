// Hora local de un instante con Intl (sin librerías de fechas): la usan el
// simulador y el calendario del dataset del motor.
/** Milisegundos desde 1970 (como `Date.now()`). */
export type Timestamp = number;

export interface LocalTime {
  /** «2026-11-08» */
  date: string;
  minuteOfDay: number;
  /** 0 = domingo */
  weekday: number;
  dayOfYear: number;
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const formatterByTimeZone = new Map<string, Intl.DateTimeFormat>();

export function localTime(timestamp: Timestamp, timeZone: string): LocalTime {
  let formatter = formatterByTimeZone.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    formatterByTimeZone.set(timeZone, formatter);
  }
  const parts: Record<string, string> = {};
  for (const part of formatter.formatToParts(new Date(timestamp))) parts[part.type] = part.value;
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minuteOfDay: Number(parts.hour) * 60 + Number(parts.minute) + Number(parts.second) / 60,
    weekday: WEEKDAY_NAMES.indexOf(parts.weekday ?? ''),
    dayOfYear: Math.floor((Date.UTC(year, month - 1, day) - Date.UTC(year, 0, 1)) / 86_400_000) + 1,
  };
}
