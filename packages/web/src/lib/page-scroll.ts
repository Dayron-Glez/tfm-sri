// El contenido de la página se desplaza en un ScrollArea y no en el documento
// (D-120). Con el foco en el body (al cargar, o tras un clic en la cabecera) el
// navegador no tiene a quién mandar AvPág, las flechas ni Espacio: esta es la
// cuenta que haría él con el documento.

/** Una tecla pulsada; un KeyboardEvent cumple esta forma. */
export interface ScrollKeyPress {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}

/** Lo que se desplaza; un elemento del DOM cumple esta forma. */
export interface ScrollBox {
  readonly scrollTop: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
}

// Los pasos de Chrome: 40 px por flecha y, por página, el 87,5 % de lo visible, para que algo de la
// pantalla anterior siga a la vista.
const LINE_STEP_PX = 40;
const PAGE_FRACTION = 0.875;

/**
 * La posición a la que llevaría la tecla el scroll, o `undefined` si la tecla
 * no desplaza (otra tecla, con Ctrl, Alt o Meta, o si no hay nada que desplazar).
 */
export function scrollTopForKey(press: ScrollKeyPress, box: ScrollBox): number | undefined {
  const bottom = box.scrollHeight - box.clientHeight;
  if (press.altKey || press.ctrlKey || press.metaKey || bottom <= 0) return undefined;
  const page = box.clientHeight * PAGE_FRACTION;
  const target = targetFor(press, box.scrollTop, page, bottom);
  return target === undefined ? undefined : Math.min(Math.max(target, 0), bottom);
}

function targetFor(press: ScrollKeyPress, scrollTop: number, page: number, bottom: number): number | undefined {
  switch (press.key) {
    case 'ArrowDown':
      return scrollTop + LINE_STEP_PX;
    case 'ArrowUp':
      return scrollTop - LINE_STEP_PX;
    case 'PageDown':
      return scrollTop + page;
    case 'PageUp':
      return scrollTop - page;
    case ' ':
      return press.shiftKey ? scrollTop - page : scrollTop + page;
    case 'Home':
      return 0;
    case 'End':
      return bottom;
    default:
      return undefined;
  }
}
