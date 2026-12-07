// La ventana de cálculo: los últimos 7 días completos (lo que pone la API si no
// se pide otra) o unas fechas. «Hasta» es el último día incluido; la API pide
// el siguiente (`to` sin incluir), y la conversión la hace addDays.
import { CalendarIcon, ChevronDownIcon } from 'lucide-react';
import { useId } from 'react';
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
  const lastDay = period.to === undefined ? '' : addDays(period.to, -1);
  const custom = period.from !== undefined || period.to !== undefined;

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" aria-label={`Periodo: ${periodLabel(period)}. Cambiar`} />}>
        <CalendarIcon />
        {periodLabel(period)}
        <ChevronDownIcon className="text-muted-foreground" />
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
          onClick={() => onChange({})}
        >
          Últimos 7 días
        </Button>
        <FieldGroup className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor={fromId}>Desde</FieldLabel>
            <Input
              id={fromId}
              type="date"
              value={period.from ?? ''}
              max={lastDay || undefined}
              onChange={(event) => onChange({ ...period, from: event.target.value || undefined })}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={lastDayId}>Hasta (incluido)</FieldLabel>
            <Input
              id={lastDayId}
              type="date"
              value={lastDay}
              min={period.from}
              onChange={(event) =>
                onChange({ ...period, to: event.target.value ? addDays(event.target.value, 1) : undefined })
              }
            />
          </Field>
        </FieldGroup>
      </PopoverContent>
    </Popover>
  );
}
