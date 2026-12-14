// Las consultas que hacen calcular al motor: mientras alguna se pide, «Recalcular» gira (#231). Las lecturas
// (el perfil, el estado de los datos) no cuentan: se refrescan solas y harían parpadear el botón.
import type { QueryKey } from '@tanstack/react-query';

const CALCULATIONS: ReadonlySet<unknown> = new Set(['estimate', 'service', 'comparison']);

/** Si la consulta es un cálculo del motor: ['building', id, 'estimate' | 'service' | 'comparison', …]. */
export function isEngineCalculation(key: QueryKey): boolean {
  return key[0] === 'building' && CALCULATIONS.has(key[2]);
}
