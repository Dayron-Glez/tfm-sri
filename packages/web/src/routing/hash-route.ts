// Navegación por hash, sin router (D-103): la sección y el servicio van en la
// ruta y el edificio, la base y la ventana en la consulta, para que cada vista
// se pueda compartir con un enlace.
//
//   #resumen?edificio=seville-house&base=sri_sim&desde=2026-11-29&hasta=2026-12-06
//   #servicios/L-2/living_room      (servicio y unidad; `*` es el edificio entero)
//   #escenarios/L-1a/bedroom_f3    (en escenarios, la unidad que se ve en la lista)
//
// El hash es un dato externo (se puede escribir a mano): lo que no se entiende
// se descarta y queda el valor por defecto.
import { DatabaseSchema, type ApiDatabase } from '@sri/shared/api';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { z } from 'zod';

export const SECTION_IDS = ['resumen', 'edificio', 'servicios', 'escenarios', 'datos'] as const;
export type SectionId = (typeof SECTION_IDS)[number];
const SectionSchema = z.enum(SECTION_IDS);

const DEFAULT_SECTION: SectionId = 'resumen';
const DEFAULT_DATABASE: ApiDatabase = 'sri_real';

export interface HashRoute {
  section: SectionId;
  /** En `servicios` y `escenarios`: el servicio abierto. */
  serviceId?: string;
  /** En `servicios` y `escenarios`: la unidad del servicio (zona, instalación o `*`). */
  unitId?: string;
  /** Sin edificio, la web muestra el primero de la API. */
  building?: string;
  database: ApiDatabase;
  /** Primer día de la ventana, «AAAA-MM-DD». */
  from?: string;
  /** Día siguiente al último, «AAAA-MM-DD». */
  to?: string;
}

const QUERY_KEYS = { building: 'edificio', database: 'base', from: 'desde', to: 'hasta' } as const;

const DateSchema = z.iso.date();
const validDate = (value: string | null) => (DateSchema.safeParse(value).success ? (value as string) : undefined);

/** Un segmento de la ruta, o undefined si falta o no se puede decodificar. */
function segment(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

export function parseHash(hash: string): HashRoute {
  const withoutMark = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryStart = withoutMark.indexOf('?');
  const path = queryStart === -1 ? withoutMark : withoutMark.slice(0, queryStart);
  const query = new URLSearchParams(queryStart === -1 ? '' : withoutMark.slice(queryStart + 1));

  const [sectionPart, servicePart, unitPart] = path.split('/');
  const parsedSection = SectionSchema.safeParse(sectionPart);
  const section = parsedSection.success ? parsedSection.data : DEFAULT_SECTION;
  const parsedDatabase = DatabaseSchema.safeParse(query.get(QUERY_KEYS.database));

  const route: HashRoute = {
    section,
    database: parsedDatabase.success ? parsedDatabase.data : DEFAULT_DATABASE,
  };
  const serviceId = section === 'servicios' || section === 'escenarios' ? segment(servicePart) : undefined;
  if (serviceId !== undefined) route.serviceId = serviceId;
  const unitId = serviceId !== undefined ? segment(unitPart) : undefined;
  if (unitId !== undefined) route.unitId = unitId;
  const building = query.get(QUERY_KEYS.building);
  if (building) route.building = building;
  const from = validDate(query.get(QUERY_KEYS.from));
  if (from) route.from = from;
  const to = validDate(query.get(QUERY_KEYS.to));
  if (to) route.to = to;
  return route;
}

/** El hash de una ruta, sin los valores por defecto: `parseHash(formatHash(r))` vuelve a dar `r`. */
export function formatHash(route: HashRoute): string {
  const path: string[] = [route.section];
  if ((route.section === 'servicios' || route.section === 'escenarios') && route.serviceId) {
    path.push(encodeURIComponent(route.serviceId));
    if (route.unitId) path.push(encodeURIComponent(route.unitId));
  }
  const query = new URLSearchParams();
  if (route.building) query.set(QUERY_KEYS.building, route.building);
  if (route.database !== DEFAULT_DATABASE) query.set(QUERY_KEYS.database, route.database);
  if (route.from) query.set(QUERY_KEYS.from, route.from);
  if (route.to) query.set(QUERY_KEYS.to, route.to);
  const search = query.toString();
  return `#${path.join('/')}${search ? `?${search}` : ''}`;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

const currentHash = () => window.location.hash;

/**
 * La ruta actual y cómo ir a otra. Cada cambio deja una entrada en el
 * historial: «Atrás» vuelve a la vista anterior.
 */
export function useHashRoute(): [HashRoute, (next: HashRoute) => void] {
  const hash = useSyncExternalStore(subscribe, currentHash);
  const route = useMemo(() => parseHash(hash), [hash]);
  const navigate = useCallback((next: HashRoute) => {
    window.location.hash = formatHash(next);
  }, []);
  return [route, navigate];
}
