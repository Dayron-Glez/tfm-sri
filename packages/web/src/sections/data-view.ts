// El estado de una serie de un vistazo. Puro, con tests.
import type { DataStatusResponse } from '@sri/shared/api';

export type SeriesHealth = 'down' | 'empty' | 'gaps' | 'external' | 'ok';

/**
 * - `down`: su fuente está caída ahora (sin red, sin respuesta o por causa
 *   desconocida). Manda sobre todo lo demás: con la red caída, los huecos por
 *   corte de red no son «huecos ajenos» de los que ya se recuperó (D-111).
 * - `empty`: ningún dato en la ventana ni huecos ajenos que lo expliquen.
 * - `gaps`: huecos inesperados.
 * - `external`: solo huecos por cortes de red, de los que se recuperó a tiempo (D-70).
 */
export function seriesHealth(
  series: Pick<DataStatusResponse['series'][number], 'sourceState' | 'samples' | 'gaps' | 'externalGaps'>,
): SeriesHealth {
  if (series.sourceState !== null && series.sourceState !== 'reading') return 'down';
  if (series.samples === 0 && series.externalGaps === 0) return 'empty';
  if (series.gaps > 0) return 'gaps';
  if (series.externalGaps > 0) return 'external';
  return 'ok';
}
