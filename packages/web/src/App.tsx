// Web de resultados (PLAN §11): una sola página con cinco secciones. El
// edificio y la base se eligen en la cabecera; cambiar de base vuelve a pedir
// todo. Las secciones llegan en las issues #109 a #111.
import { useState } from 'react';
import { apiPost, type Selection } from './api/client.ts';
import { Header, SECTIONS } from './components/Header.tsx';

const INITIAL_SELECTION: Selection = { building: 'seville-house', database: 'sri_real' };

export function App() {
  const [selection, setSelection] = useState<Selection>(INITIAL_SELECTION);
  /** Cambia al recalcular, para que las secciones vuelvan a pedir sus datos. */
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await apiPost(`/buildings/${selection.building}/refresh`);
    } finally {
      setRefreshing(false);
      setVersion((value) => value + 1);
    }
  };

  return (
    <>
      <Header selection={selection} onSelect={setSelection} onRefresh={refresh} refreshing={refreshing} />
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
