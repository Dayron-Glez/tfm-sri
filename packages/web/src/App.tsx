// Web de resultados (PLAN §11, D-103): barra lateral con las cinco secciones y
// una sección por página. La ruta (sección, servicio, edificio, base y
// ventana) vive en el hash, así que cada vista se puede compartir con un
// enlace. Los edificios salen de la API: ninguno está fijado en el código. Del
// resumen se llega a la evidencia de cada servicio (criterio de la fase 5).
import { BuildingDetailSchema, BuildingListSchema } from '@sri/shared/api';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiGet, apiPost, type Selection } from './api/client.ts';
import { useResource } from './api/use-resource.ts';
import { ResourceView } from './components/ResourceView.tsx';
import { AppSidebar } from './components/sri/app-sidebar.tsx';
import type { EngineState } from './components/sri/engine-status.tsx';
import { sectionInfo } from './components/sri/sections.ts';
import { SimulationBanner } from './components/sri/simulation-banner.tsx';
import { SiteHeader } from './components/sri/site-header.tsx';
import { SidebarInset, SidebarProvider } from './components/ui/sidebar.tsx';
import { formatHash, useHashRoute, type HashRoute } from './routing/hash-route.ts';
import { BuildingSection } from './sections/BuildingSection.tsx';
import { DataSection } from './sections/DataSection.tsx';
import { ScenariosSection } from './sections/ScenariosSection.tsx';
import { ServiceSection } from './sections/ServiceSection.tsx';
import { SummarySection } from './sections/SummarySection.tsx';

export function App() {
  const [route, navigate] = useHashRoute();
  const [buildings, reloadBuildings] = useResource(
    (signal) => apiGet('/buildings', {}, BuildingListSchema, signal),
    [],
  );
  /** Cambia al recalcular, para que las secciones vuelvan a pedir sus datos. */
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const list = buildings.status === 'ready' ? buildings.value.buildings : undefined;
  // Un enlace con un edificio que ya no existe muestra el primero.
  const current = list?.find((building) => building.id === route.building) ?? list?.[0];
  const engine: EngineState =
    buildings.status === 'error' ? 'down' : buildings.status === 'loading' || refreshing ? 'busy' : 'connected';
  const section = sectionInfo(route.section);

  // Cada sección es una página: empieza arriba, no donde se quedó la anterior.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route.section]);

  const recalculate = async () => {
    if (!current) return;
    setRefreshing(true);
    try {
      await apiPost(`/buildings/${current.id}/refresh`);
      setVersion((value) => value + 1);
      toast.success('Estimación recalculada', { description: `Resultados de ${current.id} calculados de nuevo.` });
    } catch (error) {
      toast.error('No se ha podido recalcular', {
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <SidebarProvider>
      <AppSidebar route={route} buildings={list} current={current} engine={engine} onNavigate={navigate} />
      <SidebarInset className="min-w-0 bg-canvas">
        <SiteHeader
          route={route}
          buildingId={current?.id}
          refreshing={refreshing}
          onNavigate={navigate}
          onRecalculate={() => void recalculate()}
        />
        {route.database === 'sri_sim' && (
          <SimulationBanner onLeave={() => navigate({ ...route, database: 'sri_real' })} />
        )}
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6" aria-busy={refreshing}>
          <div className="flex items-center gap-3">
            <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg border bg-background text-primary sm:flex">
              <section.icon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight">{section.title}</h1>
              <p className="text-sm text-muted-foreground">{section.description}</p>
            </div>
          </div>
          {/* Las secciones anteriores, con sus estilos, hasta que cada una se reescriba (#143–#148). */}
          <div
            key={route.section}
            className="legacy motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
          >
            <ResourceView resource={buildings} what="la lista de edificios" onRetry={reloadBuildings}>
              {() =>
                current === undefined ? (
                  <p className="status">No hay ningún edificio en config/edificios.</p>
                ) : (
                  <SectionContent
                    route={route}
                    selection={{ building: current.id, database: route.database, from: route.from, to: route.to }}
                    timeZone={current.timezone}
                    version={version}
                    onNavigate={navigate}
                  />
                )
              }
            </ResourceView>
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

interface SectionContentProps {
  route: HashRoute;
  selection: Selection;
  timeZone: string;
  version: number;
  onNavigate: (route: HashRoute) => void;
}

function SectionContent({ route, selection, timeZone, version, onNavigate }: SectionContentProps) {
  // Lo usan la sección del edificio y la lista de servicios.
  const [detail, reloadDetail] = useResource(
    (signal) => apiGet(`/buildings/${selection.building}`, {}, BuildingDetailSchema, signal),
    [selection.building, version],
  );
  const simulation = selection.database === 'sri_sim';
  const serviceRoute = (serviceId: string): HashRoute => ({
    ...route,
    section: 'servicios',
    serviceId,
    unitId: undefined,
  });

  switch (route.section) {
    case 'resumen':
      return (
        <section className="section" aria-label="Resumen">
          <SummarySection
            selection={selection}
            version={version}
            serviceHref={(serviceId, unitId) => formatHash({ ...serviceRoute(serviceId), unitId })}
          />
        </section>
      );
    case 'edificio':
      return (
        <section className="section" aria-label="Edificio">
          <BuildingSection detail={detail} onRetry={reloadDetail} simulation={simulation} />
        </section>
      );
    case 'servicios':
      return (
        <section className="section" aria-label="Servicios">
          <ResourceView resource={detail} what="los servicios del edificio" onRetry={reloadDetail}>
            {(value) => {
              const ruleServiceIds = value.services
                .filter((service) => service.state === 'rule')
                .map((service) => service.serviceId);
              const selected =
                route.serviceId !== undefined && ruleServiceIds.includes(route.serviceId)
                  ? route.serviceId
                  : ruleServiceIds[0];
              return selected === undefined ? (
                <p className="muted">Este edificio no tiene servicios que se infieran con regla.</p>
              ) : (
                <ServiceSection
                  selection={selection}
                  version={version}
                  serviceIds={ruleServiceIds}
                  serviceId={selected}
                  onSelectService={(serviceId) => onNavigate(serviceRoute(serviceId))}
                />
              );
            }}
          </ResourceView>
        </section>
      );
    case 'escenarios':
      return (
        <section className="section" aria-label="Escenarios">
          <ScenariosSection selection={selection} version={version} />
        </section>
      );
    case 'datos':
      return (
        <section className="section" aria-label="Datos">
          <DataSection selection={selection} version={version} timeZone={timeZone} />
        </section>
      );
  }
}
