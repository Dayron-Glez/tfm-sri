// Un chip de filtro con su recuento: pulsado, rebota y queda en primario (en
// oscuro, en neutros: el lima solo marca la acción principal, D-105). Lo usan
// la tabla de unidades del resumen y los filtros del edificio.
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
        pressed &&
          'border-primary bg-primary/10 text-primary hover:bg-primary/15 dark:border-muted-foreground dark:bg-muted dark:text-foreground dark:hover:bg-muted',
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
