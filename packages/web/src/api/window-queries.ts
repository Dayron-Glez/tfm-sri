// Las consultas que dependen de la ventana de cálculo (la estimación y la evidencia de un servicio) y el
// resultado que se sigue viendo mientras se calcula otra ventana (D-126). Sus claves acaban en la ventana:
// [..., from, to].
import type { QueryKey } from '@tanstack/react-query';

const WINDOW_KINDS: ReadonlySet<unknown> = new Set(['estimate', 'service']);

/** Si la consulta depende de la ventana: ['building', id, 'estimate' | 'service', …]. */
export function dependsOnWindow(key: QueryKey): boolean {
  return WINDOW_KINDS.has(key[2]);
}

/**
 * Si dos claves son la misma consulta salvo la ventana: mismo edificio, misma base y, en la evidencia, el
 * mismo servicio. Con otro edificio o con otra base, el resultado anterior sería de otra cosa.
 */
export function sameButWindow(previous: QueryKey, next: QueryKey): boolean {
  if (previous.length !== next.length || !dependsOnWindow(next)) return false;
  return previous.slice(0, -2).every((part, index) => part === next[index]);
}
