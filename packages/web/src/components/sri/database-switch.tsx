// La base que se lee: la vivienda (sri_real) o la simulación (sri_sim, D-11).
// Con la barra plegada queda un solo botón que cambia de una a otra.
import type { ApiDatabase } from '@sri/shared/api';
import { FlaskConicalIcon, HouseIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface DatabaseSwitchProps {
  database: ApiDatabase;
  onChange: (database: ApiDatabase) => void;
}

export function DatabaseSwitch({ database, onChange }: DatabaseSwitchProps) {
  const { state, isMobile } = useSidebar();
  const simulation = database === 'sri_sim';

  if (state === 'collapsed' && !isMobile) {
    const label = simulation
      ? 'Base de simulación. Cambiar a la de la vivienda'
      : 'Base de la vivienda. Cambiar a la de simulación';
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              className={simulation ? 'bg-simulated/10 text-simulated hover:bg-simulated/15 hover:text-simulated' : ''}
              onClick={() => onChange(simulation ? 'sri_real' : 'sri_sim')}
            />
          }
        >
          {simulation ? <FlaskConicalIcon /> : <HouseIcon />}
        </TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span id="database-switch-label" className="px-2 text-xs font-medium text-sidebar-foreground/70">
        Base de datos
      </span>
      <ToggleGroup
        aria-labelledby="database-switch-label"
        variant="outline"
        size="sm"
        spacing={1}
        className="w-full"
        value={[database]}
        // Un clic en la que ya está elegida no la quita: siempre hay una base.
        onValueChange={(value: string[]) => {
          const next = value[0];
          if (next === 'sri_real' || next === 'sri_sim') onChange(next);
        }}
      >
        <ToggleGroupItem
          value="sri_real"
          className="flex-1 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary dark:aria-pressed:border-muted-foreground dark:aria-pressed:bg-muted dark:aria-pressed:text-foreground"
        >
          <HouseIcon />
          Vivienda
        </ToggleGroupItem>
        {/* Lo simulado conserva su violeta también en oscuro: es un dato, no decoración. */}
        <ToggleGroupItem
          value="sri_sim"
          className="flex-1 aria-pressed:border-simulated aria-pressed:bg-simulated/10 aria-pressed:text-simulated dark:aria-pressed:border-simulated/60 dark:aria-pressed:text-simulated"
        >
          <FlaskConicalIcon />
          Simulación
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
