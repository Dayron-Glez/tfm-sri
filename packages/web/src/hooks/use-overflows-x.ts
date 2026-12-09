import * as React from 'react';

/** Si el contenido es más ancho que el contenedor, y vuelve a mirarlo cada vez que cambia el tamaño de uno u otro. */
export function useOverflowsX(container: React.RefObject<HTMLElement | null>): boolean {
  const [overflows, setOverflows] = React.useState(false);
  React.useEffect(() => {
    const element = container.current;
    if (!element) return;
    const check = () => setOverflows(element.scrollWidth > element.clientWidth);
    // Al montar ya se sabe: el observador avisa en el siguiente fotograma, y una pestaña oculta no los pinta.
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, [container]);
  return overflows;
}
