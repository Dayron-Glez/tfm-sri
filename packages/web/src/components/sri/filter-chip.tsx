// Un chip de filtro con su recuento: pulsado, rebota y queda en el teal de la
// marca (D-117). Lo usan la tabla de unidades del resumen y los filtros del edificio.
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from 'cn';

interface FilterChipProps {
  pressed: boolean;
  /** El recuento a la derecha; sin él, solo la etiqueta. */
  count?: number;
  onClick: () => void;
  children: ReactNode;
}

export function FilterChip({ pressed, count, onClick, children }: FilterChipProps) {
  return (
    <Button
      size="sm"
      variant={pressed ? 'secondary' : 'outline'}
      aria-pressed={pressed}
      className={cn(
        'motion-safe:aria-pressed:animate-chip-pop',
        pressed && 'border-brand bg-brand/10 text-brand hover:bg-brand/15',
      )}
      onClick={onClick}
    >
      {children}
      {count !== undefined && (
        <span
          className={cn(
            'rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums',
            pressed && 'dark:bg-input dark:text-foreground',
          )}
        >
          {count}
        </span>
      )}
    </Button>
  );
}
