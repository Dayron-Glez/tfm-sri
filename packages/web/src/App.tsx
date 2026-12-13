// Web de resultados (PLAN §11, D-103): barra lateral con las cinco secciones y
// una sección por página. La ruta (sección, servicio, edificio, base y
// ventana) vive en el hash, así que cada vista se puede compartir con un
// enlace. Los edificios salen de la API: ninguno está fijado en el código. Del
// resumen se llega a la evidencia de cada servicio (criterio de la fase 5).
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { cn } from 'cn';
import { Building2Icon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Selection } from './api/client.ts';
import { buildingsQuery, useApiDown, useRecalculate } from './api/queries.ts';
import { dependsOnWindow } from './api/window-queries.ts';
import { AppSidebar } from './components/sri/app-sidebar.tsx';
import { PeriodCalculationContext, type PeriodCalculation } from './components/sri/period-calculation.tsx';
import {
  buildingToday,
  periodForDatabase,
  periodToRange,
  rangeSummary,
  type Period,
} from './components/sri/period-presets.ts';
import type { EngineState } from './components/sri/engine-status.tsx';
import { useAnnounce } from './components/sri/live-region.tsx';
import { QueryView } from './components/sri/query-view.tsx';
import { recalcBlockedReason, recalcVariant, showsScope } from './components/sri/recalc-view.ts';
import { SectionBoundary } from './components/sri/section-boundary.tsx';
import { SectionSituationContext, useSectionSituations } from './components/sri/section-situation.tsx';
import { sectionInfo } from './components/sri/sections.ts';
import { SimulationBanner } from './components/sri/simulation-banner.tsx';
import { SiteHeader } from './components/sri/site-header.tsx';
import { StateView } from './components/sri/state-view.tsx';
import { ScrollArea } from './components/ui/scroll-area.tsx';
import { SidebarInset, SidebarProvider } from './components/ui/sidebar.tsx';
import { pageTitle } from './format.ts';
import { FOCUS_TARGET, scrollBehavior } from './lib/focus.ts';
import { scrollTopForKey } from './lib/page-scroll.ts';
import { formatHash, useHashRoute, type HashRoute } from './routing/hash-route.ts';
import { BuildingSection } from './sections/BuildingSection.tsx';
import { DataSection } from './sections/DataSection.tsx';
import { ScenariosSection } from './sections/ScenariosSection.tsx';
import { ServiceSection } from './sections/ServiceSection.tsx';
import { SummarySection } from './sections/SummarySection.tsx';

const MAIN_HEADING_ID = 'main-heading';

export function App() {
  const [route, navigateTo] = useHashRoute();
  const buildings = useQuery(buildingsQuery());
  const list = buildings.data?.buildings;
  // Un enlace con un edificio que ya no existe muestra el primero.
  const current = list?.find((building) => building.id === route.building) ?? list?.[0];
  const recalculate = useRecalculate(current);
  // Al cambiar de base, una ventana que la nueva no acepta (días futuros de la simulada en la real) vuelve
  // a la de por defecto: la sección enseñaría el error de la API (D-122).
  const navigate = (next: HashRoute) =>
    navigateTo(
      next.database === route.database
        ? next
        : {
            ...next,
            ...periodForDatabase(next, next.database, buildingToday(new Date(), current?.timezone)),
          },
    );
  const apiDown = useApiDown();
  const fetching = useIsFetching() > 0;
  // Una consulta que depende de la ventana se está calculando: el botón del periodo lo dice (D-126).
  const calculatingWindow = useIsFetching({ predicate: (query) => dependsOnWindow(query.queryKey) }) > 0;
  const periodCalculation = usePeriodCalculation(route, current?.timezone, navigateTo);
  const engine: EngineState = apiDown ? 'down' : fetching || recalculate.isPending ? 'busy' : 'connected';
  useAnnounceEngine(engine);
  const section = sectionInfo(route.section);
  // Lo que enseñan los estados de la sección decide si «Recalcular» es la acción principal.
  const [situations, reportSituation] = useSectionSituations();

  // Cada sección es una página: su contenido empieza arriba, no donde se quedó la
  // anterior, y el foco va a su título. Si el enlace pulsado estaba en el
  // contenido, se ha desmontado y el foco caería en el body. Al cargar la página
  // no se mueve.
  const heading = useRef<HTMLHeadingElement>(null);
  const pageScroller = useRef<HTMLDivElement>(null);
  const shownSection = useRef(route.section);
  useEffect(() => {
    if (shownSection.current === route.section) return;
    shownSection.current = route.section;
    pageScroller.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [route.section]);

  // El documento ya no tiene scroll: con el foco en el body (al cargar, o tras un clic en la cabecera),
  // AvPág, las flechas y Espacio no moverían nada. La primera de esas teclas desplaza el contenido y le
  // pasa el foco, y las siguientes ya las atiende el navegador (D-120). Al cargar el foco no se mueve.
  useEffect(() => {
    function scrollContentFromBody(event: KeyboardEvent) {
      const viewport = pageScroller.current;
      if (viewport === null || event.defaultPrevented || event.target !== document.body) return;
      const top = scrollTopForKey(event, viewport);
      if (top === undefined) return;
      event.preventDefault();
      viewport.focus({ preventScroll: true });
      viewport.scrollTo({ top, behavior: scrollBehavior() });
    }
    document.addEventListener('keydown', scrollContentFromBody);
    return () => document.removeEventListener('keydown', scrollContentFromBody);
  }, []);

  useEffect(() => {
    document.title = pageTitle(section.title, current?.name);
  }, [section.title, current?.name]);

  return (
    <SectionSituationContext value={reportSituation}>
      {/* La primera parada del teclado: sin ella, la barra y la cabecera son unas diez antes del contenido. */}
      <a
        href={`#${MAIN_HEADING_ID}`}
        onClick={(event) => {
          // La ruta va en el hash: el enlace no navega, solo lleva el foco.
          event.preventDefault();
          heading.current?.focus();
        }}
        className="sr-only rounded-md bg-background px-3 py-2 text-sm font-medium shadow-md ring-2 ring-ring focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus-visible:outline-hidden"
      >
        Saltar al contenido
      </a>
      {/* El documento no se desplaza: la cabecera queda fija y lo que se desplaza es el contenido de debajo
          (D-120). Al imprimir se suelta todo, para que salga la página entera y no solo lo que se ve. */}
      <SidebarProvider className="h-dvh overflow-hidden print:h-auto print:overflow-visible">
        <AppSidebar route={route} buildings={list} current={current} engine={engine} onNavigate={navigate} />
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-canvas print:overflow-visible">
          <SiteHeader
            route={route}
            buildingId={current?.id}
            buildingName={current?.name}
            timeZone={current?.timezone}
            refreshing={recalculate.isPending}
            calculating={calculatingWindow}
            recalcVariant={recalcVariant({ section: route.section, database: route.database, apiDown, situations })}
            recalcBlocked={recalcBlockedReason(
              current !== undefined ? 'shown' : buildings.isPending ? 'loading' : 'none',
              apiDown,
              situations,
            )}
            showScope={showsScope(situations)}
            onNavigate={navigate}
            onRecalculate={() => recalculate.mutate()}
          />
          <ScrollArea
            viewportRef={pageScroller}
            className="min-h-0 flex-1"
            // Base UI pone overflow: scroll en línea en el viewport: solo lo vence un !important.
            viewportClassName="print:overflow-visible!"
            // Del alto del viewport hacia abajo todo es flex-1: un estado sin resultado ocupa el hueco bajo el
            // título y centra su contenido, sin alturas en vh.
            contentClassName="flex min-h-full flex-col"
          >
            {route.database === 'sri_sim' && (
              <SimulationBanner onLeave={() => navigate({ ...route, database: 'sri_real' })} />
            )}
            <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 p-4 md:p-6">
              <div className="flex items-center gap-3">
                <span className="hidden size-10 shrink-0 items-center justify-center rounded-lg border bg-background text-brand sm:flex">
                  <section.icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h1
                    id={MAIN_HEADING_ID}
                    ref={heading}
                    tabIndex={-1}
                    className={cn('text-2xl font-semibold tracking-tight', FOCUS_TARGET)}
                  >
                    {section.title}
                  </h1>
                  <p className="text-sm text-muted-foreground">{section.description}</p>
                </div>
              </div>
              <div
                key={route.section}
                className="flex flex-1 flex-col motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
              >
                <QueryView query={buildings} what="la lista de edificios">
                  {() =>
                    current === undefined ? (
                      <StateView
                        illustration={<Building2Icon className="size-16 text-muted-foreground" aria-hidden="true" />}
                        title="No hay ningún edificio"
                        description="La web enseña los edificios de config/edificios, y ahora no hay ninguno."
                      />
                    ) : (
                      // Un fallo al pintar una sección no se lleva por delante la barra ni la cabecera.
                      <SectionBoundary resetKey={`${route.section}|${current.id}|${route.database}`}>
                        <PeriodCalculationContext value={periodCalculation}>
                          <SectionContent
                            route={route}
                            selection={{
                              building: current.id,
                              database: route.database,
                              from: route.from,
                              to: route.to,
                            }}
                            timeZone={current.timezone}
                            // El edificio por defecto es el primero de la lista: ninguno está fijado en el código.
                            onShowDefaultBuilding={
                              list?.[0] === undefined || list[0].id === current.id
                                ? undefined
                                : () =>
                                    navigate({ ...route, building: undefined, serviceId: undefined, unitId: undefined })
                            }
                            onNavigate={navigate}
                          />
                        </PeriodCalculationContext>
                      </SectionBoundary>
                    )
                  }
                </QueryView>
              </div>
            </main>
          </ScrollArea>
        </SidebarInset>
      </SidebarProvider>
    </SectionSituationContext>
  );
}

/**
 * Anuncia que el motor deja de responder y que vuelve, una vez para toda la
 * web. «Calculando…» no se anuncia: cambia en cada consulta. Mientras se
 * vuelve a probar, el motor pasa por «busy» sin haber vuelto.
 */
function useAnnounceEngine(engine: EngineState) {
  const announce = useAnnounce();
  const down = useRef(false);
  useEffect(() => {
    if (engine === 'down' && !down.current) {
      down.current = true;
      announce('El motor no responde');
    } else if (engine === 'connected' && down.current) {
      down.current = false;
      announce('El motor vuelve a responder');
    }
  }, [engine, announce]);
}

interface SectionContentProps {
  route: HashRoute;
  selection: Selection;
  timeZone: string;
  /** Ir al primer edificio de la lista; undefined si ya se está en él. */
  onShowDefaultBuilding: (() => void) | undefined;
  onNavigate: (route: HashRoute) => void;
}

function SectionContent({ route, selection, timeZone, onShowDefaultBuilding, onNavigate }: SectionContentProps) {
  const serviceRoute = (serviceId: string): HashRoute => ({
    ...route,
    section: 'servicios',
    serviceId,
    unitId: undefined,
  });
  switch (route.section) {
    case 'resumen':
      return (
        <SummarySection
          selection={selection}
          serviceHref={(serviceId, unitId) => formatHash({ ...serviceRoute(serviceId), unitId })}
          onResetPeriod={() => onNavigate({ ...route, from: undefined, to: undefined })}
          onWiden={(row, period) => onNavigate({ ...serviceRoute(row.serviceId), unitId: row.unitId, ...period })}
        />
      );
    case 'edificio':
      return <BuildingSection selection={selection} serviceHref={(serviceId) => formatHash(serviceRoute(serviceId))} />;
    case 'servicios':
      return (
        <ServiceSection
          selection={selection}
          serviceId={route.serviceId}
          unitId={route.unitId}
          unitHref={(serviceId, unitId) => formatHash({ ...serviceRoute(serviceId), unitId })}
          onSelectPeriod={(period) => onNavigate({ ...route, from: period.from, to: period.to })}
        />
      );
    case 'escenarios':
      return (
        <ScenariosSection
          selection={selection}
          timeZone={timeZone}
          serviceId={route.serviceId}
          unitId={route.unitId}
          onSelectService={(serviceId, unitId) => onNavigate({ ...route, serviceId, unitId })}
          onShowSimulation={() => onNavigate({ ...route, database: 'sri_sim' })}
          onShowHouse={onShowDefaultBuilding}
        />
      );
    case 'datos':
      return (
        <DataSection
          selection={selection}
          timeZone={timeZone}
          onShowSimulation={() => onNavigate({ ...route, database: 'sri_sim' })}
          onShowServices={() => onNavigate({ ...serviceRoute(''), serviceId: undefined })}
        />
      );
  }
}

const samePeriod = (first: Period, second: Period) => first.from === second.from && first.to === second.to;

/**
 * La ventana que se calcula, para la franja de aviso, y la vuelta a la anterior que hace «Cancelar» (D-126).
 * El periodo anterior se recuerda al cambiar la ruta, venga el cambio del selector, de un enlace de la propia
 * web o de Atrás del navegador.
 */
function usePeriodCalculation(
  route: HashRoute,
  timeZone: string | undefined,
  navigateTo: (route: HashRoute) => void,
): PeriodCalculation {
  const shown: Period = { from: route.from, to: route.to };
  const [periods, setPeriods] = useState<{ current: Period; previous: Period | undefined }>({
    current: shown,
    previous: undefined,
  });
  // Se ajusta al pintar, no en un efecto: «Cancelar» tiene que saber ya a qué ventana volver.
  if (!samePeriod(periods.current, shown)) setPeriods({ current: shown, previous: periods.current });
  const range = periodToRange(shown, buildingToday(new Date(), timeZone));
  const previous = periods.previous;
  return {
    windowLabel: rangeSummary({ from: range.from, to: range.to ?? range.from }),
    backToPrevious:
      previous === undefined ? undefined : () => navigateTo({ ...route, from: previous.from, to: previous.to }),
  };
}
