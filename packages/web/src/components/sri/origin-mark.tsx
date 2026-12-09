// La marca de una unidad o de una casilla: el matraz si usa datos simulados
// (D-28) y el círculo con aspa si está sin datos, como en Datos. Las distingue
// la forma, no solo el color (WCAG 1.4.1); quien la usa dice lo mismo en texto.
import { CircleXIcon, FlaskConicalIcon } from 'lucide-react';
import { cn } from 'cn';

export type OriginMarkKind = 'simulated' | 'missing';

export function OriginMark({ kind, className }: { kind: OriginMarkKind; className?: string }) {
  const Icon = kind === 'simulated' ? FlaskConicalIcon : CircleXIcon;
  return (
    <Icon
      aria-hidden="true"
      className={cn('size-3 shrink-0', kind === 'simulated' ? 'text-simulated' : 'text-destructive', className)}
    />
  );
}
