// «Recalcular»: vacía lo que la API tiene calculado para el edificio (D-96) y
// vuelve a pedirlo. Es la acción principal de la vista salvo que la sección
// enseñe la suya (recalc-view.ts). En pantallas estrechas queda solo el icono,
// en un botón ghost: un cuadrado de color sin texto pesaría más que el título.
import { RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import type { RecalcVariant } from './recalc-view';

interface RecalcButtonProps {
  refreshing: boolean;
  variant: RecalcVariant;
  disabled?: boolean;
  onRecalculate: () => void;
}

export function RecalcButton({ refreshing, variant, disabled = false, onRecalculate }: RecalcButtonProps) {
  const label = refreshing ? 'Recalculando…' : 'Recalcular';
  const icon = refreshing ? <Spinner /> : <RefreshCwIcon />;
  // Enfocable aunque esté desactivado: un botón disabled pierde el foco al pulsarlo y el foco salta al body.
  const common = {
    'aria-busy': refreshing,
    disabled: disabled || refreshing,
    focusableWhenDisabled: true,
    onClick: onRecalculate,
  };
  return (
    <>
      <Button variant={variant} className="max-sm:hidden" {...common}>
        {icon}
        {label}
      </Button>
      <Button variant="ghost" size="icon" aria-label={label} className="sm:hidden" {...common}>
        {icon}
      </Button>
    </>
  );
}
