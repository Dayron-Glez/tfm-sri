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

/** Una fecha local («2026-11-21») más `days` días; sin zona horaria, porque solo cuenta días. */
export function addDays(date: string, days: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * El instante en que empieza una fecha local («2026-11-21») en una zona horaria.
 * El desfase se mide en el propio instante, así que vale también los días de
 * cambio de hora (que caen de madrugada, nunca a medianoche, en Europa).
 */
export function localMidnight(date: string, timeZone: string): Timestamp {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Fecha como «AAAA-MM-DD»: ${date}`);
  return localDateTime(`${date} 00:00:00`, timeZone);
}

/** Cuál de las dos, en la hora que se repite al atrasar el reloj. */
export type RepeatedHour = 'first' | 'second';

/**
 * Una fecha y hora locales («2026-11-09 13:05:00», con espacio o «T») → el
 * instante. En la hora que se repite al atrasar el reloj da la primera (o la
 * segunda, si se pide); en la que no existe al adelantarlo, la hora de después.
 */
export function localDateTime(dateTime: string, timeZone: string, repeated: RepeatedHour = 'first'): Timestamp {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(dateTime);
  if (!match) throw new Error(`Fecha y hora como «AAAA-MM-DD hh:mm:ss»: ${dateTime}`);
  const [year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  const wallClock = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallClock);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour ||
    check.getUTCMinutes() !== minute
  ) {
    throw new Error(`Fecha u hora imposible: ${dateTime}`);
  }
  const offsetAt = (timestamp: Timestamp) => {
    const local = localTime(timestamp, timeZone);
    const [localYear = 0, localMonth = 1, localDay = 1] = local.date.split('-').map(Number);
    return Date.UTC(localYear, localMonth - 1, localDay) + Math.round(local.minuteOfDay * 60_000) - timestamp;
  };
  // Los cambios de hora nunca están a menos de 3 h uno de otro: con el desfase
  // de antes y el de después salen las dos lecturas posibles de esa hora.
  const before = wallClock - offsetAt(wallClock - 3 * 3_600_000);
  const after = wallClock - offsetAt(wallClock + 3 * 3_600_000);
  const exists = [before, after]
    .filter((candidate) => wallClockAt(candidate, timeZone) === wallClock)
    .sort((first, last) => first - last);
  if (exists.length === 0) return before;
  return repeated === 'first' ? (exists[0] ?? before) : (exists.at(-1) ?? before);
}

/** La hora del reloj local de un instante, escrita como si fuera UTC. */
function wallClockAt(timestamp: Timestamp, timeZone: string): number {
  const local = localTime(timestamp, timeZone);
  const [year = 0, month = 1, day = 1] = local.date.split('-').map(Number);
  return Date.UTC(year, month - 1, day) + Math.round(local.minuteOfDay * 60_000);
}
