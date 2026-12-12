// Un chip de filtro con su recuento: pulsado, rebota y queda en el teal de la
// marca (D-118). Lo usan la tabla de unidades del resumen y los filtros del edificio y de Datos.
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
        // Una insignia con relleno propio: en muted, la píldora no se distinguía del chip y el número,
        // gris junto a una etiqueta en foreground, apenas se leía (#192). foreground/10 es translúcido
        // para que siga separándose del chip también sobre su hover.
        <span
          className={cn(
            'rounded-full px-1.5 text-xs tabular-nums',
            pressed ? 'bg-brand text-brand-foreground' : 'bg-foreground/10 text-foreground',
          )}
        >
          {count}
        </span>
      )}
    </Button>
  );
}
