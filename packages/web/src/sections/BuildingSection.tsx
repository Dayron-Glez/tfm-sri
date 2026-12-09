// Edificio (PLAN §11, tablero «SecEdificio» del lienzo): los indicadores de las
// instalaciones por origen, las zonas con sus instalaciones y sus reglas, la
// clasificación de los 54 servicios y lo que falta medir; si todo es simulado,
// un aviso de edificio de prueba, y las incoherencias del perfil. Sale del perfil (la API), no de la base; con
// la de simulación, todo lo que da datos es simulado (D-28). El estado de la
// ingesta solo dice qué medidas llevan un día sin datos.
import type { BuildingDetail } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import {
  ActivityIcon,
  ClipboardListIcon,
  FlaskConicalIcon,
  HouseIcon,
  ListChecksIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, dataStatusQuery } from '../api/queries.ts';
import { BuildingZones } from '../components/sri/building-zones.tsx';
import { MeasureMore } from '../components/sri/measure-more.tsx';
import { ServiceClassification } from '../components/sri/service-classification.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { ServiceTag } from '../components/sri/service-tag.tsx';
import { SimulatedBadge } from '../components/sri/simulated-badge.tsx';
import { Card, CardContent } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { cn } from 'cn';
import {
  buildingKpis,
  installationOrigins,
  isAllSimulated,
  measureMore,
  simulatedBuildingNotice,
  staleInstallations,
  zoneCards,
  type InstallationOrigin,
  type Kpi,
  type KpiKey,
} from './building-view.ts';

interface BuildingSectionProps {
  selection: Selection;
  /** El enlace a la evidencia de un servicio, en la página de Servicios. */
  serviceHref: (serviceId: string) => string;
}

export function BuildingSection({ selection, serviceHref }: BuildingSectionProps) {
  const detail = useQuery(buildingDetailQuery(selection.building));
  const simulation = selection.database === 'sri_sim';
  // Qué medidas llevan 24 h sin datos: solo tiene sentido en la base real.
  const status = useQuery({ ...dataStatusQuery(selection), enabled: !simulation });
  const stale = useMemo(() => (status.data ? staleInstallations(status.data.series) : undefined), [status.data]);
  return (
    <QueryView query={detail} what="el edificio" skeleton={<BuildingSkeleton />}>
      {(value) => <Building detail={value} simulation={simulation} stale={stale} serviceHref={serviceHref} />}
    </QueryView>
  );
}

interface BuildingProps {
  detail: BuildingDetail;
  simulation: boolean;
  /** Las medidas sin datos recientes; undefined mientras no se sabe. */
  stale: ReadonlySet<string> | undefined;
  serviceHref: (serviceId: string) => string;
}

function Building({ detail, simulation, stale, serviceHref }: BuildingProps) {
  const origins = useMemo(
    (): ReadonlyMap<string, InstallationOrigin> =>
      installationOrigins(detail, { simulation, stale: stale ?? new Set() }),
    [detail, simulation, stale],
  );
  const kpis = buildingKpis(detail, origins, { simulation, recentKnown: stale !== undefined });
  const cards = useMemo(() => zoneCards(detail, origins), [detail, origins]);
  const allSimulated = isAllSimulated(detail);
  const toMeasure = useMemo(() => (allSimulated ? [] : measureMore(detail)), [allSimulated, detail]);
  return (
    <div className="flex flex-col gap-5">
      {allSimulated && (
        // Un edificio de prueba, como el simulado 2: card propia, sin icono ni fondo de aviso.
        <Card size="sm" role="note" aria-label="Edificio simulado">
          <CardContent className="flex-row flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 text-sm text-muted-foreground">{simulatedBuildingNotice(detail)}</p>
            <SimulatedBadge />
          </CardContent>
        </Card>
      )}
      {detail.warnings.length > 0 && <ProfileWarnings warnings={detail.warnings} />}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.key} kpi={kpi} serviceHref={serviceHref} />
        ))}
      </div>
      <BuildingZones detail={detail} origins={origins} cards={cards} serviceHref={serviceHref} />
      <ServiceClassification detail={detail} origins={origins} simulation={simulation} serviceHref={serviceHref} />
      {/* Un edificio de prueba no tiene nada que comprar: todo se simula. */}
      {toMeasure.length > 0 && <MeasureMore items={toMeasure} serviceHref={serviceHref} />}
    </div>
  );
}

const KPI_ICONS: Record<KpiKey, LucideIcon> = {
  zones: HouseIcon,
  measured: ActivityIcon,
  simulated: FlaskConicalIcon,
  declarative: ClipboardListIcon,
  rules: ListChecksIcon,
};

/** Un indicador sin caja de icono: el icono suelto junto a la etiqueta, en violeta solo en «simuladas». */
function KpiCard({ kpi, serviceHref }: { kpi: Kpi; serviceHref: (serviceId: string) => string }) {
  const Icon = KPI_ICONS[kpi.key];
  return (
    <Card size="sm">
      <CardContent className="gap-1.5">
        <span className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
          <Icon aria-hidden="true" className={cn('size-4', kpi.key === 'simulated' && 'text-simulated')} />
          {kpi.label}
        </span>
        <span className="text-[30px] leading-[1.15] font-[590] tracking-[-0.022em] tabular-nums">
          {kpi.value}
          {kpi.of !== undefined && (
            <span className="ml-1 text-sm font-normal tracking-normal text-muted-foreground">/ {kpi.of}</span>
          )}
        </span>
        {(kpi.foot !== '' || (kpi.tags?.length ?? 0) > 0) && (
          <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted-foreground">
            {kpi.alert && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive-mark" />}
            {kpi.foot}
            {kpi.tags?.map((serviceId) => (
              <ServiceTag
                key={serviceId}
                render={<a href={serviceHref(serviceId)} aria-label={`Ver ${serviceId} en Servicios`} />}
              >
                {serviceId}
              </ServiceTag>
            ))}
          </span>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Las incoherencias entre el perfil y el catálogo que encuentra el motor (un
 * servicio que no existe, un nivel declarado fuera de rango): el motor las
 * ignora, pero quien escribe el perfil tiene que verlas.
 */
function ProfileWarnings({ warnings }: { warnings: readonly string[] }) {
  return (
    <Card size="sm" role="note" aria-labelledby="profile-warnings">
      <CardContent className="gap-1.5">
        <p id="profile-warnings" className="flex items-center gap-1.5 text-sm font-[510]">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-destructive-mark" />
          {warnings.length === 1
            ? 'El perfil tiene una incoherencia con el catálogo'
            : `El perfil tiene ${warnings.length} incoherencias con el catálogo`}
        </p>
        <ul className="flex flex-col gap-0.5 text-[13px] text-muted-foreground">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** La forma del edificio mientras carga: los indicadores y la rejilla de zonas. */
function BuildingSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="flex flex-col gap-2.5 rounded-xl border bg-card px-4 py-4">
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-7 w-1/3" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
        <Skeleton className="h-4 w-1/4" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-3">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div key={index} className="flex flex-col gap-3 rounded-lg border p-3.5">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
