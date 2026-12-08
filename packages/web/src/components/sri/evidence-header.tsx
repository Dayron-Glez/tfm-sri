// La cabecera de la evidencia de una unidad, la misma en la página de
// Servicios y en el panel del resumen (tablero «Evidencia»): el nombre del
// servicio y, debajo, su tag, el dominio, la unidad, de dónde salen los datos
// y «desconocido» si la regla no juzga. Las acciones van a la derecha.
import type { ReactNode } from 'react';
import { SheetTitle } from '@/components/ui/sheet';
import type { UnitRow } from '@/sections/summary-view';
import { cn } from 'cn';
import { PlaceIcon } from './place-icon';
import { ServiceTag } from './service-tag';
import { OriginBadge, UnknownBadge } from './unit-badges';

interface EvidenceHeaderProps {
  row: UnitRow;
  /** En el panel, el título es el del diálogo. */
  variant: 'page' | 'panel';
  actions: ReactNode;
  className?: string;
}

export function EvidenceHeader({ row, variant, actions, className }: EvidenceHeaderProps) {
  const title = cn(
    'm-0 leading-[1.3] font-[590] tracking-[-0.0125em] text-balance text-foreground',
    variant === 'page' ? 'text-xl' : 'text-lg',
  );
  return (
    <header className={cn('flex items-start gap-3', className)}>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {variant === 'panel' ? (
          <SheetTitle className={title}>{row.serviceName}</SheetTitle>
        ) : (
          <h2 className={title}>{row.serviceName}</h2>
        )}
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <ServiceTag>{row.serviceId}</ServiceTag>
          {row.domainName && <span className="text-[13px] text-muted-foreground">{row.domainName}</span>}
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
            <PlaceIcon icon={row.place.icon} className="size-3.5" />
            {row.place.label}
          </span>
          <OriginBadge origin={row.dataOrigin} />
          {row.level === null && <UnknownBadge />}
        </div>
      </div>
      <div className="flex shrink-0 gap-1">{actions}</div>
    </header>
  );
}
