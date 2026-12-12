// Cuándo «Recalcular» es la acción principal de la vista (D-105), cuándo no se
// puede pulsar, cómo acabó y cuándo la cabecera no enseña el alcance de la
// sección. Puro, con tests.
//
// En oscuro el botón default es el único lima de la vista: si la sección ya
// enseña su propia acción principal («Probar ahora», «Reintentar», «Calcular
// de nuevo»…), Recalcular baja a secondary para que no haya dos.
import type { ApiDatabase } from '@sri/shared/api';
import type { SectionId } from '../../routing/hash-route.ts';

/** Lo que enseña un estado de la sección y cambia la cabecera; casi todos traen su propio botón principal. */
export type SectionSituation =
  /** La API del motor no responde: «Probar ahora». */
  | 'api-down'
  /** La sección no se pudo cargar o pintar: «Reintentar». */
  | 'error'
  /** Se dejó de esperar un cálculo largo: «Calcular de nuevo». */
  | 'cancelled'
  /** Un cálculo largo en marcha, con su «Cancelar». */
  | 'long-task'
  /** La campaña de la vivienda sigue en marcha: la acción es ver la simulada («Ver la campaña simulada»). */
  | 'campaign-pending'
  /** El periodo no tiene mediciones: la acción es cambiar de periodo. */
  | 'no-measurements'
  /** El edificio no tiene diario: no hay campaña que poner en la cabecera. */
  | 'no-diary';

export interface RecalcContext {
  section: SectionId;
  database: ApiDatabase;
  /** Alguna consulta reintenta porque la API no responde. */
  apiDown: boolean;
  /** Las situaciones que enseñan ahora los estados de la sección. */
  situations: readonly SectionSituation[];
}

export type RecalcVariant = 'default' | 'secondary';

/** Si la situación trae la acción principal de la vista en esa sección y base. */
function ownsPrimaryAction(situation: SectionSituation, section: SectionId, database: ApiDatabase): boolean {
  switch (situation) {
    case 'api-down':
    case 'error':
    case 'cancelled':
    case 'long-task':
      return true;
    case 'campaign-pending':
      return section === 'escenarios' && database === 'sri_real';
    case 'no-measurements':
      return section === 'resumen';
    case 'no-diary':
      return false;
  }
}

/** default (la acción principal) salvo que la sección enseñe la suya. */
export function recalcVariant({ section, database, apiDown, situations }: RecalcContext): RecalcVariant {
  if (apiDown) return 'secondary';
  return situations.some((situation) => ownsPrimaryAction(situation, section, database)) ? 'secondary' : 'default';
}

/**
 * Durante un cálculo largo, «Recalcular» no se puede pulsar: vaciaría la caché
 * del motor y lanzaría otro cálculo, y «Cancelar» dejaría de ser solo dejar de esperar.
 */
export function recalcDisabled(situations: readonly SectionSituation[]): boolean {
  return situations.includes('long-task');
}

/** Si hay un edificio que recalcular: aún no (la lista se está pidiendo), ninguno o el que se ve. */
export type RecalcBuilding = 'loading' | 'none' | 'shown';

/**
 * Por qué no se puede pulsar «Recalcular», para decirlo en el propio botón; o
 * undefined si se puede. Sin la API no llega la lista de edificios.
 */
export function recalcBlockedReason(
  building: RecalcBuilding,
  apiDown: boolean,
  situations: readonly SectionSituation[],
): string | undefined {
  if (building !== 'shown') {
    if (apiDown) return 'Sin conexión con el motor: no hay nada que recalcular';
    return building === 'loading' ? 'Cargando los edificios…' : 'No hay ningún edificio que recalcular';
  }
  if (recalcDisabled(situations)) return 'Hay un cálculo largo en marcha: espera a que acabe o cancélalo';
  return undefined;
}

/** El chip del alcance («Toda la campaña») sobra si el edificio no tiene diario: no hay campaña. */
export function showsScope(situations: readonly SectionSituation[]): boolean {
  return !situations.includes('no-diary');
}

/** Cómo acabó un «Recalcular»: todo calculado de nuevo, se dejó de esperar algo o algo falló. */
export type RecalcOutcome = 'done' | 'cancelled' | 'failed';

/**
 * Por el estado de las consultas activas del edificio al terminar: la que sigue
 * invalidada no se ha calculado de nuevo. Si falló, tiene error; si se canceló,
 * vuelve a su resultado anterior sin error, y no se puede decir «recalculada».
 */
export function recalcOutcome(
  queries: readonly { isInvalidated: boolean; status: 'pending' | 'success' | 'error' }[],
): RecalcOutcome {
  const unfinished = queries.filter((query) => query.isInvalidated);
  if (unfinished.some((query) => query.status === 'error')) return 'failed';
  return unfinished.length > 0 ? 'cancelled' : 'done';
}
