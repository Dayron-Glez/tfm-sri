// La ventana de cálculo: los últimos 7 días completos (lo que pone la API si no
// se pide otra) o unas fechas. «Hasta» es el último día incluido; la API pide
// el siguiente (`to` sin incluir), y la conversión la hace addDays. Las fechas
// se aplican al pulsar «Aplicar» (o Intro): cada cambio de un campo de fecha,
// también cada flecha del teclado, era una navegación y una consulta nueva.
import { CalendarIcon, ChevronDownIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { addDays, periodLabel } from '@/format';

export interface Period {
  from?: string | undefined;
  /** Día siguiente al último, como en la API. */
  to?: string | undefined;
}

interface PeriodPickerProps {
  period: Period;
  onChange: (period: Period) => void;
}

export function PeriodPicker({ period, onChange }: PeriodPickerProps) {
  const fromId = useId();
  const lastDayId = useId();
  const [open, setOpen] = useState(false);
  // Lo que se está escribiendo; se reinicia al abrir con el periodo vigente.
  const [draft, setDraft] = useState<Period>(period);
  const lastDay = draft.to === undefined ? '' : addDays(draft.to, -1);
  const custom = period.from !== undefined || period.to !== undefined;
  const choose = (next: Period) => {
    setOpen(false);
    onChange(next);
  };
  const apply = (event: FormEvent) => {
    event.preventDefault();
    choose(draft);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setDraft(period);
      }}
    >
      {/* En el móvil, solo el icono: el periodo lo dicen la etiqueta del botón y el panel al abrirlo. */}
      <PopoverTrigger render={<Button variant="secondary" aria-label={`Periodo: ${periodLabel(period)}. Cambiar`} />}>
        <CalendarIcon />
        <span className="max-md:hidden">{periodLabel(period)}</span>
        <ChevronDownIcon className="text-muted-foreground max-md:hidden" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <PopoverHeader>
          <PopoverTitle>Ventana de cálculo</PopoverTitle>
          <PopoverDescription>Días completos en la hora del edificio.</PopoverDescription>
        </PopoverHeader>
        <Button
          variant={custom ? 'outline' : 'secondary'}
          aria-pressed={!custom}
          className="justify-start"
          onClick={() => choose({})}
        >
          Últimos 7 días
        </Button>
        <form onSubmit={apply} className="flex flex-col gap-3">
          {/* Por debajo de md los campos van a 16 px (sin zoom en iOS): en dos columnas se cortaría la fecha. */}
          <FieldGroup className="grid gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={fromId}>Desde</FieldLabel>
              <Input
                id={fromId}
                type="date"
                value={draft.from ?? ''}
                max={lastDay || undefined}
                onChange={(event) => setDraft({ ...draft, from: event.target.value || undefined })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={lastDayId}>Hasta (incluido)</FieldLabel>
              <Input
                id={lastDayId}
                type="date"
                value={lastDay}
                min={draft.from}
                onChange={(event) =>
                  setDraft({ ...draft, to: event.target.value ? addDays(event.target.value, 1) : undefined })
                }
              />
            </Field>
          </FieldGroup>
          {/* Secundario: con el panel abierto se sigue viendo Recalcular, y el lima es solo suyo (D-105). */}
          <Button type="submit" variant="secondary" className="self-end">
            Aplicar
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
