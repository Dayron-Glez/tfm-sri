// «Recalcular»: vacía lo que la API tiene calculado para el edificio (D-96) y
// vuelve a pedirlo. En pantallas estrechas queda solo el icono. Es la acción
// principal de la vista salvo que la sección enseñe la suya (recalc-view.ts).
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
  return (
    <Button variant={variant} aria-busy={refreshing} disabled={disabled || refreshing} onClick={onRecalculate}>
      {refreshing ? <Spinner /> : <RefreshCwIcon />}
      <span className="max-sm:sr-only">{refreshing ? 'Recalculando…' : 'Recalcular'}</span>
    </Button>
  );
}
