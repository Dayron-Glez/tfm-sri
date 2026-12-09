// «simulado» con su matraz (D-28): el color no va solo, siempre con la palabra.
import { FlaskConicalIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Badge } from '@/components/ui/badge';

export function SimulatedBadge({
  title = 'Datos simulados: no entran en la validación real',
  size,
}: {
  title?: string;
  /** md junto a controles de tarjeta; si no, el tamaño de texto. */
  size?: ComponentProps<typeof Badge>['size'];
}) {
  return (
    <Badge variant="simulated" size={size} title={title}>
      <FlaskConicalIcon aria-hidden="true" />
      simulado
    </Badge>
  );
}
