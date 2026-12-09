// Si la API del motor responde, en el pie de la barra lateral. El punto lleva
// siempre su texto al lado o, con la barra plegada, en un tooltip: el color no
// va solo.
import { cn } from 'cn';
import { useSidebar } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export type EngineState = 'connected' | 'busy' | 'down';

const TEXT: Record<EngineState, string> = {
  connected: 'Motor conectado',
  busy: 'Calculando…',
  down: 'Motor sin respuesta',
};

const DOT: Record<EngineState, string> = {
  connected: 'bg-success-mark',
  busy: 'bg-warning-mark motion-safe:animate-pulse',
  down: 'bg-destructive-mark',
};

export function EngineStatus({ state }: { state: EngineState }) {
  const { state: sidebarState, isMobile } = useSidebar();
  const collapsed = sidebarState === 'collapsed' && !isMobile;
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
        <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', DOT[state])} />
        <span className={cn('truncate', collapsed && 'sr-only')}>{TEXT[state]}</span>
      </TooltipTrigger>
      <TooltipContent side="right" hidden={!collapsed}>
        {TEXT[state]}
      </TooltipContent>
    </Tooltip>
  );
}
