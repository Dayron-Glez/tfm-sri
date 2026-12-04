// Web de resultados (PLAN §11): una sola página con cinco secciones. El
// edificio, la base y la ventana se eligen en la cabecera; cambiar algo vuelve
// a pedir lo que depende de ello. Los edificios salen de la API: ninguno está
// fijado en el código. Las secciones llegan en las issues #109 a #111.
import { BuildingListSchema } from '@sri/shared/api';
import { useState } from 'react';
import { apiGet, apiPost, type Selection } from './api/client.ts';
import { useResource } from './api/use-resource.ts';
import { Header, SECTIONS } from './components/Header.tsx';
import { ResourceView } from './components/ResourceView.tsx';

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

function Results({ buildings }: { buildings: Parameters<typeof Header>[0]['buildings'] }) {
  const [selection, setSelection] = useState<Selection>({ building: buildings[0]!.id, database: 'sri_real' });
  /** Cambia al recalcular, para que las secciones vuelvan a pedir sus datos. */
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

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
        onSelect={setSelection}
        onRefresh={() => void refresh()}
        refreshing={refreshing}
        refreshError={refreshError}
      />
      <main className="main" data-version={version}>
        {SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="section">
            <h2>{section.label}</h2>
          </section>
        ))}
      </main>
    </>
  );
}
