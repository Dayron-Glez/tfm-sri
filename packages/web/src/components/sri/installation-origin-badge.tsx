// De dónde salen los datos de una instalación: medida, simulada (violeta,
// D-28), declarativa o sin datos. Siempre con icono y palabra.
import { Badge } from '@/components/ui/badge';
import { INSTALLATION_ORIGIN_LABELS, type InstallationOrigin } from '@/sections/building-view';
import { ORIGIN_ICONS } from './building-icons';

const VARIANTS = {
  measured: 'secondary',
  simulated: 'simulated',
  declarative: 'outline',
  no_data: 'destructive',
} as const satisfies Record<InstallationOrigin, string>;

export function InstallationOriginBadge({ origin }: { origin: InstallationOrigin }) {
  const Icon = ORIGIN_ICONS[origin];
  return (
    <Badge variant={VARIANTS[origin]}>
      <Icon aria-hidden="true" />
      {INSTALLATION_ORIGIN_LABELS[origin]}
    </Badge>
  );
}
