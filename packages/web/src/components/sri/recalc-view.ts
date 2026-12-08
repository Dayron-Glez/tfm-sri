// Cuándo «Recalcular» es la acción principal de la vista (D-105). Puro, con tests.
//
// En oscuro el botón default es el único lima de la vista: si la sección ya
// enseña su propia acción principal («Probar ahora», «Reintentar», «Calcular
// de nuevo»…), Recalcular baja a secondary para que no haya dos.
import type { ApiDatabase } from '@sri/shared/api';
import type { SectionId } from '../../routing/hash-route.ts';

/** Lo que enseña un estado de la sección con su propio botón principal. */
export type SectionSituation =
  /** La API del motor no responde: «Probar ahora». */
  | 'api-down'
  /** La sección no se pudo cargar o pintar: «Reintentar». */
  | 'error'
  /** Se dejó de esperar un cálculo largo: «Calcular de nuevo». */
  | 'cancelled'
  /** La campaña de la vivienda aún no ha empezado: no hay semanas que comparar. */
  | 'campaign-pending'
  /** El periodo no tiene mediciones: la acción es cambiar de periodo. */
  | 'no-measurements';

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
      return true;
    case 'cancelled':
      return section === 'escenarios';
    case 'campaign-pending':
      return section === 'escenarios' && database === 'sri_real';
    case 'no-measurements':
      return section === 'resumen';
  }
}

/** default (la acción principal) salvo que la sección enseñe la suya. */
export function recalcVariant({ section, database, apiDown, situations }: RecalcContext): RecalcVariant {
  if (apiDown) return 'secondary';
  return situations.some((situation) => ownsPrimaryAction(situation, section, database)) ? 'secondary' : 'default';
}
