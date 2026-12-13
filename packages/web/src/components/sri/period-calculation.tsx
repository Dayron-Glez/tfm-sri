// El cálculo de una ventana nueva (D-126): qué ventana se calcula, para la franja de aviso, y cómo volver a
// la anterior al cancelar. Lo da App, que sabe la ruta; lo usan las secciones cuyas consultas dependen de
// la ventana (Resumen y Servicios).
import { useQueryClient, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { createContext, useContext } from 'react';

export interface PeriodCalculation {
  /** La ventana que se calcula: «13 nov – 12 dic · 30 días». */
  windowLabel: string;
  /** Vuelve al periodo de antes de cambiarlo; sin él (la primera ventana que se ve), undefined. */
  backToPrevious: (() => void) | undefined;
}

/** El texto del cálculo largo de una ventana sin resultado anterior que enseñar (la primera que se ve). */
export const LONG_WINDOW_DESCRIPTION =
  'El motor lee las mediciones de la ventana, calcula los KPI y aplica las reglas. Una ventana nueva puede tardar hasta un minuto la primera vez; después queda guardada.';

export const PeriodCalculationContext = createContext<PeriodCalculation | undefined>(undefined);

/**
 * Para el QueryView de una consulta que depende de la ventana: la ventana que se calcula y qué hace
 * «Cancelar». Con el resultado de otra ventana a la vista, cancelar es volver a ella; al recalcular la
 * misma, dejar de esperar y quedarse con el resultado de antes.
 */
export function useWindowCalculation(query: UseQueryResult<unknown>, queryKey: QueryKey) {
  const calculation = useContext(PeriodCalculationContext);
  const client = useQueryClient();
  const onCancel = () => {
    if (query.isPlaceholderData && calculation?.backToPrevious) calculation.backToPrevious();
    else void client.cancelQueries({ queryKey });
  };
  return { onCancel, windowLabel: calculation?.windowLabel };
}
