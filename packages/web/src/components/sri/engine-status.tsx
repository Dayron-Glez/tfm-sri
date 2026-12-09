// Si la API del motor responde, en el pie de la barra lateral. Cada estado
// tiene su forma (marca, rueda, aspa) además de su color, y su texto al lado
// o, con la barra plegada, en un tooltip: el color no va solo.
import { CircleCheckIcon, CircleXIcon, LoaderCircleIcon, type LucideIcon } from 'lucide-react';
import { cn } from 'cn';
import { useSidebar } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export type EngineState = 'connected' | 'busy' | 'down';

const TEXT: Record<EngineState, string> = {
  connected: 'Motor conectado',
  busy: 'Calculando…',
  down: 'Motor sin respuesta',
};

const MARK: Record<EngineState, { Icon: LucideIcon; className: string }> = {
  connected: { Icon: CircleCheckIcon, className: 'text-success-mark' },
  busy: { Icon: LoaderCircleIcon, className: 'text-warning-mark motion-safe:animate-spin' },
  down: { Icon: CircleXIcon, className: 'text-destructive-mark' },
};

export function EngineStatus({ state }: { state: EngineState }) {
  const { state: sidebarState, isMobile } = useSidebar();
  const collapsed = sidebarState === 'collapsed' && !isMobile;
  const { Icon, className } = MARK[state];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            // Sin role=status: cambia en cada consulta. La caída y la vuelta del motor las anuncia App.
            // Plegada, se enfoca con el teclado para ver el tooltip.
            tabIndex={collapsed ? 0 : undefined}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
        }
      >
        <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', className)} />
        <span className={cn('truncate', collapsed && 'sr-only')}>{TEXT[state]}</span>
      </TooltipTrigger>
      <TooltipContent side="right" hidden={!collapsed}>
        {TEXT[state]}
      </TooltipContent>
    </Tooltip>
  );
}
