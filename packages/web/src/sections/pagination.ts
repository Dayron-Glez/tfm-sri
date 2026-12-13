// Paginación de una lista ya filtrada y ordenada: cuántas páginas hay, qué filas
// tocan y qué botones se pintan. Las páginas se cuentan desde 1.

/** Cuántas páginas hacen falta; una lista vacía tiene una, vacía. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/** La página pedida, dentro de las que hay: al filtrar o cambiar de ventana pueden quedar menos. */
export function clampPage(page: number, pages: number): number {
  return Math.min(Math.max(1, page), pages);
}

/** Las filas de una página. */
export function pageSlice<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

/** Un botón de página o un hueco («…») entre dos tramos. */
export type PageItem = number | 'gap';

/** Hasta este número de páginas se pintan todas; con más, la primera, la última y las de alrededor. */
const ALL_PAGES_UP_TO = 7;

/**
 * Los botones de la paginación: la primera y la última página siempre, la actual con
 * una a cada lado, y un hueco donde falte un tramo. Con 7 páginas o menos, todas.
 */
export function pageItems(page: number, pages: number): PageItem[] {
  if (pages <= ALL_PAGES_UP_TO) return Array.from({ length: pages }, (_, index) => index + 1);
  const first = Math.max(2, page - 1);
  const last = Math.min(pages - 1, page + 1);
  const items: PageItem[] = [1];
  // Un hueco de una sola página se pinta como esa página: «…» ocuparía lo mismo y diría menos.
  if (first === 3) items.push(2);
  else if (first > 3) items.push('gap');
  for (let current = first; current <= last; current++) items.push(current);
  if (last === pages - 2) items.push(pages - 1);
  else if (last < pages - 2) items.push('gap');
  items.push(pages);
  return items;
}
