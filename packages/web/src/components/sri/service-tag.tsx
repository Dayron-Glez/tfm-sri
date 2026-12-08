// El tag de un servicio: su id del catálogo en mono, con borde fino de 4 px.
// Neutro en las listas y las cabeceras; violeta en la nota de los servicios
// con datos simulados (D-28).
import { cn } from 'cn';
import type { ComponentProps } from 'react';

interface ServiceTagProps extends ComponentProps<'span'> {
  serviceId: string;
  simulated?: boolean;
  /** sm en las listas (20 px); md en las cabeceras (22 px). */
  size?: 'sm' | 'md';
}

export function ServiceTag({ serviceId, simulated = false, size = 'md', className, ...props }: ServiceTagProps) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-[4px] border font-mono font-[510] tracking-[-0.01em] whitespace-nowrap',
        size === 'sm' ? 'h-5 px-1.5 text-[11.5px]' : 'h-5.5 px-2 text-xs',
        simulated ? 'border-simulated/30 bg-simulated/10 text-simulated' : 'border-border text-foreground',
        className,
      )}
      {...props}
    >
      {serviceId}
    </span>
  );
}
