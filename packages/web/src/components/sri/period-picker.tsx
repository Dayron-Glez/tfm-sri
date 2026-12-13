// La ventana de cálculo (D-122), en dos vistas (D-125): al abrirla, un menú con los periodos rápidos,
// relativos a hoy en la zona del edificio, y «Personalizado…»; esta lleva a un calendario de rango para
// cualquier otra ventana, con «Volver», «Cancelar» y «Aplicar», como el selector de fechas de cauce.
// Un periodo rápido se aplica al pulsarlo; el rango del calendario es un borrador que se aplica con
// «Aplicar» (D-113): cada clic en un día era una navegación y una consulta nueva. Los días que la API
// rechazaría no se pueden marcar.
import type { ApiDatabase } from '@sri/shared/api';
import {
  CalendarIcon,
  CalendarRangeIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LoaderCircleIcon,
} from 'lucide-react';
import { useId, useRef, useState, type FormEvent, type Ref } from 'react';
import { flushSync } from 'react-dom';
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
  /** Se está calculando la ventana: el icono pasa a un spinner, donde se actuó (D-126). */
  busy: boolean;
  onChange: (period: Period) => void;
}

/** El menú de periodos o el calendario de «Personalizado…». */
type View = 'presets' | 'calendar';

export function PeriodPicker({ period, database, timeZone, busy, onChange }: PeriodPickerProps) {
  const presetsLabelId = useId();
  const announce = useAnnounce();
  const months = useIsMobile() ? 1 : 2;
  const [open, setOpen] = useState(false);
  // Al abrir, el menú; el calendario, si el periodo vigente no es uno de los rápidos, para verlo y corregirlo.
  const [view, setView] = useState<View>('presets');
  // El rango que se está marcando; se reinicia al abrir con el periodo vigente.
  const [draft, setDraft] = useState<DayRange | undefined>();
  // Cada apertura monta el calendario de nuevo (con su mes y su foco iniciales); al cerrar no, porque su
  // autoFocus le quitaría el foco al disparador mientras el panel se va.
  const [openings, setOpenings] = useState(0);
  const activePreset = useRef<HTMLButtonElement>(null);
  const customOption = useRef<HTMLButtonElement>(null);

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
  // De vuelta al menú, el foco va a «Personalizado…», que es de donde se vino; el botón «Volver» ya no está.
  const backToPresets = () => {
    flushSync(() => setView('presets'));
    customOption.current?.focus();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        setDraft(periodToRange(period, today));
        setView(active === undefined ? 'calendar' : 'presets');
        setOpenings((count) => count + 1);
      }}
    >
      {/* En el móvil, solo el icono: el periodo lo dicen la etiqueta del botón y el panel al abrirlo. */}
      <PopoverTrigger
        render={<Button variant="secondary" aria-label={`Periodo: ${label}.${busy ? ' Calculando.' : ''} Cambiar`} />}
      >
        {busy ? (
          <LoaderCircleIcon aria-hidden="true" className="motion-safe:animate-spin" />
        ) : (
          <CalendarIcon aria-hidden="true" />
        )}
        <span className="max-md:hidden">{label}</span>
        <ChevronDownIcon className="text-muted-foreground max-md:hidden" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        // El foco, en el periodo rápido vigente; en el calendario, en el día seleccionado (su autoFocus).
        initialFocus={() => activePreset.current ?? false}
        className={cn(
          'max-h-(--available-height) max-w-[calc(100vw-1rem)] gap-0 overflow-y-auto p-0',
          view === 'presets' ? 'w-72' : 'w-auto',
        )}
      >
        {view === 'presets' ? (
          <>
            <PopoverHeader className="border-b px-3 pt-3 pb-2.5">
              <PopoverTitle>Ventana de cálculo</PopoverTitle>
              <PopoverDescription>Días completos en la hora del edificio.</PopoverDescription>
            </PopoverHeader>
            <div role="group" aria-labelledby={presetsLabelId} className="flex flex-col gap-px p-1">
              <p id={presetsLabelId} className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">
                Periodos rápidos
              </p>
              {presets.map((preset) => {
                const pressed = preset.id === active?.id;
                return (
                  <PresetOption
                    key={preset.id}
                    buttonRef={pressed ? activePreset : undefined}
                    pressed={pressed}
                    label={preset.label}
                    dates={shortPeriodLabel(preset.window)}
                    onClick={() => choose(preset.period)}
                  />
                );
              })}
            </div>
            <div className="border-t p-1">
              <Button
                ref={customOption}
                variant="ghost"
                size="sm"
                className="h-8 w-full justify-start gap-2 px-2 font-normal"
                onClick={() => setView('calendar')}
              >
                <CalendarRangeIcon aria-hidden="true" className="text-muted-foreground" />
                Personalizado…
                <ChevronRightIcon aria-hidden="true" className="ml-auto text-muted-foreground" />
              </Button>
            </div>
          </>
        ) : (
          <form onSubmit={apply} className="flex flex-col">
            <div className="flex items-center gap-2 border-b px-2 py-2">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Volver a los periodos rápidos"
                onClick={backToPresets}
              >
                <ChevronLeftIcon />
              </Button>
              <PopoverHeader className="min-w-0 gap-0">
                <PopoverTitle>Personalizado</PopoverTitle>
                <PopoverDescription className="text-xs">Días completos en la hora del edificio.</PopoverDescription>
              </PopoverHeader>
            </div>
            <div className="p-3">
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
            </div>
            {/* Como en cauce: lo marcado a la izquierda y las dos acciones a la derecha. */}
            <div className="flex items-center gap-2 border-t px-3 py-2.5">
              <p
                className={cn(
                  'min-w-0 flex-1 text-sm',
                  problem === undefined ? 'font-medium tabular-nums' : 'text-muted-foreground',
                )}
              >
                {problem ?? (draft?.to === undefined ? '' : rangeSummary({ from: draft.from, to: draft.to }))}
              </p>
              <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              {/* Secundario: con el panel abierto se sigue viendo Recalcular, y el lima es solo suyo (D-105). */}
              <Button type="submit" variant="secondary" size="sm" className="shrink-0" disabled={problem !== undefined}>
                Aplicar
              </Button>
            </div>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface PresetOptionProps {
  pressed: boolean;
  label: string;
  /** Las fechas del periodo, a la derecha y en gris, como el atajo de un menú. */
  dates: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement> | undefined;
}

/** Un periodo rápido en una línea: la marca del vigente (además del color, D-115), el nombre y sus fechas. */
function PresetOption({ pressed, label, dates, onClick, buttonRef }: PresetOptionProps) {
  return (
    <Button
      ref={buttonRef}
      variant="ghost"
      size="sm"
      aria-pressed={pressed}
      className={cn(
        'h-8 w-full justify-start gap-2 px-2 font-normal',
        pressed && 'bg-brand/10 font-medium text-brand hover:bg-brand/15 hover:text-brand',
      )}
      onClick={onClick}
    >
      <CheckIcon aria-hidden="true" className={cn(!pressed && 'invisible')} />
      {label}
      <span className={cn('ml-auto text-xs tabular-nums', !pressed && 'text-muted-foreground')}>{dates}</span>
    </Button>
  );
}
