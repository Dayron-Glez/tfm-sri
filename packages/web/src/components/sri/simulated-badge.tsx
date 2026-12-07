// «simulado» con su matraz (D-28): el color no va solo, siempre con la palabra.
import { FlaskConicalIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

export function SimulatedBadge({ title = 'Datos simulados: no entran en la validación real' }: { title?: string }) {
  return (
    <Badge variant="simulated" title={title}>
      <FlaskConicalIcon aria-hidden="true" />
      simulado
    </Badge>
  );
}
