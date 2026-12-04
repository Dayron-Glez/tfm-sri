// El estado de una serie de un vistazo. Puro, con tests.
import type { DataStatusResponse } from '@sri/shared/api';

export type SeriesHealth = 'ok' | 'gaps' | 'external' | 'empty';

/**
 * - `empty`: ningún dato en la ventana ni huecos ajenos que lo expliquen.
 * - `gaps`: huecos inesperados.
 * - `external`: solo huecos por cortes de red, de los que se recuperó a tiempo (D-70).
 */
export function seriesHealth(series: DataStatusResponse['series'][number]): SeriesHealth {
  if (series.samples === 0 && series.externalGaps === 0) return 'empty';
  if (series.gaps > 0) return 'gaps';
  if (series.externalGaps > 0) return 'external';
  return 'ok';
}
