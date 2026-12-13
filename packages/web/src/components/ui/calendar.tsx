import * as React from 'react';
import { cn } from 'cn';
import { DayPicker, getDefaultClassNames, useDayPicker, type CustomComponents, type DayButton } from 'react-day-picker';

import { Button, buttonVariants } from '@/components/ui/button';
import { ChevronLeftIcon, ChevronRightIcon, ChevronDownIcon } from 'lucide-react';

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = 'label',
  buttonVariant = 'ghost',
  locale,
  formatters,
  labels,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>['variant'];
}) {
  const defaultClassNames = getDefaultClassNames();
  // Intl da «diciembre de 2026»; el formato de date-fns que trae DayPicker, «diciembre 2026».
  const formatMonthYear = (date: Date) => date.toLocaleString(locale?.code, { month: 'long', year: 'numeric' });

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        'group/calendar bg-background p-3 [--cell-radius:var(--radius-md)] [--cell-size:--spacing(8)] in-data-[slot=card-content]:bg-transparent in-data-[slot=popover-content]:bg-transparent',
        String.raw`rtl:**:[.rdp-button\_next>svg]:rotate-180`,
        String.raw`rtl:**:[.rdp-button\_previous>svg]:rotate-180`,
        className,
      )}
      captionLayout={captionLayout}
      locale={locale}
      formatters={{
        formatMonthDropdown: (date) => date.toLocaleString(locale?.code, { month: 'short' }),
        formatCaption: formatMonthYear,
        ...formatters,
      }}
      // La cuadrícula del mes se anuncia igual que su cabecera.
      labels={{
        labelGrid: formatMonthYear,
        ...labels,
      }}
      classNames={{
        root: cn('w-fit', defaultClassNames.root),
        months: cn('relative flex flex-col gap-4 md:flex-row', defaultClassNames.months),
        month: cn('flex w-full flex-col gap-4', defaultClassNames.month),
        nav: cn('absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1', defaultClassNames.nav),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          'size-(--cell-size) p-0 select-none aria-disabled:opacity-50',
          defaultClassNames.button_previous,
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          'size-(--cell-size) p-0 select-none aria-disabled:opacity-50',
          defaultClassNames.button_next,
        ),
        month_caption: cn(
          'flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)',
          defaultClassNames.month_caption,
        ),
        dropdowns: cn(
          'flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium',
          defaultClassNames.dropdowns,
        ),
        dropdown_root: cn('relative rounded-(--cell-radius)', defaultClassNames.dropdown_root),
        dropdown: cn('absolute inset-0 bg-popover opacity-0', defaultClassNames.dropdown),
        caption_label: cn(
          'font-medium select-none',
          captionLayout === 'label'
            ? 'text-sm'
            : 'flex items-center gap-1 rounded-(--cell-radius) text-sm [&>svg]:size-3.5 [&>svg]:text-muted-foreground',
          defaultClassNames.caption_label,
        ),
        month_grid: cn('w-full border-collapse', defaultClassNames.month_grid),
        weekdays: cn('flex', defaultClassNames.weekdays),
        weekday: cn(
          'flex-1 rounded-(--cell-radius) text-[0.8rem] font-normal text-muted-foreground select-none',
          defaultClassNames.weekday,
        ),
        week: cn('mt-2 flex w-full', defaultClassNames.week),
        week_number_header: cn('w-(--cell-size) select-none', defaultClassNames.week_number_header),
        week_number: cn('text-[0.8rem] text-muted-foreground select-none', defaultClassNames.week_number),
        day: cn(
          'group/day relative aspect-square h-full w-full rounded-(--cell-radius) p-0 text-center select-none [&:last-child[data-selected=true]_button]:rounded-r-(--cell-radius)',
          props.showWeekNumber
            ? '[&:nth-child(2)[data-selected=true]_button]:rounded-l-(--cell-radius)'
            : '[&:first-child[data-selected=true]_button]:rounded-l-(--cell-radius)',
          defaultClassNames.day,
        ),
        // El tramo es una banda muted con un filo brand arriba y abajo: no se distingue solo por el relleno,
        // que en oscuro apenas se separa del popover (D-115). En los extremos, la media banda hacia dentro;
        // un rango de un día no la lleva.
        range_start: cn(
          String.raw`relative isolate z-0 after:absolute after:inset-y-0 after:right-0 after:-z-10 after:w-1/2 after:bg-muted after:shadow-[inset_0_1px_0_var(--color-brand),inset_0_-1px_0_var(--color-brand)] [&.rdp-range\_end]:after:hidden`,
          defaultClassNames.range_start,
        ),
        range_middle: cn(
          'rounded-none bg-muted shadow-[inset_0_1px_0_var(--color-brand),inset_0_-1px_0_var(--color-brand)]',
          defaultClassNames.range_middle,
        ),
        range_end: cn(
          String.raw`relative isolate z-0 after:absolute after:inset-y-0 after:left-0 after:-z-10 after:w-1/2 after:bg-muted after:shadow-[inset_0_1px_0_var(--color-brand),inset_0_-1px_0_var(--color-brand)] [&.rdp-range\_start]:after:hidden`,
          defaultClassNames.range_end,
        ),
        // Hoy, subrayado: con relleno se confundía con el tramo.
        today: cn('text-foreground', defaultClassNames.today),
        outside: cn('text-muted-foreground aria-selected:text-muted-foreground', defaultClassNames.outside),
        // Tachados y sin opacidad sobre el texto (D-114): un día que no se puede elegir no va solo por el color.
        disabled: cn('text-muted-foreground line-through', defaultClassNames.disabled),
        hidden: cn('invisible', defaultClassNames.hidden),
        ...classNames,
      }}
      // Del SRI: componentes de módulo y no funciones en línea. Una en línea es otro tipo en cada render, y
      // React remonta el calendario entero: si el render llega entre el mousedown y el mouseup (el foco que
      // pinta la vista previa del rango), el clic cae en un botón ya desmontado y no marca el día.
      components={{
        CaptionLabel: CalendarCaptionLabel,
        Root: CalendarRoot,
        Chevron: CalendarChevron,
        DayButton: CalendarDayButton,
        WeekNumber: CalendarWeekNumber,
        ...components,
      }}
      {...props}
    />
  );
}

// Sin su propia región viva: la web tiene una sola (D-113) y el cambio de mes lo anuncia quien usa el calendario.
function CalendarCaptionLabel({
  role: _role,
  'aria-live': _live,
  ...props
}: React.ComponentProps<CustomComponents['CaptionLabel']>) {
  return <span {...props} />;
}

function CalendarRoot({ className, rootRef, ...props }: React.ComponentProps<CustomComponents['Root']>) {
  return <div data-slot="calendar" ref={rootRef} className={cn(className)} {...props} />;
}

function CalendarChevron({ className, orientation, ...props }: React.ComponentProps<CustomComponents['Chevron']>) {
  if (orientation === 'left') return <ChevronLeftIcon className={cn('size-4', className)} {...props} />;
  if (orientation === 'right') return <ChevronRightIcon className={cn('size-4', className)} {...props} />;
  return <ChevronDownIcon className={cn('size-4', className)} {...props} />;
}

function CalendarWeekNumber({ children, ...props }: React.ComponentProps<CustomComponents['WeekNumber']>) {
  return (
    <td {...props}>
      <div className="flex size-(--cell-size) items-center justify-center text-center">{children}</div>
    </td>
  );
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const defaultClassNames = getDefaultClassNames();
  // El idioma, del contexto de DayPicker: pasarlo por un cierre obligaba a crear el componente en cada render.
  const { locale } = useDayPicker().dayPickerProps;

  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <Button
      // Sin la ref, las flechas movían el día enfocado de DayPicker, pero no el foco.
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toLocaleDateString(locale?.code)}
      data-selected-single={
        modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        'relative isolate z-10 flex aspect-square size-auto w-full min-w-(--cell-size) flex-col gap-1 border-0 leading-none font-normal tabular-nums',
        // El foco, un solo contorno pegado, como el de los campos (enmienda de la D-103); por dentro, para
        // que no lo tape el día de al lado. Sobre un extremo, del color del texto del extremo.
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-0 focus-visible:ring-inset',
        'disabled:opacity-100 aria-disabled:opacity-100',
        'group-data-[today=true]/day:underline group-data-[today=true]/day:decoration-2 group-data-[today=true]/day:underline-offset-4',
        // Lo seleccionado, en el teal de la marca y nunca en lima, que es solo de la acción principal (D-118).
        'data-[range-end=true]:rounded-(--cell-radius) data-[range-end=true]:bg-brand data-[range-end=true]:text-brand-foreground data-[range-end=true]:hover:bg-brand data-[range-end=true]:hover:text-brand-foreground data-[range-end=true]:focus-visible:ring-brand-foreground',
        'data-[range-start=true]:rounded-(--cell-radius) data-[range-start=true]:bg-brand data-[range-start=true]:text-brand-foreground data-[range-start=true]:hover:bg-brand data-[range-start=true]:hover:text-brand-foreground data-[range-start=true]:focus-visible:ring-brand-foreground',
        'data-[selected-single=true]:bg-brand data-[selected-single=true]:text-brand-foreground data-[selected-single=true]:hover:bg-brand data-[selected-single=true]:hover:text-brand-foreground data-[selected-single=true]:focus-visible:ring-brand-foreground',
        'data-[range-middle=true]:rounded-none data-[range-middle=true]:bg-transparent data-[range-middle=true]:text-foreground',
        defaultClassNames.day,
        className,
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
