// El foco que se mueve desde el código: al cambiar de sección o de estado, o
// tras mostrar algo que queda fuera de la vista. El destino es un título con
// tabIndex={-1}; con el teclado se ve el contorno del navegador (en color ring),
// con el ratón no.

/** Las clases de un título que recibe el foco desde el código. */
export const FOCUS_TARGET = 'rounded-sm outline-offset-4';

/**
 * El elemento con el foco ya no está en la página (se desmontó) y el navegador
 * lo ha dejado en el body: el siguiente Tab empezaría desde arriba.
 */
export function focusIsLost(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/** Suave, salvo con prefers-reduced-motion. */
export function scrollBehavior(): ScrollBehavior {
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

/** Desplaza hasta lo que se acaba de mostrar y lleva allí el foco, para que el siguiente Tab siga desde ahí. */
export function revealAndFocus(scrollTarget: Element, focusTarget: HTMLElement | null): void {
  focusTarget?.focus({ preventScroll: true });
  scrollTarget.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
}
