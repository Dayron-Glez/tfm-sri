// «Recalcular»: vacía lo que la API tiene calculado para el edificio (D-96) y
// vuelve a pedirlo. En pantallas estrechas queda solo el icono.
import { RefreshCwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

interface RecalcButtonProps {
  refreshing: boolean;
  disabled?: boolean;
  onRecalculate: () => void;
}

export function RecalcButton({ refreshing, disabled = false, onRecalculate }: RecalcButtonProps) {
  return (
    <Button variant="secondary" aria-busy={refreshing} disabled={disabled || refreshing} onClick={onRecalculate}>
      {refreshing ? <Spinner /> : <RefreshCwIcon />}
      <span className="max-sm:sr-only">{refreshing ? 'Recalculando…' : 'Recalcular'}</span>
    </Button>
  );
}
