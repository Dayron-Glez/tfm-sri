// El calendario de rango de la ventana de cálculo, como el PlanCalendar de cauce (D-125): en una sola fila,
// el mes anterior, los selectores de mes y año, el nombre del segundo mes y el mes siguiente; debajo, los
// meses sin título propio (lo dice la fila de arriba; el título oculto queda para quien lee la pantalla).
// Los extremos son un cuadrado relleno en el teal de la marca, el tramo una banda tintada que en los
// extremos llega a la mitad, y al elegir el último día el tramo se ve antes de pulsar. Los días que la API
// rechazaría no se pueden marcar (D-122).
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { DayButton } from 'react-day-picker';
import { es } from 'react-day-picker/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from 'cn';
import {
  calendarBounds,
  dateToDay,
  dayMark,
  dayToDate,
  monthFromIndex,
  monthIndex,
  monthsCaption,
  shownRange,
  type DayMark,
  type DayRange,
} from './period-presets';

interface PeriodCalendarProps {
  /** El rango que se está marcando. */
  draft: DayRange;
  months: 1 | 2;
  today: string;
  /** El último día que se puede incluir; sin él (la base simulada), no hay tope. */
  lastDay: string | undefined;
  /** El último día que se puede marcar ahora, que con el rango a medias es menor. */
  latestDay: string | undefined;
  autoFocus: boolean;
  onSelectDay: (day: string) => void;
  /** Para anunciar el cambio de mes. */
  onMonthChange: (caption: string) => void;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  capitalize(new Date(2026, index, 1).toLocaleString('es-ES', { month: 'long' })),
);

/** El primer mes que se enseña: el del último día del rango, o el anterior si caben dos. */
function firstShownMonth(range: DayRange, months: number): number {
  return monthIndex(dayToDate(range.to ?? range.from)) - (months - 1);
}

const isWeekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;

export function PeriodCalendar({
  draft,
  months,
  today,
  lastDay,
  latestDay,
  autoFocus,
  onSelectDay,
  onMonthChange,
}: PeriodCalendarProps) {
  const bounds = calendarBounds(draft, today, lastDay, months);
  const clamp = (index: number) => Math.min(bounds.lastFirstMonth, Math.max(bounds.firstMonth, index));
  const [first, setFirst] = useState(() => clamp(firstShownMonth(draft, months)));
  // Si cambia el número de meses (se gira el móvil) con el primero ya en el tope, que no se salga.
  const shown = clamp(first);
  // El día bajo el ratón o el foco, para la vista previa del tramo mientras falta el último día.
  const [hovered, setHovered] = useState<string>();
  const painted = shownRange(draft, hovered, latestDay);

  const goTo = (index: number) => {
    const next = clamp(index);
    setFirst(next);
    onMonthChange(monthsCaption(monthFromIndex(next), months));
  };

  const firstDate = monthFromIndex(shown);
  const second = monthFromIndex(shown + 1);
  const years = Array.from({ length: bounds.lastYear - bounds.firstYear + 1 }, (_, index) => bounds.firstYear + index);
  const marked = (mark: DayMark) => (date: Date) => dayMark(dateToDay(date), painted) === mark;

  const previous = (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      aria-label="Mes anterior"
      disabled={shown <= bounds.firstMonth}
      onClick={() => goTo(shown - 1)}
    >
      <ChevronLeftIcon />
    </Button>
  );
  const next = (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      aria-label="Mes siguiente"
      disabled={shown >= bounds.lastFirstMonth}
      onClick={() => goTo(shown + 1)}
    >
      <ChevronRightIcon />
    </Button>
  );

  return (
    <div className="flex w-fit flex-col gap-2" onMouseLeave={() => setHovered(undefined)}>
      {/* Cada columna de la fila mide lo que su mes: con dos meses, la misma separación que entre ellos. */}
      <div className="flex gap-6">
        <div className={cn('flex min-w-0 flex-1 items-center gap-2', months === 1 && 'justify-between')}>
          {previous}
          <div className="flex items-center gap-1">
            <Select
              value={firstDate.getMonth()}
              onValueChange={(month) => month !== null && goTo(firstDate.getFullYear() * 12 + month)}
            >
              <SelectTrigger size="sm" aria-label="Mes">
                <SelectValue>{(month: number) => MONTH_NAMES[month]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((name, month) => {
                  const index = firstDate.getFullYear() * 12 + month;
                  return (
                    <SelectItem
                      key={name}
                      value={month}
                      disabled={index < bounds.firstMonth || index > bounds.lastFirstMonth}
                    >
                      {name}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            <Select
              value={firstDate.getFullYear()}
              onValueChange={(year) => year !== null && goTo(year * 12 + firstDate.getMonth())}
            >
              <SelectTrigger size="sm" aria-label="Año">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((year) => (
                  <SelectItem key={year} value={year}>
                    {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {months === 1 && next}
        </div>
        {months === 2 && (
          // El nombre queda centrado sobre su mes: dos columnas iguales a los lados.
          <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2">
            <span aria-hidden="true" />
            <span aria-hidden="true" className="truncate text-sm font-semibold">
              {MONTH_NAMES[second.getMonth()]} {second.getFullYear()}
            </span>
            <span className="justify-self-end">{next}</span>
          </div>
        )}
      </div>
      <Calendar
        mode="range"
        locale={es}
        weekStartsOn={1}
        showOutsideDays={false}
        hideNavigation
        numberOfMonths={months}
        autoFocus={autoFocus}
        today={dayToDate(today)}
        month={firstDate}
        onMonthChange={(month) => goTo(monthIndex(month))}
        startMonth={monthFromIndex(bounds.firstMonth)}
        endMonth={lastDay === undefined ? monthFromIndex(bounds.lastYear * 12 + 11) : dayToDate(lastDay)}
        selected={{ from: dayToDate(draft.from), to: draft.to === undefined ? undefined : dayToDate(draft.to) }}
        onSelect={(_range, day) => onSelectDay(dateToDay(day))}
        onDayMouseEnter={(date) => setHovered(dateToDay(date))}
        onDayFocus={(date) => setHovered(dateToDay(date))}
        disabled={latestDay === undefined ? undefined : { after: dayToDate(latestDay) }}
        modifiers={{
          start: marked('start'),
          end: marked('end'),
          single: marked('single'),
          middle: marked('middle'),
          weekend: isWeekend,
        }}
        // El tramo, en la celda: entero en medio y hasta la mitad en los extremos, para que la banda sea continua.
        modifiersClassNames={{
          middle: 'bg-brand/15',
          start: 'bg-linear-to-r from-transparent from-50% to-brand/15 to-50%',
          end: 'bg-linear-to-r from-brand/15 from-50% to-transparent to-50%',
        }}
        // Con un mes (móvil), celdas de 40 px: la fila de arriba (flechas y selectores) no cabe en menos.
        className={cn('w-fit p-0', months === 1 ? '[--cell-size:--spacing(10)]' : '[--cell-size:--spacing(8.5)]')}
        classNames={{
          months: 'flex gap-6',
          month: 'flex flex-1 flex-col',
          month_caption: 'sr-only',
          weekdays: 'flex',
          weekday: 'min-w-(--cell-size) flex-1 text-xs font-normal text-muted-foreground select-none',
          week: 'mt-0.5 flex w-full',
          day: 'relative min-w-(--cell-size) flex-1 p-0 text-center select-none',
          // Lo pintan los modificadores propios y el botón del día.
          today: '',
          selected: '',
          range_start: '',
          range_middle: '',
          range_end: '',
          disabled: '',
        }}
        components={{ DayButton: PeriodDay }}
      />
    </div>
  );
}

/**
 * Un día: el número, los extremos en un cuadrado del teal de la marca (nunca lima, D-118), hoy subrayado y
 * los fines de semana en gris. Los que no se pueden marcar, atenuados y sin puntero.
 */
function PeriodDay({ day, modifiers, className, ...props }: ComponentProps<typeof DayButton>) {
  // Sin esto, las flechas movían el día enfocado de DayPicker, pero no el foco (D-122).
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);
  const edge = modifiers.start || modifiers.end || modifiers.single;

  return (
    <button
      ref={ref}
      {...props}
      type="button"
      className={cn(
        'relative flex h-(--cell-size) w-full items-center justify-center rounded-lg text-sm tabular-nums',
        // El foco, como contorno y no como anillo: el cuadrado del extremo taparía un anillo interior (D-103). Ocupa
        // los 2 px de alrededor del cuadrado, así que en un extremo se ve como un marco.
        'outline-hidden focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid',
        modifiers.weekend && !edge && 'text-muted-foreground',
        edge
          ? 'font-semibold text-brand-foreground before:absolute before:inset-0.5 before:rounded-lg before:bg-brand'
          : !modifiers.disabled && 'hover:ring-1 hover:ring-brand hover:ring-inset',
        modifiers.disabled && 'cursor-not-allowed opacity-30',
        className,
      )}
    >
      <span className={cn('relative', modifiers.today && !edge && 'border-b-2 border-brand px-0.5')}>
        {day.date.getDate()}
      </span>
    </button>
  );
}
