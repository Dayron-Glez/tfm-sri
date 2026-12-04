// Web de resultados (PLAN §11): una sola página con cinco secciones. El
// edificio, la base y la ventana se eligen en la cabecera; cambiar algo vuelve
// a pedir lo que depende de ello. Los edificios salen de la API: ninguno está
// fijado en el código. Del resumen se llega a la evidencia de cada servicio
// (criterio de aceptación de la fase 5).
import { BuildingDetailSchema, BuildingListSchema, type BuildingList } from '@sri/shared/api';
import { useState, type ReactNode } from 'react';
import { apiGet, apiPost, type Selection } from './api/client.ts';
import { useResource } from './api/use-resource.ts';
import { Header, SECTIONS, type SectionId } from './components/Header.tsx';
import { ResourceView } from './components/ResourceView.tsx';
import { BuildingSection } from './sections/BuildingSection.tsx';
import { DataSection } from './sections/DataSection.tsx';
import { ScenariosSection } from './sections/ScenariosSection.tsx';
import { ServiceSection } from './sections/ServiceSection.tsx';
import { SummarySection } from './sections/SummarySection.tsx';

export function App() {
  const [buildings, reloadBuildings] = useResource(
    (signal) => apiGet('/buildings', {}, BuildingListSchema, signal),
    [],
  );
  return (
    <ResourceView resource={buildings} what="la lista de edificios" onRetry={reloadBuildings}>
      {(list) =>
        list.buildings.length === 0 ? (
          <p className="status">No hay ningún edificio en config/edificios.</p>
        ) : (
          <Results buildings={list.buildings} />
        )
      }
    </ResourceView>
  );
}

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const label = SECTIONS.find((section) => section.id === id)?.label ?? id;
  return (
    <section id={id} className="section">
      <h2>{label}</h2>
      {children}
    </section>
  );
}

function Results({ buildings }: { buildings: BuildingList['buildings'] }) {
  const [selection, setSelection] = useState<Selection>({ building: buildings[0]!.id, database: 'sri_real' });
  /** Cambia al recalcular, para que las secciones vuelvan a pedir sus datos. */
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | undefined>(undefined);

  // Se pide una vez: lo usan la sección del edificio y el selector de servicios.
  const [detail, reloadDetail] = useResource(
    (signal) => apiGet(`/buildings/${selection.building}`, {}, BuildingDetailSchema, signal),
    [selection.building, version],
  );
  const timeZone = buildings.find((building) => building.id === selection.building)?.timezone ?? 'UTC';
  const simulation = selection.database === 'sri_sim';

  const select = (next: Selection) => {
    if (next.building !== selection.building) setServiceId(undefined);
    setSelection(next);
  };

  const refresh = async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await apiPost(`/buildings/${selection.building}/refresh`);
      setVersion((value) => value + 1);
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : String(error));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <Header
        buildings={buildings}
        selection={selection}
        onSelect={select}
        onRefresh={() => void refresh()}
        refreshing={refreshing}
        refreshError={refreshError}
      />
      <main className="main">
        <Section id="resumen">
          <SummarySection selection={selection} version={version} onOpenService={setServiceId} />
        </Section>
        <Section id="edificio">
          <BuildingSection detail={detail} onRetry={reloadDetail} simulation={simulation} />
        </Section>
        <Section id="servicio">
          <ResourceView resource={detail} what="los servicios del edificio" onRetry={reloadDetail}>
            {(value) => {
              const ruleServiceIds = value.services
                .filter((service) => service.state === 'rule')
                .map((service) => service.serviceId);
              const selected =
                serviceId !== undefined && ruleServiceIds.includes(serviceId) ? serviceId : ruleServiceIds[0];
              return selected === undefined ? (
                <p className="muted">Este edificio no tiene servicios que se infieran con regla.</p>
              ) : (
                <ServiceSection
                  selection={selection}
                  version={version}
                  serviceIds={ruleServiceIds}
                  serviceId={selected}
                  onSelectService={setServiceId}
                />
              );
            }}
          </ResourceView>
        </Section>
        <Section id="escenarios">
          <ScenariosSection selection={selection} version={version} />
        </Section>
        <Section id="datos">
          <DataSection selection={selection} version={version} timeZone={timeZone} />
        </Section>
      </main>
    </>
  );
}
