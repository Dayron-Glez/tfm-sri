// El foco que se mueve desde el código: al cambiar de sección o de estado, o
// tras mostrar algo que queda fuera de la vista. El destino es un título con
// tabIndex={-1}; con el teclado se ve el contorno del navegador (en color ring),
// con el ratón no.

/** Las clases de un título que recibe el foco desde el código. */
export const FOCUS_TARGET = 'rounded-sm outline-offset-4';

/** El último elemento que tuvo el foco, para saber si el body lo tiene porque aquel se desmontó. */
let lastFocused: Element | null = null;
document.addEventListener('focusin', (event) => {
  lastFocused = event.target instanceof Element ? event.target : null;
});

/**
 * El elemento con el foco se ha desmontado y el navegador lo ha dejado en el
 * body: el siguiente Tab empezaría desde arriba. Al cargar la página el body
 * también lo tiene, pero no se ha perdido nada.
 */
export function focusIsLost(): boolean {
  const onBody = document.activeElement === null || document.activeElement === document.body;
  return onBody && lastFocused !== null && !lastFocused.isConnected;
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
