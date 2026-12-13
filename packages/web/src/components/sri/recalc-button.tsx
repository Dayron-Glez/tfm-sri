// «Recalcular»: vacía lo que la API tiene calculado para el edificio (D-96) y
// vuelve a pedirlo. Es la acción principal de la vista salvo que la sección
// enseñe la suya (recalc-view.ts). En pantallas estrechas queda solo el icono,
// en un botón ghost: un cuadrado de color sin texto pesaría más que el título.
import { RefreshCwIcon } from 'lucide-react';
import { useId, type ReactElement } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { RecalcVariant } from './recalc-view';

interface RecalcButtonProps {
  /** Se ha pulsado y la API vacía lo calculado. */
  refreshing: boolean;
  /** El motor calcula una consulta (al cargar, al cambiar de ventana o tras pulsarlo): también gira. */
  calculating: boolean;
  variant: RecalcVariant;
  /** Por qué no se puede pulsar; sin él, se puede. */
  blockedReason?: string | undefined;
  onRecalculate: () => void;
}

export function RecalcButton({ refreshing, calculating, variant, blockedReason, onRecalculate }: RecalcButtonProps) {
  // Gira mientras se calcula, no solo mientras dura la petición de recalcular, que es corta: lo que tarda es el
  // cálculo de después (#231). Pulsado dice «Recalculando…»; si el cálculo viene de otra parte, «Calculando…».
  const busy = refreshing || calculating;
  const label = refreshing ? 'Recalculando…' : calculating ? 'Calculando…' : 'Recalcular';
  // El spinner, oculto: el texto ya dice lo que pasa, y su role=status sería otra región viva (D-113).
  const icon = busy ? <Spinner aria-hidden="true" /> : <RefreshCwIcon />;
  const reasonId = useId();
  // Enfocable aunque esté desactivado: un botón disabled pierde el foco al pulsarlo y el foco salta al body.
  const common = {
    'aria-busy': busy,
    disabled: blockedReason !== undefined || busy,
    focusableWhenDisabled: true,
    onClick: onRecalculate,
    'aria-describedby': blockedReason === undefined ? undefined : reasonId,
  };
  // Desactivado, el motivo sale al pasar por encima o enfocarlo, y el lector lo lee como descripción.
  // El Tooltip está siempre, desactivado si no hay motivo: si apareciera solo al bloquearse (empieza un
  // cálculo largo tras pulsarlo), el botón se volvería a montar y el foco caería en el body.
  const explained = (button: ReactElement) => (
    <Tooltip disabled={blockedReason === undefined}>
      <TooltipTrigger render={button} />
      {blockedReason !== undefined && <TooltipContent side="bottom">{blockedReason}</TooltipContent>}
    </Tooltip>
  );
  return (
    <>
      {explained(
        <Button variant={variant} className="max-sm:hidden" {...common}>
          {icon}
          {label}
        </Button>,
      )}
      {explained(
        <Button variant="ghost" size="icon" aria-label={label} className="sm:hidden" {...common}>
          {icon}
        </Button>,
      )}
      {blockedReason !== undefined && (
        <span id={reasonId} hidden>
          {blockedReason}
        </span>
      )}
    </>
  );
}
