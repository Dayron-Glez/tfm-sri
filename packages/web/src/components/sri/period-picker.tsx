// La ventana de cálculo (D-122): periodos rápidos relativos a hoy en la zona del
// edificio y, con «Personalizado», un calendario de rango para cualquier otra (D-124).
// Un periodo rápido se aplica al pulsarlo; el rango del calendario es un borrador que
// se aplica con «Aplicar» (D-113): cada clic en un día era una navegación y una
// consulta nueva. Los días que la API rechazaría no se pueden marcar.
import type { ApiDatabase } from '@sri/shared/api';
import { CalendarIcon, CalendarRangeIcon, CheckIcon, ChevronDownIcon } from 'lucide-react';
import { useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { addDays, shortPeriodLabel } from '@/format';
import { useIsMobile } from '@/hooks/use-mobile';
import { cn } from 'cn';
import { useAnnounce } from './live-region';
import { PeriodCalendar } from './period-calendar';
import {
  buildingToday,
  dateToDay,
  lastSelectableDay,
  latestPickableDay,
  matchingPreset,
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

export function PeriodPicker({ period, database, timeZone, onChange }: PeriodPickerProps) {
  const presetsLabelId = useId();
  const announce = useAnnounce();
  const months = useIsMobile() ? 1 : 2;
  const [open, setOpen] = useState(false);
  // Si se enseña el calendario: al abrir, solo si el periodo vigente no es uno de los rápidos; después, al pulsar «Personalizado».
  const [custom, setCustom] = useState(false);
  // El rango que se está marcando; se reinicia al abrir con el periodo vigente.
  const [draft, setDraft] = useState<DayRange | undefined>();
  // Cada apertura monta el calendario de nuevo (con su mes y su foco iniciales); al cerrar no, porque su
  // autoFocus le quitaría el foco al disparador mientras el panel se va.
  const [openings, setOpenings] = useState(0);
  const activePreset = useRef<HTMLButtonElement>(null);

  const today = buildingToday(new Date(), timeZone);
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
        setCustom(active === undefined);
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
        className="max-h-(--available-height) w-auto max-w-[calc(100vw-1rem)] min-w-64 gap-0 overflow-y-auto p-0"
      >
        <PopoverHeader className="border-b p-4 pb-3">
          <PopoverTitle>Ventana de cálculo</PopoverTitle>
          <PopoverDescription>Días completos en la hora del edificio.</PopoverDescription>
        </PopoverHeader>
        {/* Con el calendario, a partir de lg la lista va a la izquierda; antes, encima, en dos columnas si caben. */}
        <div className="flex flex-col lg:flex-row">
          <div
            role="group"
            aria-labelledby={presetsLabelId}
            className={cn(
              'gap-0.5 p-2',
              custom
                ? 'grid grid-cols-1 border-b sm:grid-cols-2 lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0'
                : 'flex flex-col',
            )}
          >
            <p id={presetsLabelId} className="col-span-full px-2 py-1 text-xs font-medium text-muted-foreground">
              Periodos rápidos
            </p>
            {presets.map((preset) => {
              const pressed = !custom && preset.id === active?.id;
              return (
                <PeriodOption
                  key={preset.id}
                  buttonRef={pressed ? activePreset : undefined}
                  pressed={pressed}
                  label={preset.label}
                  detail={shortPeriodLabel(preset.window)}
                  onClick={() => choose(preset.period)}
                />
              );
            })}
            <PeriodOption
              icon={<CalendarRangeIcon aria-hidden="true" />}
              pressed={custom}
              label="Personalizado"
              detail={
                custom && draft?.to !== undefined
                  ? shortPeriodLabel({ from: draft.from, to: addDays(draft.to, 1) })
                  : 'Elige las fechas'
              }
              onClick={() => setCustom(true)}
            />
          </div>
          {custom && (
            <form onSubmit={apply} className="flex flex-col">
              {draft !== undefined && (
                <PeriodCalendar
                  key={openings}
                  draft={draft}
                  months={months}
                  today={today}
                  lastDay={lastDay}
                  latestDay={latest}
                  autoFocus
                  onSelectDay={selectDay}
                  onMonthChange={announce}
                />
              )}
              <div className="mt-auto flex items-center justify-between gap-3 border-t p-3">
                <p className={cn('min-w-0 text-sm tabular-nums', problem !== undefined && 'text-muted-foreground')}>
                  {problem ?? (draft?.to === undefined ? '' : rangeSummary({ from: draft.from, to: draft.to }))}
                </p>
                {/* Secundario: con el panel abierto se sigue viendo Recalcular, y el lima es solo suyo (D-105). */}
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  disabled={problem !== undefined}
                >
                  Aplicar
                </Button>
              </div>
            </form>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

interface PeriodOptionProps {
  pressed: boolean;
  label: string;
  /** Las fechas del periodo, en la línea de debajo: en una sola fila con el nombre no caben. */
  detail: string;
  onClick: () => void;
  icon?: ReactNode;
  buttonRef?: Ref<HTMLButtonElement> | undefined;
}

/** Una opción de la lista: el nombre y, debajo, sus fechas. La marca del vigente, además del color (D-115). */
function PeriodOption({ pressed, label, detail, onClick, icon, buttonRef }: PeriodOptionProps) {
  return (
    <Button
      ref={buttonRef}
      variant="ghost"
      size="sm"
      aria-pressed={pressed}
      className={cn(
        'h-auto min-h-7 justify-start py-1.5 whitespace-normal',
        pressed && 'bg-brand/10 text-brand hover:bg-brand/15 hover:text-brand',
      )}
      onClick={onClick}
    >
      {pressed ? <CheckIcon aria-hidden="true" /> : (icon ?? <CheckIcon aria-hidden="true" className="invisible" />)}
      <span className="flex min-w-0 flex-1 flex-col items-start text-left">
        {label}
        <span className={cn('text-xs tabular-nums', !pressed && 'text-muted-foreground')}>{detail}</span>
      </span>
    </Button>
  );
}
