// Cabecera de la página: plegar la barra, dónde se está (Breadcrumb), el
// periodo, copiar el enlace a la vista y «Recalcular».
import { useQuery } from '@tanstack/react-query';
import { CopyIcon } from 'lucide-react';
import { useMemo } from 'react';
import { toast } from 'sonner';
import { buildingDetailQuery } from '@/api/queries';
import { Badge } from '@/components/ui/badge';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatHash, type HashRoute } from '@/routing/hash-route';
import { placeName, placeNames, type Place } from '@/sections/places';
import { cn } from 'cn';
import { PeriodPicker } from './period-picker';
import { RecalcButton } from './recalc-button';
import type { RecalcVariant } from './recalc-view';
import { sectionInfo } from './sections';

interface SiteHeaderProps {
  route: HashRoute;
  /** El edificio que se ve; sin él (cargando o sin API) no hay miga de edificio. */
  buildingId: string | undefined;
  /** Su nombre legible, que es lo que enseña la miga (D-108). */
  buildingName: string | undefined;
  /** Su zona horaria: «hoy» y los periodos rápidos del selector van en la hora del edificio. */
  timeZone: string | undefined;
  refreshing: boolean;
  /** Se calcula una consulta que depende de la ventana: el botón del periodo enseña un spinner (D-126). */
  calculating: boolean;
  /** default salvo que la sección enseñe su propia acción principal (recalc-view.ts). */
  recalcVariant: RecalcVariant;
  /** Por qué no se puede recalcular ahora, o undefined si se puede (recalc-view.ts). */
  recalcBlocked: string | undefined;
  /** El chip del alcance de la sección; sin diario no hay campaña (recalc-view.ts). */
  showScope: boolean;
  onNavigate: (route: HashRoute) => void;
  onRecalculate: () => void;
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast.success('Enlace copiado', { description: 'Lleva a esta misma vista, con su edificio, base y periodo.' });
  } catch {
    toast.error('No se ha podido copiar el enlace', { description: window.location.href });
  }
}

export function SiteHeader({
  route,
  buildingId,
  buildingName,
  timeZone,
  refreshing,
  calculating,
  recalcVariant,
  recalcBlocked,
  showScope,
  onNavigate,
  onRecalculate,
}: SiteHeaderProps) {
  const section = sectionInfo(route.section);
  // El nombre del lugar sale del perfil, como en la página; la miga no enseña ids internos.
  const detail = useQuery({ ...buildingDetailQuery(buildingId ?? ''), enabled: buildingId !== undefined });
  const places = useMemo(() => (detail.data ? placeNames(detail.data) : new Map<string, Place>()), [detail.data]);
  const serviceCrumb =
    route.serviceId === undefined
      ? undefined
      : route.unitId === undefined
        ? route.serviceId
        : `${route.serviceId} · ${placeName(places, route.unitId).label}`;

  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b bg-background px-4 py-2">
      <SidebarTrigger size="icon" className="-ml-1" aria-label="Plegar o desplegar la barra lateral (Ctrl+B)" />
      {/* Con alto fijo, el self-stretch del Separator lo deja pegado arriba: se centra con el botón y la miga. */}
      <Separator orientation="vertical" className="mr-1 data-vertical:h-4 data-vertical:self-center" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {buildingId && (
            <>
              <BreadcrumbItem className="hidden truncate md:inline-flex">{buildingName}</BreadcrumbItem>
              <BreadcrumbSeparator className="hidden md:block" />
            </>
          )}
          {/* En el móvil, con una unidad abierta, solo la unidad: la sección ya la dice el h1. */}
          <BreadcrumbItem className={cn(serviceCrumb !== undefined && 'max-md:hidden')}>
            {serviceCrumb === undefined ? (
              <BreadcrumbPage>{section.title}</BreadcrumbPage>
            ) : (
              <BreadcrumbLink href={formatHash({ ...route, serviceId: undefined, unitId: undefined })}>
                {section.title}
              </BreadcrumbLink>
            )}
          </BreadcrumbItem>
          {serviceCrumb !== undefined && (
            <>
              <BreadcrumbSeparator className="max-md:hidden" />
              <BreadcrumbItem className="min-w-0">
                {/* Salta de línea en vez de cortarse; la cabecera crece si hace falta. */}
                <BreadcrumbPage className="leading-snug">{serviceCrumb}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="flex items-center gap-2">
        {/* El periodo y el enlace también en el móvil, en iconos; el alcance es solo un aviso y ahí no cabe. */}
        {section.scope === undefined ? (
          <PeriodPicker
            period={{ from: route.from, to: route.to }}
            database={route.database}
            timeZone={timeZone}
            busy={calculating}
            onChange={(period) => onNavigate({ ...route, from: period.from, to: period.to })}
          />
        ) : (
          showScope && (
            <Badge variant="outline" size="lg" className="max-md:hidden">
              {section.scope}
            </Badge>
          )
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button variant="ghost" size="icon" aria-label="Copiar el enlace a esta vista" onClick={copyLink} />
            }
          >
            <CopyIcon />
          </TooltipTrigger>
          <TooltipContent>Copiar el enlace a esta vista</TooltipContent>
        </Tooltip>
        <RecalcButton
          refreshing={refreshing}
          variant={recalcVariant}
          blockedReason={recalcBlocked}
          onRecalculate={onRecalculate}
        />
      </div>
    </header>
  );
}
