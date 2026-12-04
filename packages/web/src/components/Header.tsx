// Cabecera: el edificio, la base y la ventana que se ven, la navegación por
// secciones y «Recalcular», que vacía lo que la API tiene calculado (D-96).
import { API_DATABASES, type ApiDatabase, type BuildingList } from '@sri/shared/api';
import type { Selection } from '../api/client.ts';
import { DATABASE_LABELS } from '../format.ts';

export const SECTIONS = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'edificio', label: 'Edificio' },
  { id: 'servicio', label: 'Servicio' },
  { id: 'escenarios', label: 'Escenarios' },
  { id: 'datos', label: 'Datos' },
] as const;
export type SectionId = (typeof SECTIONS)[number]['id'];

/** Un campo de fecha vacío quita ese extremo de la ventana: la API pone el suyo por defecto. */
function withDate(selection: Selection, field: 'from' | 'to', value: string): Selection {
  const { [field]: _removed, ...rest } = selection;
  return value === '' ? rest : { ...rest, [field]: value };
}

interface HeaderProps {
  buildings: BuildingList['buildings'];
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onRefresh: () => void;
  refreshing: boolean;
  /** El error del último «Recalcular», si falló. */
  refreshError: string | null;
}

export function Header({ buildings, selection, onSelect, onRefresh, refreshing, refreshError }: HeaderProps) {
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
            onChange={(event) => onSelect({ building: event.target.value, database: selection.database })}
          >
            {buildings.map((building) => (
              <option key={building.id} value={building.id}>
                {building.id}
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
      {refreshError && (
        <p className="status-error" role="alert">
          No se ha podido recalcular: {refreshError}
        </p>
      )}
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
