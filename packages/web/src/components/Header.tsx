// Cabecera: el edificio y la base que se ven, la navegación por secciones y
// «Recalcular», que vacía lo que la API tiene calculado (D-96).
import { API_DATABASES, BuildingListSchema, type ApiDatabase } from '@sri/shared/api';
import { apiGet, type Selection } from '../api/client.ts';
import { useResource } from '../api/use-resource.ts';
import { DATABASE_LABELS } from '../format.ts';

export const SECTIONS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'edificio', label: 'Edificio' },
  { id: 'servicio', label: 'Servicio' },
  { id: 'escenarios', label: 'Escenarios' },
  { id: 'datos', label: 'Datos' },
] as const;

/** Un campo de fecha vacío quita ese extremo de la ventana: la API pone el suyo por defecto. */
function withDate(selection: Selection, field: 'from' | 'to', value: string): Selection {
  const { [field]: _removed, ...rest } = selection;
  return value === '' ? rest : { ...rest, [field]: value };
}

interface HeaderProps {
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onRefresh: () => void;
  refreshing: boolean;
}

export function Header({ selection, onSelect, onRefresh, refreshing }: HeaderProps) {
  const [buildings] = useResource((signal) => apiGet('/buildings', {}, BuildingListSchema, signal), []);
  const buildingIds =
    buildings.status === 'ready' ? buildings.value.buildings.map((building) => building.id) : [selection.building];

  return (
    <header className="header">
      <div className="header-title">
        <h1>Smart Readiness Indicator</h1>
        <p className="subtitle">Estimación del SRI a partir de los datos del edificio. No es un certificado oficial.</p>
      </div>
      <div className="header-controls">
        <label>
          Edificio
          <select
            value={selection.building}
            onChange={(event) => onSelect({ ...selection, building: event.target.value })}
          >
            {buildingIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <label>
          Datos
          <select
            value={selection.database}
            onChange={(event) => onSelect({ ...selection, database: event.target.value as ApiDatabase })}
          >
            {API_DATABASES.map((database) => (
              <option key={database} value={database}>
                {DATABASE_LABELS[database]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Desde
          <input
            type="date"
            value={selection.from ?? ''}
            onChange={(event) => onSelect(withDate(selection, 'from', event.target.value))}
          />
        </label>
        <label>
          Hasta (sin incluir)
          <input
            type="date"
            value={selection.to ?? ''}
            onChange={(event) => onSelect(withDate(selection, 'to', event.target.value))}
          />
        </label>
        {(selection.from || selection.to) && (
          <button
            type="button"
            onClick={() => onSelect({ building: selection.building, database: selection.database })}
          >
            Últimos 7 días
          </button>
        )}
        <button type="button" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? 'Recalculando…' : 'Recalcular'}
        </button>
      </div>
      <nav className="nav" aria-label="Secciones">
        {SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`}>
            {section.label}
          </a>
        ))}
      </nav>
    </header>
  );
}
