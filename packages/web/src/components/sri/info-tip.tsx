// La «i» que explica un término («Qué es un hueco»). Es un Popover y no un
// Tooltip: el tooltip de Base UI solo se abre con el ratón encima o con el foco
// del teclado, así que en un móvil táctil el texto no se podía leer. Se abre al
// pulsar (también al pasar el ratón), Esc lo cierra y el foco vuelve a la «i».
import { InfoIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from 'cn';

interface InfoTipProps {
  /** La pregunta que responde: es el nombre del botón y del panel. */
  label: string;
  children: ReactNode;
  className?: string;
  iconClassName?: string;
}

export function InfoTip({ label, children, className, iconClassName = 'size-3.5' }: InfoTipProps) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={0}
        render={
          <button
            type="button"
            aria-label={label}
            className={cn(
              'inline-flex rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden data-popup-open:text-foreground',
              className,
            )}
          />
        }
      >
        <InfoIcon aria-hidden="true" className={iconClassName} />
      </PopoverTrigger>
      <PopoverContent aria-label={label} side="top" className="w-auto max-w-72 gap-0 p-3 text-xs font-normal">
        {children}
      </PopoverContent>
    </Popover>
  );
}
