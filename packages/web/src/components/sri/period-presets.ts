// La ventana de cálculo en días «AAAA-MM-DD»: los periodos rápidos, relativos
// a hoy en la zona del edificio (D-122), y las reglas con las que la API acepta
// una ventana (resolveWindow en el motor). Se repiten aquí para desactivar en el
// calendario los días que la API rechazaría, en vez de dejar elegirlos y
// enseñar el error después.
import type { ApiDatabase } from '@sri/shared/api';
import { addDays, formatDays, localDay, periodLabel, shortPeriodLabel } from '../../format.ts';

/** Lo que va en el hash; sin fechas, los últimos 7 días, que se mueven cada día. */
export interface Period {
  from?: string | undefined;
  /** Día siguiente al último, como en la API. */
  to?: string | undefined;
}

/** Una ventana resuelta, con `to` sin incluir, como en la API. */
export interface DayWindow {
  from: string;
  to: string;
}

/** Lo que se marca en el calendario: días incluidos; sin `to`, falta elegir el último. */
export interface DayRange {
  from: string;
  to?: string | undefined;
}

export interface PeriodPreset {
  id: string;
  label: string;
  /** Lo que se guarda en el hash: fechas fijas, salvo el de por defecto. */
  period: Period;
  window: DayWindow;
}

/** Hoy en la zona del edificio; sin ella (la lista de edificios aún carga), en la del navegador. */
export function buildingToday(now: Date, timeZone: string | undefined): string {
  return localDay(now, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
}

const DEFAULT_WINDOW_DAYS = 7;
export const MAX_WINDOW_DAYS = 62;

const DAY_MS = 86_400_000;

/** Días entre dos fechas, con `to` sin incluir. */
export function windowDays(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** La ventana que calcula la API para lo que se le pide: sin `to`, hoy; sin `from`, 7 días antes. */
export function resolvePeriod(period: Period, today: string): DayWindow {
  const to = period.to ?? today;
  return { from: period.from ?? addDays(to, -DEFAULT_WINDOW_DAYS), to };
}

/** El lunes de la semana del día (la semana empieza en lunes). */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -((weekday + 6) % 7));
}

const firstOfMonth = (day: string) => `${day.slice(0, 8)}01`;

/** Los periodos rápidos para hoy, todos de días completos ya cerrados. */
export function periodPresets(today: string): PeriodPreset[] {
  const lastDays = (days: number, id: string): PeriodPreset => {
    const window = { from: addDays(today, -days), to: today };
    return { id, label: `Últimos ${days} días`, period: window, window };
  };
  const thisMonday = mondayOf(today);
  const lastWeek = { from: addDays(thisMonday, -7), to: thisMonday };
  const thisMonth = firstOfMonth(today);
  const lastMonth = { from: firstOfMonth(addDays(thisMonth, -1)), to: thisMonth };
  return [
    { ...lastDays(DEFAULT_WINDOW_DAYS, 'last-7'), period: {} },
    lastDays(14, 'last-14'),
    lastDays(30, 'last-30'),
    { id: 'last-week', label: 'Semana pasada', period: lastWeek, window: lastWeek },
    { id: 'last-month', label: 'Mes pasado', period: lastMonth, window: lastMonth },
  ];
}

/** El periodo rápido que da la misma ventana, si lo hay. */
export function matchingPreset(period: Period, today: string): PeriodPreset | undefined {
  const window = resolvePeriod(period, today);
  return periodPresets(today).find((preset) => preset.window.from === window.from && preset.window.to === window.to);
}

/** Lo que dice el disparador: el nombre del periodo rápido o las fechas. */
export function periodTriggerLabel(period: Period, today: string): string {
  return matchingPreset(period, today)?.label ?? periodLabel(period);
}

/**
 * El último día que se puede incluir. En la base real, ayer: hoy aún no está
 * completo y la API lo rechaza. Un backfill escribe también días futuros (D-93),
 * así que en la simulada no hay tope.
 */
export function lastSelectableDay(database: ApiDatabase, today: string): string | undefined {
  return database === 'sri_real' ? addDays(today, -1) : undefined;
}

/**
 * El último día que se puede marcar ahora en el calendario: además del tope de
 * la base, mientras se elige el final, no más de 62 días desde el principio.
 */
export function latestPickableDay(
  range: DayRange | undefined,
  database: ApiDatabase,
  today: string,
): string | undefined {
  const last = lastSelectableDay(database, today);
  if (range === undefined || range.to !== undefined) return last;
  const longest = addDays(range.from, MAX_WINDOW_DAYS - 1);
  return last === undefined || longest < last ? longest : last;
}

/**
 * El rango tras pulsar un día: el primer clic marca el principio y el segundo,
 * el final. Un día anterior al principio, o un clic con el rango ya completo,
 * empieza otro rango.
 */
export function nextRange(range: DayRange | undefined, day: string): DayRange {
  if (range === undefined || range.to !== undefined || day < range.from) return { from: day };
  return { from: range.from, to: day };
}

/** Del periodo del hash a días incluidos, para marcarlo en el calendario. */
export function periodToRange(period: Period, today: string): DayRange {
  const window = resolvePeriod(period, today);
  return { from: window.from, to: addDays(window.to, -1) };
}

/** Por qué no se puede aplicar el rango, o undefined si la API lo acepta. */
export function rangeProblem(range: DayRange | undefined, database: ApiDatabase, today: string): string | undefined {
  if (range === undefined) return 'Elige el primer día y el último.';
  if (range.to === undefined) return 'Elige el último día.';
  const last = lastSelectableDay(database, today);
  if (last !== undefined && range.to > last)
    return 'Hoy aún no está completo: el último día puede ser, como mucho, ayer.';
  if (windowDays(range.from, addDays(range.to, 1)) > MAX_WINDOW_DAYS) {
    return `La ventana no puede pasar de ${MAX_WINDOW_DAYS} días.`;
  }
  return undefined;
}

/**
 * El periodo al pasar a otra base: el mismo si la API lo acepta allí y, si no, el de por defecto. La
 * simulada acepta días futuros y la real no, así que una ventana de la campaña simulada daría un error en
 * la real. Va con las dos claves para que, al extenderlo sobre la ruta, borre las fechas.
 */
export function periodForDatabase(
  period: Period,
  database: ApiDatabase,
  today: string,
): { from: string | undefined; to: string | undefined } {
  return rangeProblem(periodToRange(period, today), database, today) === undefined
    ? { from: period.from, to: period.to }
    : { from: undefined, to: undefined };
}

/** «28 nov – 11 dic · 14 días». */
export function rangeSummary(range: Required<DayRange>): string {
  const to = addDays(range.to, 1);
  return `${shortPeriodLabel({ from: range.from, to })} · ${formatDays(windowDays(range.from, to))}`;
}

/** Un día como fecha local a medianoche, que es como trabaja el calendario. */
export function dayToDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year!, month! - 1, date!);
}

/** Y de vuelta, con la hora local: toISOString daría el día anterior al este de UTC. */
export function dateToDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** «noviembre y diciembre de 2026», lo que se anuncia al cambiar de mes. */
export function monthsCaption(first: Date, months: number): string {
  const format = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleString('es-ES', options);
  if (months === 1) return format(first, { month: 'long', year: 'numeric' });
  const second = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const sameYear = first.getFullYear() === second.getFullYear();
  return `${format(first, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' })} y ${format(second, { month: 'long', year: 'numeric' })}`;
}

/** Los meses como un número seguido (año × 12 + mes), para comparar y moverse entre ellos. */
export function monthIndex(date: Date): number {
  return date.getFullYear() * 12 + date.getMonth();
}

/** El primer día de un mes dado por su número seguido. */
export function monthFromIndex(index: number): Date {
  return new Date(Math.floor(index / 12), index % 12, 1);
}

/** Hasta dónde se puede llevar el calendario: los años de los selectores y el primer mes que se enseña. */
export interface CalendarBounds {
  firstYear: number;
  lastYear: number;
  /** El primer mes al que se puede ir. */
  firstMonth: number;
  /** El último mes que puede ser el primero de los que se enseñan: con dos, el anterior al último elegible. */
  lastFirstMonth: number;
}

/**
 * Los límites del calendario. Hacia atrás, el año anterior al de hoy (la web no tiene mediciones de antes);
 * hacia delante, el último día que la API acepta, y sin tope (la simulada), hasta el año que viene. El
 * rango marcado siempre cabe, aunque venga de un enlace con fechas fuera de esos años.
 */
export function calendarBounds(
  range: DayRange,
  today: string,
  lastDay: string | undefined,
  months: number,
): CalendarBounds {
  const yearOf = (day: string) => dayToDate(day).getFullYear();
  const marked = [yearOf(range.from), ...(range.to === undefined ? [] : [yearOf(range.to)])];
  const firstYear = Math.min(yearOf(today) - 1, ...marked);
  const lastYear = lastDay === undefined ? Math.max(yearOf(today) + 1, ...marked) : yearOf(lastDay);
  const firstMonth = firstYear * 12;
  const lastMonth = lastDay === undefined ? lastYear * 12 + 11 : monthIndex(dayToDate(lastDay));
  return { firstYear, lastYear, firstMonth, lastFirstMonth: Math.max(firstMonth, lastMonth - (months - 1)) };
}

/**
 * El rango que se pinta: el marcado o, mientras falta el último día, el que saldría con el día bajo el
 * ratón o el foco (la vista previa de cauce). Sin vista previa si ese día empezaría otro rango (anterior
 * al primero) o no se puede marcar.
 */
export function shownRange(
  range: DayRange | undefined,
  hovered: string | undefined,
  latest: string | undefined,
): DayRange | undefined {
  if (range === undefined || range.to !== undefined || hovered === undefined) return range;
  if (hovered < range.from || (latest !== undefined && hovered > latest)) return range;
  return { from: range.from, to: hovered };
}

/** Cómo se pinta un día: extremo de un rango, un rango de un solo día o un día de en medio. */
export type DayMark = 'single' | 'start' | 'end' | 'middle';

export function dayMark(day: string, range: DayRange | undefined): DayMark | undefined {
  if (range === undefined) return undefined;
  const last = range.to ?? range.from;
  if (day === range.from) return day === last ? 'single' : 'start';
  if (day === last) return 'end';
  return day > range.from && day < last ? 'middle' : undefined;
}
