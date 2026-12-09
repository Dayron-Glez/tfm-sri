// Servicios (PLAN §11, tablero «Sección Servicios»): a la izquierda, las
// unidades con regla agrupadas por servicio; a la derecha, la evidencia de la
// abierta, la misma que el panel del resumen. Cada fila es un enlace
// #servicios/<servicio>/<unidad>, así que cada evidencia se puede compartir.
// Los nombres salen del perfil y de la API; lo simulado lleva su punto y su
// insignia (D-28).
import { useQueries, useQuery } from '@tanstack/react-query';
import { CalendarIcon, CalendarX2Icon, CheckIcon, LinkIcon } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { EstimateResponse, BuildingDetail } from '@sri/shared/api';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, estimateQuery, serviceEvidenceQuery } from '../api/queries.ts';
import { EvidenceHeader } from '../components/sri/evidence-header.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { ServiceTag } from '../components/sri/service-tag.tsx';
import { EvidenceSkeleton, UnitEvidence, type Period } from '../components/sri/unit-evidence.tsx';
import { Button, buttonVariants } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { Tooltip, TooltipContent, TooltipTrigger } from '../components/ui/tooltip.tsx';
import { cn } from 'cn';
import { revealAndFocus } from '../lib/focus.ts';
import { placeNames, type Place } from './places.ts';
import {
  selectedUnit,
  serviceListGroups,
  serviceListMeta,
  unitsMissingData,
  type ServiceListGroup,
} from './service-view.ts';
import { unitRows, type UnitRow } from './summary-view.ts';

const TITLE = 'm-0 text-[15px] font-[590] tracking-[-0.011em]';

interface ServiceSectionProps {
  selection: Selection;
  /** La unidad de la ruta; sin ella, la primera de la lista. Un servicio sin unidades en la ventana lo dice la card. */
  serviceId: string | undefined;
  unitId: string | undefined;
  /** El enlace de cada unidad: #servicios/<servicio>/<unidad>. */
  unitHref: (serviceId: string, unitId: string) => string;
  /** Pide otra ventana (sin `from` ni `to`, los últimos 7 días). */
  onSelectPeriod: (period: Partial<Period>) => void;
}

export function ServiceSection(props: ServiceSectionProps) {
  const estimate = useQuery(estimateQuery(props.selection));
  // Los nombres de lugares y dominios salen del perfil; si aún no ha llegado, se ven los ids.
  const detail = useQuery(buildingDetailQuery(props.selection.building));
  return (
    <QueryView query={estimate} what="los servicios con regla" skeleton={<ServicesSkeleton />}>
      {(value) => <Services {...props} estimate={value} detail={detail.data} />}
    </QueryView>
  );
}

interface ServicesProps extends ServiceSectionProps {
  estimate: EstimateResponse;
  detail: BuildingDetail | undefined;
}

function Services({ selection, serviceId, unitId, unitHref, onSelectPeriod, estimate, detail }: ServicesProps) {
  const places = useMemo(() => (detail ? placeNames(detail) : new Map<string, Place>()), [detail]);
  const rows = useMemo(
    () => unitRows(estimate, places, new Map(detail?.domains.map((domain) => [domain.id, domain.name]) ?? [])),
    [estimate, detail, places],
  );
  const serviceIds = [...new Set(rows.map((row) => row.serviceId))];
  // Las evidencias de todos los servicios, para marcar las unidades con datos que faltan. La API
  // ya tiene calculada la ventana, y el panel del resumen comparte estas mismas consultas.
  const missing = useQueries({
    queries: serviceIds.map((id) => serviceEvidenceQuery(selection, id)),
    combine: (results) => unitsMissingData(results.flatMap((result) => (result.data ? [result.data] : []))),
  });
  const groups = useMemo(() => serviceListGroups(rows, missing), [rows, missing]);
  const selected = selectedUnit(rows, serviceId, unitId);
  const evidenceCard = useRef<HTMLDivElement>(null);
  const evidenceTitle = useRef<HTMLHeadingElement>(null);
  const customPeriod = selection.from !== undefined || selection.to !== undefined;

  if (rows.length === 0) {
    return (
      <Card className="items-center gap-3 px-6 py-10 text-center">
        <CalendarX2Icon aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="m-0 font-medium">Ningún servicio con regla tiene unidades en este periodo</p>
        <p className="m-0 max-w-md text-sm text-muted-foreground">
          Sin datos en la ventana, las reglas no se pueden ejecutar: no hay evidencia que enseñar.
        </p>
        {customPeriod && (
          <Button variant="outline" size="sm" onClick={() => onSelectPeriod({})}>
            <CalendarIcon />
            Ver los últimos 7 días
          </Button>
        )}
      </Card>
    );
  }

  // En una columna la evidencia queda debajo de la lista: al elegir una unidad, se baja hasta ella y
  // el foco va a su título, para que el siguiente Tab siga por la evidencia y no por la lista.
  const revealEvidence = () =>
    requestAnimationFrame(() => {
      const card = evidenceCard.current;
      const list = card?.previousElementSibling;
      if (card && list && card.getBoundingClientRect().top >= list.getBoundingClientRect().bottom) {
        revealAndFocus(card, evidenceTitle.current);
      }
    });

  return (
    <div className="@container">
      <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(260px,310px)_minmax(0,1fr)]">
        <ServiceList
          groups={groups}
          meta={serviceListMeta(rows)}
          selectedKey={selected?.key}
          unitHref={unitHref}
          onPick={revealEvidence}
        />
        <Card ref={evidenceCard} className="@container min-w-0 scroll-mt-20 gap-5 p-6">
          {!selected && serviceId !== undefined && (
            <MissingService serviceId={serviceId} firstHref={unitHref(rows[0]!.serviceId, rows[0]!.unitId)} />
          )}
          {selected && (
            <>
              <EvidenceHeader
                row={selected}
                variant="page"
                titleRef={evidenceTitle}
                actions={<CopyLinkButton hash={unitHref(selected.serviceId, selected.unitId)} />}
              />
              <SelectedEvidence
                selection={selection}
                row={selected}
                places={places}
                onWiden={(period) => onSelectPeriod(period)}
              />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

/** La ruta pide un servicio sin unidades con regla en esta ventana: se dice, en vez de abrir otro. */
function MissingService({ serviceId, firstHref }: { serviceId: string; firstHref: string }) {
  return (
    <div role="status" className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <ServiceTag>{serviceId}</ServiceTag>
        <h2 className={TITLE}>No tiene unidades con regla en este periodo</h2>
      </div>
      <p className="m-0 max-w-prose text-sm text-muted-foreground">
        Sin datos de sus series en la ventana, la regla no se ha podido ejecutar. Elige otra unidad en la lista o cambia
        el periodo.
      </p>
      <a href={firstHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
        Ver la primera de la lista
      </a>
    </div>
  );
}

interface ServiceListProps {
  groups: readonly ServiceListGroup[];
  meta: string;
  selectedKey: string | undefined;
  unitHref: (serviceId: string, unitId: string) => string;
  onPick: () => void;
}

/**
 * Las unidades con regla, agrupadas por servicio. El servicio manda (tag y
 * nombre en color principal); sus unidades van sangradas y en gris, y a la
 * derecha solo pesa la cifra del nivel.
 */
function ServiceList({ groups, meta, selectedKey, unitHref, onPick }: ServiceListProps) {
  return (
    <nav
      aria-labelledby="services-title"
      className="min-w-0 @4xl:sticky @4xl:top-20 @4xl:max-h-[calc(100svh-6rem)] @4xl:overflow-y-auto @4xl:rounded-xl"
    >
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3.5 pt-4 pb-1.5">
          <h2 id="services-title" className={TITLE}>
            Servicios con regla
          </h2>
          <span className="text-[13px] whitespace-nowrap text-muted-foreground">{meta}</span>
        </div>
        <div className="flex flex-col divide-y">
          {groups.map((group, index) => (
            <div
              key={group.serviceId}
              role="group"
              aria-label={group.label}
              className="animate-row-in py-3.5 motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(index, 5) * 30}ms` }}
            >
              <div className="flex min-w-0 items-center gap-2 px-3.5 pt-0.5 pb-2">
                <ServiceTag size="sm">{group.serviceId}</ServiceTag>
                <span className="truncate text-[13px] font-[590] tracking-[-0.011em] text-foreground">
                  {group.serviceShortName}
                </span>
              </div>
              {group.items.map((item) => {
                const current = item.key === selectedKey;
                return (
                  <a
                    key={item.key}
                    href={unitHref(item.serviceId, item.unitId)}
                    aria-current={current ? 'page' : undefined}
                    aria-label={item.label}
                    onClick={onPick}
                    className={cn(
                      'group/unit relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-[5px] pr-3.5 pl-[26px] text-inherit no-underline focus-visible:outline-hidden transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                      current && 'bg-muted hover:bg-muted',
                    )}
                  >
                    {current && (
                      <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-foreground" />
                    )}
                    <span
                      className={cn(
                        'flex min-w-0 items-center gap-1.5 text-[12.5px] leading-normal transition-colors',
                        current
                          ? 'font-[510] text-foreground'
                          : 'font-normal text-muted-foreground group-hover/unit:text-foreground',
                      )}
                    >
                      <span className="truncate">{item.row.place.label}</span>
                      {item.row.simulated && <OriginDot kind="simulated" />}
                      {item.missingData && <OriginDot kind="missing" />}
                    </span>
                    <ListLevel level={item.row.level} maxLevel={item.row.maxLevel} />
                  </a>
                );
              })}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3.5 gap-y-1 border-t px-3.5 py-2.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <OriginDot kind="simulated" />
            datos simulados
          </span>
          <span className="inline-flex items-center gap-1.5">
            <OriginDot kind="missing" />
            faltan datos
          </span>
        </div>
      </Card>
    </nav>
  );
}

/**
 * El nivel en la lista: solo la cifra pesa («**3** de 4»), sin puntos, para que
 * el servicio y no la fila lleve la vista. «Desconocido», en gris y sin
 * insignia. Lo lee la etiqueta de la fila.
 */
function ListLevel({ level, maxLevel }: { level: number | null; maxLevel: number }) {
  if (level === null) {
    return (
      <span aria-hidden="true" className="text-xs/normal whitespace-nowrap text-muted-foreground">
        desconocido
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="text-xs/normal whitespace-nowrap text-muted-foreground tabular-nums">
      <b className="text-[13px] font-[590] text-foreground">{level}</b> de {maxLevel}
    </span>
  );
}

/** El punto de una fila: violeta si usa datos simulados, rojo si le faltan días. Lo dice también su etiqueta. */
function OriginDot({ kind }: { kind: 'simulated' | 'missing' }) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-1.5 shrink-0 rounded-full', kind === 'simulated' ? 'bg-simulated' : 'bg-destructive-mark')}
    />
  );
}

function SelectedEvidence({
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
    <QueryView query={evidence} what={`la evidencia de ${row.serviceId}`} skeleton={<EvidenceSkeleton />}>
      {(value) => (
        <UnitEvidence evidence={value} unitId={row.unitId} variant="page" places={places} onWiden={onWiden} />
      )}
    </QueryView>
  );
}

/** Copia el enlace absoluto de la unidad; el icono pasa a ✓ un momento. */
function CopyLinkButton({ hash }: { hash: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Enlace copiado', { description: hash });
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('No se ha podido copiar el enlace', { description: url });
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Copiar el enlace de esta unidad"
            onClick={() => void copy()}
          />
        }
      >
        {copied ? <CheckIcon /> : <LinkIcon />}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        Copiar <span className="font-mono">{hash}</span>
      </TooltipContent>
    </Tooltip>
  );
}

/** La forma de la sección mientras carga: la lista y la evidencia. */
function ServicesSkeleton() {
  return (
    <div className="@container">
      <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(260px,310px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5 rounded-xl border bg-card p-3.5">
          <Skeleton className="mb-2 h-4 w-3/5" />
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="flex flex-col gap-2 py-2">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-2 w-5/6" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-5 rounded-xl border bg-card p-6">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <EvidenceSkeleton />
        </div>
      </div>
    </div>
  );
}
