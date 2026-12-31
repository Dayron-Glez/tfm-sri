// El panel con la evidencia de una unidad, sin salir del resumen: a la derecha
// en pantallas anchas y desde abajo en el móvil. Es la misma evidencia que la
// página de Servicios, con una sola cabecera: abrir en página completa y
// cerrar, sin pie. Al abrirse, el foco va a su título: el lector empieza por
// qué servicio es, no por «Abrir en página completa». Esc o la equis lo
// cierran y el foco vuelve a la fila.
import { useQuery } from '@tanstack/react-query';
import { ChevronLeftIcon, ChevronRightIcon, Maximize2Icon, XIcon } from 'lucide-react';
import { useRef, type RefObject } from 'react';
import type { Selection } from '@/api/client';
import { serviceEvidenceQuery } from '@/api/queries';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useIsMobile } from '@/hooks/use-mobile';
import type { Place } from '@/sections/places';
import type { UnitRow } from '@/sections/summary-view';
import { EvidenceHeader } from './evidence-header';
import { QueryView } from './query-view';
import { EvidenceSkeleton, UnitEvidence, type Period } from './unit-evidence';

interface EvidenceSheetProps {
  selection: Selection;
  /** La unidad abierta; sin ella, el panel está cerrado. */
  row: UnitRow | undefined;
  /** Los nombres del perfil, para las series y la nota de datos. */
  places: ReadonlyMap<string, Place>;
  onClose: () => void;
  /** El enlace a la misma evidencia en la página de Servicios. */
  fullHref: (row: UnitRow) => string;
  /**
   * «Ampliar a 14 días»: abre la misma evidencia en la página de Servicios con
   * esa ventana; el resumen conserva la suya.
   */
  onWiden: (row: UnitRow, period: Period) => void;
  /**
   * Adónde vuelve el foco al cerrar: el panel se abre desde código, no desde
   * un disparador suyo, así que Base UI no sabe cuál era.
   */
  returnFocus: RefObject<HTMLElement | null>;
  /** Abierto desde una nota de varias unidades: cuál es y cómo pasar a otra. */
  steps?: EvidenceSteps;
}

export interface EvidenceSteps {
  /** La posición de la unidad abierta, desde 0. */
  index: number;
  total: number;
  onStep: (index: number) => void;
}

export function EvidenceSheet({
  selection,
  row,
  places,
  onClose,
  fullHref,
  onWiden,
  returnFocus,
  steps,
}: EvidenceSheetProps) {
  const isMobile = useIsMobile();
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet open={row !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side={isMobile ? 'bottom' : 'right'}
        initialFocus={title}
        finalFocus={returnFocus}
        showCloseButton={false}
        className="gap-0 data-[side=bottom]:max-h-[90svh] data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        {row && (
          <>
            <SheetHeader className="border-b p-4">
              <EvidenceHeader
                row={row}
                variant="panel"
                titleRef={title}
                actions={
                  <>
                    {steps && <StepControls steps={steps} />}
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <a
                            href={fullHref(row)}
                            aria-label="Abrir en página completa"
                            className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
                            onClick={onClose}
                          />
                        }
                      >
                        <Maximize2Icon />
                      </TooltipTrigger>
                      <TooltipContent side="bottom">Abrir en página completa</TooltipContent>
                    </Tooltip>
                    <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Cerrar el panel" />}>
                      <XIcon />
                    </SheetClose>
                  </>
                }
              />
              <SheetDescription className="sr-only">
                Evidencia de {row.serviceId} en {row.place.label}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col overflow-x-hidden overflow-y-auto p-4">
              <SheetEvidence
                selection={selection}
                row={row}
                places={places}
                onWiden={(period) => {
                  onClose();
                  onWiden(row, period);
                }}
              />
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** «‹ 1 de 2 ›»: recorre las unidades de la nota sin cerrar el panel. */
function StepControls({ steps }: { steps: EvidenceSteps }) {
  const { index, total, onStep } = steps;
  return (
    <div role="group" aria-label="Unidades de la nota" className="mr-1 flex items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Unidad anterior"
        disabled={index === 0}
        onClick={() => onStep(index - 1)}
      >
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-12 text-center text-xs text-muted-foreground tabular-nums" aria-live="polite">
        {index + 1} de {total}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Unidad siguiente"
        disabled={index === total - 1}
        onClick={() => onStep(index + 1)}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  );
}

function SheetEvidence({
  selection,
  row,
  places,
  onWiden,
}: {
  selection: Selection;
  row: UnitRow;
  places: ReadonlyMap<string, Place>;
  onWiden: (period: Period) => void;
}) {
  const evidence = useQuery(serviceEvidenceQuery(selection, row.serviceId));
  return (
    <QueryView
      query={evidence}
      what={`la evidencia de ${row.serviceId}`}
      skeleton={<EvidenceSkeleton variant="panel" />}
    >
      {(value) => (
        <UnitEvidence evidence={value} unitId={row.unitId} variant="panel" places={places} onWiden={onWiden} />
      )}
    </QueryView>
  );
}
