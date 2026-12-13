// El calendario de rango de la ventana de cálculo, con la cabecera del selector de fechas de cauce: en una sola
// fila, el mes anterior, los selectores de mes y año sobre el primer mes, el nombre del segundo sobre el suyo y
// el mes siguiente; debajo, los meses sin título propio (lo dice la fila de arriba, y a quien lee la pantalla,
// el título oculto de cada mes). Los días que la API rechazaría no se pueden marcar (D-122).
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { useState } from 'react';
import { es } from 'react-day-picker/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { cn } from 'cn';
import {
  calendarBounds,
  dateToDay,
  dayToDate,
  monthFromIndex,
  monthIndex,
  monthsCaption,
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

  const goTo = (index: number) => {
    const next = clamp(index);
    setFirst(next);
    onMonthChange(monthsCaption(monthFromIndex(next), months));
  };

  const firstDate = monthFromIndex(shown);
  const years = Array.from({ length: bounds.lastYear - bounds.firstYear + 1 }, (_, index) => bounds.firstYear + index);
  const second = monthFromIndex(shown + 1);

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
    <div className="flex flex-col gap-3 p-3">
      <div className="flex gap-4">
        <div className={cn('flex min-w-0 flex-1 items-center gap-2', months === 1 && 'justify-between')}>
          {previous}
          <div className="flex items-center gap-1.5">
            <NativeSelect
              size="sm"
              className="shrink-0"
              aria-label="Mes"
              value={String(firstDate.getMonth())}
              onChange={(event) => goTo(firstDate.getFullYear() * 12 + Number(event.target.value))}
            >
              {MONTH_NAMES.map((name, month) => {
                const index = firstDate.getFullYear() * 12 + month;
                return (
                  <NativeSelectOption
                    key={name}
                    value={month}
                    disabled={index < bounds.firstMonth || index > bounds.lastFirstMonth}
                  >
                    {name}
                  </NativeSelectOption>
                );
              })}
            </NativeSelect>
            <NativeSelect
              size="sm"
              className="shrink-0"
              aria-label="Año"
              value={String(firstDate.getFullYear())}
              onChange={(event) => goTo(Number(event.target.value) * 12 + firstDate.getMonth())}
            >
              {years.map((year) => (
                <NativeSelectOption key={year} value={year}>
                  {year}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {months === 1 && next}
        </div>
        {months === 2 && (
          // El nombre queda centrado sobre su mes: dos columnas iguales a los lados.
          <div className="grid min-w-0 flex-1 grid-cols-[1fr_auto_1fr] items-center gap-2">
            <span aria-hidden="true" />
            <span aria-hidden="true" className="truncate text-sm font-medium">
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
        disabled={latestDay === undefined ? undefined : { after: dayToDate(latestDay) }}
        // Con un mes (móvil), celdas de 40 px: la fila de arriba (flechas y selectores) necesita ~271 px. Con dos, 36 px.
        className={cn('mx-auto w-fit p-0', months === 1 ? '[--cell-size:--spacing(10)]' : '[--cell-size:--spacing(9)]')}
        classNames={{
          // El mes lo dice la fila de arriba; el título queda para quien lee la pantalla.
          month_caption: 'sr-only',
        }}
      />
    </div>
  );
}
