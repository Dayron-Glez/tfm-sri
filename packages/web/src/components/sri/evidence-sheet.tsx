// El panel con la evidencia de una unidad, sin salir del resumen: a la derecha
// en pantallas anchas y desde abajo en el móvil. Esc o la equis lo cierran y
// el foco vuelve a la fila. «Abrir en Servicios» lleva a su enlace propio.
import { useQuery } from '@tanstack/react-query';
import { ExternalLinkIcon } from 'lucide-react';
import type { RefObject } from 'react';
import type { Selection } from '@/api/client';
import { serviceEvidenceQuery } from '@/api/queries';
import { buttonVariants } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useIsMobile } from '@/hooks/use-mobile';
import type { UnitRow } from '@/sections/summary-view';
import { QueryView } from './query-view';
import { UnitEvidence } from './unit-evidence';
import { OriginBadge } from './unit-badges';

interface EvidenceSheetProps {
  selection: Selection;
  /** La unidad abierta; sin ella, el panel está cerrado. */
  row: UnitRow | undefined;
  onClose: () => void;
  /** El enlace a la misma evidencia en la página de Servicios. */
  fullHref: (row: UnitRow) => string;
  /**
   * Adónde vuelve el foco al cerrar: el panel se abre desde código, no desde
   * un disparador suyo, así que Base UI no sabe cuál era.
   */
  returnFocus: RefObject<HTMLElement | null>;
}

export function EvidenceSheet({ selection, row, onClose, fullHref, returnFocus }: EvidenceSheetProps) {
  const isMobile = useIsMobile();
  return (
    <Sheet open={row !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        finalFocus={returnFocus}
        className="gap-0 data-[side=bottom]:max-h-[90svh] data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        {row && (
          <>
            <SheetHeader className="border-b pr-12">
              <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {row.serviceId} · {row.domainName}
              </span>
              <SheetTitle className="text-lg leading-snug font-semibold">{row.serviceName}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                {row.place.label}
                <OriginBadge origin={row.origin} databaseIsSimulation={selection.database === 'sri_sim'} />
              </SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto p-4">
              <SheetEvidence selection={selection} row={row} />
            </div>
            <SheetFooter className="border-t">
              <a href={fullHref(row)} className={buttonVariants({ variant: 'outline' })} onClick={onClose}>
                <ExternalLinkIcon />
                Abrir en Servicios
              </a>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SheetEvidence({ selection, row }: { selection: Selection; row: UnitRow }) {
  const evidence = useQuery(serviceEvidenceQuery(selection, row.serviceId));
  return (
    <QueryView query={evidence} what={`la evidencia de ${row.serviceId}`}>
      {(value) => <UnitEvidence evidence={value} unitId={row.unitId} />}
    </QueryView>
  );
}
