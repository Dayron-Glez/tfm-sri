// La ventana de cálculo (D-122): periodos rápidos relativos a hoy en la zona del
// edificio y un calendario de rango para cualquier otra. Un periodo rápido se
// aplica al pulsarlo; el rango del calendario es un borrador que se aplica con
// «Aplicar» (D-113): cada clic en un día era una navegación y una consulta
// nueva. Los días que la API rechazaría no se pueden marcar.
import type { ApiDatabase } from '@sri/shared/api';
import { CalendarIcon, CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent } from 'react';
import { es } from 'react-day-picker/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { addDays, localDay, shortPeriodLabel } from '@/format';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from 'cn';
import { useAnnounce } from './live-region';
import {
  dateToDay,
  dayToDate,
  lastSelectableDay,
  latestPickableDay,
  matchingPreset,
  monthsCaption,
  nextRange,
  periodPresets,
  periodToRange,
  periodTriggerLabel,
  rangeProblem,
  rangeSummary,
  resolvePeriod,
  type DayRange,
  type Period,
} from './period-presets';

interface PeriodPickerProps {
  period: Period;
  database: ApiDatabase;
  /** La zona del edificio; sin ella (la lista aún carga), la del navegador. */
  timeZone: string | undefined;
  onChange: (period: Period) => void;
}

/** El primer mes que se enseña: el del último día del rango, o el anterior si caben dos. */
function firstShownMonth(range: DayRange, months: number): Date {
  const last = dayToDate(range.to ?? range.from);
  return new Date(last.getFullYear(), last.getMonth() - (months - 1), 1);
}

export function PeriodPicker({ period, database, timeZone, onChange }: PeriodPickerProps) {
  const presetsLabelId = useId();
  const announce = useAnnounce();
  const months = useIsMobile() ? 1 : 2;
  const [open, setOpen] = useState(false);
  // El rango que se está marcando; se reinicia al abrir con el periodo vigente.
  const [draft, setDraft] = useState<DayRange | undefined>();
  // Cada apertura monta el calendario de nuevo (con su mes y su foco iniciales); al cerrar no, porque su
  // autoFocus le quitaría el foco al disparador mientras el panel se va.
  const [openings, setOpenings] = useState(0);
  const activePreset = useRef<HTMLButtonElement>(null);

  const today = localDay(new Date(), timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const presets = periodPresets(today);
  const active = matchingPreset(period, today);
  const label = periodTriggerLabel(period, today);
  const lastDay = lastSelectableDay(database, today);
  const latest = latestPickableDay(draft, database, today);
  const problem = rangeProblem(draft, database, today);

  const choose = (next: Period) => {
    setOpen(false);
    onChange(next);
  };
  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (draft?.to === undefined || problem !== undefined) return;
    const current = resolvePeriod(period, today);
    const to = addDays(draft.to, 1);
    // Sin cambios, no navega: «Aplicar» sobre los últimos 7 días los dejaría fijos en el enlace.
    if (draft.from === current.from && to === current.to) setOpen(false);
    else choose({ from: draft.from, to });
  };
  const selectDay = (day: string) => {
    const next = nextRange(draft, day);
    setDraft(next);
    // Solo al cerrar el rango: anunciar cada clic sería ruido (D-113).
    if (next.to !== undefined) {
      const nextProblem = rangeProblem(next, database, today);
      announce(nextProblem ?? `${rangeSummary({ from: next.from, to: next.to })}. Pulsa «Aplicar».`);
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setDraft(periodToRange(period, today));
        setOpenings((count) => count + 1);
      }}
    >
      {/* En el móvil, solo el icono: el periodo lo dicen la etiqueta del botón y el panel al abrirlo. */}
      <PopoverTrigger render={<Button variant="secondary" aria-label={`Periodo: ${label}. Cambiar`} />}>
        <CalendarIcon />
        <span className="max-md:hidden">{label}</span>
        <ChevronDownIcon className="text-muted-foreground max-md:hidden" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        // El foco, en el periodo rápido vigente; si no hay, en el día seleccionado del calendario.
        initialFocus={() => activePreset.current ?? false}
        className="max-h-(--available-height) w-auto max-w-[calc(100vw-1rem)] gap-0 overflow-y-auto p-0"
      >
        <PopoverHeader className="border-b p-4 pb-3">
          <PopoverTitle>Ventana de cálculo</PopoverTitle>
          <PopoverDescription>Días completos en la hora del edificio.</PopoverDescription>
        </PopoverHeader>
        <div className="flex flex-col md:flex-row">
          <div
            role="group"
            aria-labelledby={presetsLabelId}
            className="grid grid-cols-2 gap-0.5 border-b p-2 md:flex md:w-56 md:flex-col md:border-r md:border-b-0"
          >
            <p id={presetsLabelId} className="col-span-2 px-2 py-1 text-xs font-medium text-muted-foreground">
              Periodos rápidos
            </p>
            {presets.map((preset) => {
              const pressed = preset.id === active?.id;
              return (
                <Button
                  key={preset.id}
                  ref={pressed ? activePreset : undefined}
                  variant="ghost"
                  size="sm"
                  aria-pressed={pressed}
                  className={cn(
                    'h-auto min-h-7 justify-start py-1',
                    pressed && 'bg-brand/10 text-brand hover:bg-brand/15 hover:text-brand',
                  )}
                  onClick={() => choose(preset.period)}
                >
                  {/* La marca del vigente, además del color (D-115). */}
                  <CheckIcon className={cn(!pressed && 'invisible')} aria-hidden="true" />
                  <span className="flex flex-1 flex-col items-start gap-x-3 text-left md:flex-row md:items-baseline md:justify-between">
                    {preset.label}
                    <span className={cn('text-xs tabular-nums', !pressed && 'text-muted-foreground')}>
                      {shortPeriodLabel(preset.window)}
                    </span>
                  </span>
                </Button>
              );
            })}
          </div>
          <form onSubmit={apply} className="flex flex-col">
            {draft !== undefined && (
              <Calendar
                key={openings}
                mode="range"
                locale={es}
                weekStartsOn={1}
                showOutsideDays={false}
                numberOfMonths={months}
                autoFocus={active === undefined}
                today={dayToDate(today)}
                defaultMonth={firstShownMonth(draft, months)}
                endMonth={lastDay === undefined ? undefined : dayToDate(lastDay)}
                selected={{ from: dayToDate(draft.from), to: draft.to === undefined ? undefined : dayToDate(draft.to) }}
                onSelect={(_range, day) => selectDay(dateToDay(day))}
                onMonthChange={(month) => announce(monthsCaption(month, months))}
                disabled={latest === undefined ? undefined : { after: dayToDate(latest) }}
                className="mx-auto [--cell-size:--spacing(9)] md:[--cell-size:--spacing(8)]"
              />
            )}
            <div className="flex items-center justify-between gap-3 border-t p-3">
              <p className={cn('text-sm tabular-nums', problem !== undefined && 'text-muted-foreground')}>
                {problem ?? (draft?.to === undefined ? '' : rangeSummary({ from: draft.from, to: draft.to }))}
              </p>
              {/* Secundario: con el panel abierto se sigue viendo Recalcular, y el lima es solo suyo (D-105). */}
              <Button type="submit" variant="secondary" size="sm" disabled={problem !== undefined}>
                Aplicar
              </Button>
            </div>
          </form>
        </div>
      </PopoverContent>
    </Popover>
  );
}
