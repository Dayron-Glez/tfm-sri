// Contraste del tema (D-103, D-105): cada par de texto de styles.css pasa AA
// (4,5:1) y el foco y los estados llegan a 3:1, en claro y en oscuro. Lee los
// valores del propio fichero, así que un cambio de color que rompa un par no
// pasa la CI.
/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Vitest deja vacío lo que importa de un .css (incluso con ?raw): se lee del disco.
const styles = readFileSync(new URL('./styles.css', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

type Tokens = ReadonlyMap<string, string>;

type Theme = 'claro' | 'oscuro';

/** [color, fondo] y, si el par solo existe en un tema (lo pinta una clase `dark:` o la anula), cuál. */
type Pair = readonly [string, string, Theme?];

/** Los tokens con un color #rrggbb de un bloque (`:root` o `.dark`). */
function readTokens(selector: string): Tokens {
  const start = styles.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`styles.css no tiene el bloque ${selector}`);
  const block = styles.slice(start, styles.indexOf('\n}', start));
  return new Map([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1]!, match[2]!]));
}

function hexToChannels(hex: string): number[] {
  return [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255);
}

function channelsToHex(channels: readonly number[]): string {
  const bytes = channels.map((channel) =>
    Math.round(Math.min(1, Math.max(0, channel)) * 255)
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${bytes.join('')}`;
}

const toLinear = (channel: number) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
const toGamma = (channel: number) => (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055);

function relativeLuminance(hex: string): number {
  const [red, green, blue] = hexToChannels(hex).map(toLinear);
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

/** El color que se ve al pintar `foreground` con opacidad `alpha` sobre `background`. */
function mix(foreground: string, background: string, alpha: number): string {
  const top = hexToChannels(foreground);
  const bottom = hexToChannels(background);
  return channelsToHex(top.map((channel, index) => channel * alpha + bottom[index]! * (1 - alpha)));
}

/** [L, C, h] en OKLCH (h en radianes). */
function hexToOklch(hex: string): [number, number, number] {
  const [red, green, blue] = hexToChannels(hex).map(toLinear) as [number, number, number];
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short;
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return [lightness, Math.hypot(a, b), Math.atan2(b, a)];
}

function oklchToHex([lightness, chroma, hue]: readonly [number, number, number]): string {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return channelsToHex(
    [
      4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
      -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
      -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
    ].map(toGamma),
  );
}

/** `color-mix(in oklch, first, second weight)`: los hovers de los botones se mezclan así, no en sRGB. */
function mixInOklch(first: string, second: string, weight: number): string {
  const [firstLightness, firstChroma, firstHue] = hexToOklch(first);
  const [secondLightness, secondChroma, secondHue] = hexToOklch(second);
  // Por el arco corto, como CSS.
  let hueDelta = secondHue - firstHue;
  if (hueDelta > Math.PI) hueDelta -= 2 * Math.PI;
  if (hueDelta < -Math.PI) hueDelta += 2 * Math.PI;
  return oklchToHex([
    firstLightness + (secondLightness - firstLightness) * weight,
    firstChroma + (secondChroma - firstChroma) * weight,
    firstHue + hueDelta * weight,
  ]);
}

function contrastRatio(first: string, second: string): number {
  const [lighter, darker] = [relativeLuminance(first), relativeLuminance(second)].sort((a, b) => b - a);
  return (lighter! + 0.05) / (darker! + 0.05);
}

/** Superficies sobre las que va texto. */
const SURFACES = [
  'background',
  'card',
  'popover',
  'canvas',
  'muted',
  'secondary',
  'accent',
  'sidebar',
  'sidebar-accent',
];

/** [texto, fondo] de cada par que tiene que llegar a 4,5:1. */
const TEXT_PAIRS: readonly Pair[] = [
  ...SURFACES.map((surface) => ['foreground', surface] as const),
  ...SURFACES.map((surface) => ['muted-foreground', surface] as const),
  // El teal de la marca: lo seleccionado, los enlaces y los iconos (D-118).
  ...['background', 'card', 'popover', 'canvas', 'muted', 'sidebar'].map((surface) => ['brand', surface] as const),
  // También el recuento de un chip pulsado, una insignia bg-brand (#192).
  ['brand-foreground', 'brand'],
  // Los estados y lo simulado van como texto sobre las superficies de contenido.
  ...['destructive', 'success', 'warning', 'info', 'simulated'].flatMap((state) =>
    ['background', 'card', 'popover', 'canvas', 'muted'].map((surface) => [state, surface] as const),
  ),
  ['card-foreground', 'card'],
  ['popover-foreground', 'popover'],
  ['secondary-foreground', 'secondary'],
  ['accent-foreground', 'accent'],
  ['sidebar-foreground', 'sidebar'],
  ['sidebar-accent-foreground', 'sidebar-accent'],
  ['primary-foreground', 'primary'],
  ['sidebar-primary-foreground', 'sidebar-primary'],
  // Tooltip claro: bg-foreground text-background (en oscuro va en popover).
  ['background', 'foreground'],
  // Cifras sobre las partes de la cobertura y número del nivel inferido en la escalera.
  ...[1, 2, 3, 4].map((step) => [`ordinal-ink-${step}`, `ordinal-${step}`] as const),
  ['chart-2-ink', 'chart-2'],
  // La casilla «con regla» de la clasificación.
  ['cls-foreground', 'cls'],
];

/** [marca, fondo] de lo que no es texto pero tiene que verse (3:1). */
const FOCUS_PAIRS: readonly Pair[] = [
  ['ring', 'background'],
  ['ring', 'card'],
  ['ring', 'canvas'],
  // El ítem enfocado de un menú: en oscuro accent y popover son el mismo color, el anillo es lo que se ve.
  ['ring', 'popover'],
  ['ring', 'accent'],
  // El foco de un día del calendario dentro del tramo de un rango, que es una banda muted (#197). Sobre un
  // extremo, el contorno es brand-foreground sobre brand, que ya pasa como texto.
  ['ring', 'muted'],
  ['sidebar-ring', 'sidebar'],
  // Las series de las gráficas por días, sobre la card y el fondo de la página; y la marca del hueco.
  ...[1, 2, 3, 4, 5].flatMap((step) => ['card', 'background'].map((surface) => [`series-${step}`, surface] as const)),
  ['muted-foreground', 'muted'],
  // El borde de campos y toggles, que identifica el control. input sobre canvas es también el thumb de
  // la barra de scroll de la página (D-120).
  ...['background', 'card', 'popover', 'canvas', 'sidebar'].map((surface) => ['input', surface] as const),
  // El borde de lo seleccionado: los chips pulsados y la raya de la fila elegida (brand), la raya del
  // ítem activo de la barra lateral (brand) y el segmento «Simulación» pulsado (simulated).
  ['brand', 'background'],
  ['brand', 'card'],
  ['brand', 'sidebar'],
  ['simulated', 'sidebar'],
  // Los contornos de las casillas «inferible» y «sin datos» sobre la card.
  ['cls', 'card'],
  // El icono del estado del motor, que con la barra plegada va solo (su texto, en el tooltip).
  ...['success-mark', 'warning-mark', 'destructive-mark'].map((mark) => [mark, 'sidebar'] as const),
  // «Acierta» (sólido) y el contorno y las rayas de «falla» en el acierto por servicio, sobre la card y
  // la fila elegida.
  ['success', 'card'],
  ['success', 'muted'],
  ['destructive-mark', 'card'],
  ['destructive-mark', 'muted'],
  // Los puntos del nivel inferido en la gráfica de estabilidad, sobre la card y la franja de «desconocido».
  // En claro, chart-2 se queda en #f47230 (D-98) y no llega: llevan un contorno foreground, que ya pasa como texto.
  ['chart-2', 'card', 'oscuro'],
  ['chart-2', 'muted', 'oscuro'],
];

/** Una marca con opacidad: `mark`/`alpha` pintada sobre `over`, frente a `against`. */
interface StatePair {
  readonly name: string;
  readonly mark: string;
  readonly alpha: number;
  readonly over: string;
  readonly against: string;
  readonly theme?: Theme;
}

/**
 * Texto sobre una mezcla: `text` sobre `mark`/`alpha` pintada encima de `over`
 * (las casillas de la clasificación: el tinte del 55 % y las dos rayas del parcial).
 * Si el control tiene un relleno translúcido, `fill` va entre `over` y la marca.
 */
const MIXED_TEXT_PAIRS: ReadonlyArray<
  {
    readonly name: string;
    readonly text: string;
    readonly fill?: { readonly mark: string; readonly alpha: number };
  } & Omit<StatePair, 'name' | 'against'>
> = [
  ...[0.55, 0.42, 0.14].map((alpha) => ({
    name: `foreground sobre cls al ${Math.round(alpha * 100)} % en la card`,
    text: 'foreground',
    mark: 'cls',
    alpha,
    over: 'card',
  })),
  // En oscuro, los campos y el botón outline se rellenan con input/20 (input/30 al pasar por encima).
  ...['card', 'popover'].map((surface) => ({
    name: `placeholder sobre el relleno input/20 de un campo en ${surface}`,
    text: 'muted-foreground',
    mark: 'input',
    alpha: 0.2,
    over: surface,
    theme: 'oscuro' as const,
  })),
  // Lo seleccionado en teal: el chip pulsado (y su hover), el ítem activo de la barra, el badge primary y
  // el periodo rápido vigente del selector de la ventana (y su hover), que va en el popover.
  ...[
    { alpha: 0.1, over: 'card' },
    { alpha: 0.15, over: 'card' },
    { alpha: 0.1, over: 'sidebar' },
    { alpha: 0.1, over: 'popover' },
    { alpha: 0.15, over: 'popover' },
  ].map(({ alpha, over }) => ({
    name: `brand sobre su tinte al ${Math.round(alpha * 100)} % en ${over}`,
    text: 'brand',
    mark: 'brand',
    alpha,
    over,
  })),
  // El recuento de un chip sin pulsar, en su insignia foreground/10 sobre el chip outline (#192): en
  // claro, background y muted al pasar por encima; en oscuro, input/20 e input/30 sobre la card.
  ...[
    { over: 'background', theme: 'claro' as const },
    { over: 'muted', theme: 'claro' as const },
    { over: 'card', fill: { mark: 'input', alpha: 0.2 }, theme: 'oscuro' as const },
    { over: 'card', fill: { mark: 'input', alpha: 0.3 }, theme: 'oscuro' as const },
  ].map(({ over, fill, theme }) => ({
    name: `recuento de chip sobre ${fill === undefined ? over : `${fill.mark}/${Math.round(fill.alpha * 100)}`}`,
    text: 'foreground',
    mark: 'foreground',
    alpha: 0.1,
    over,
    fill,
    theme,
  })),
  {
    name: 'texto del botón outline al pasar por encima',
    text: 'foreground',
    mark: 'input',
    alpha: 0.3,
    over: 'card',
    theme: 'oscuro',
  },
];

/** Texto sobre el hover de un botón, que mezcla su fondo con foreground en OKLCH (`color-mix`). */
const HOVER_TEXT_PAIRS: ReadonlyArray<{
  readonly name: string;
  readonly text: string;
  readonly surface: string;
  readonly weight: number;
  readonly theme?: Theme;
}> = [
  { name: 'botón secundario', text: 'secondary-foreground', surface: 'secondary', weight: 0.05 },
  { name: 'acción principal', text: 'primary-foreground', surface: 'primary', weight: 0.25 },
];

/** Estados que tienen que distinguirse de su alrededor (3:1). */
const STATE_PAIRS: readonly StatePair[] = [
  ...['card', 'popover'].map((surface) => ({
    name: `carril apagado del switch sobre ${surface}`,
    mark: 'muted-foreground',
    alpha: 0.8,
    over: surface,
    against: surface,
  })),
  // En oscuro, el borde muted-foreground/70 de los seleccionados (pestañas y segmentados)
  // sobre su fondo muted, frente a lo que lo rodea.
  ...['accent', 'card', 'popover'].map((surface) => ({
    name: `borde del seleccionado frente a ${surface}`,
    mark: 'muted-foreground',
    alpha: 0.7,
    over: 'muted',
    against: surface,
    theme: 'oscuro' as const,
  })),
  // El borde foreground/70 de los toggles outline pulsados, que se pinta sobre su relleno muted,
  // frente a la card y la barra lateral donde van.
  ...['card', 'sidebar'].map((surface) => ({
    name: `borde del toggle o chip pulsado frente a ${surface}`,
    mark: 'foreground',
    alpha: 0.7,
    over: 'muted',
    against: surface,
  })),
  // El foco de un campo es un contorno pegado (borde ring más ring-1, sin hueco): por fuera lo
  // cubren ring sobre background, card y popover; por dentro, en oscuro, linda con el relleno input/20.
  ...['card', 'popover'].map((surface) => ({
    name: `contorno del foco frente al relleno input/20 de un campo en ${surface}`,
    mark: 'input',
    alpha: 0.2,
    over: surface,
    against: 'ring',
    theme: 'oscuro' as const,
  })),
  {
    name: 'raya del ítem activo de la barra lateral frente a su tinte brand/10',
    mark: 'brand',
    alpha: 0.1,
    over: 'sidebar',
    against: 'brand',
  },
];

/**
 * Separación entre capas en oscuro, donde la sombra no se ve (D-118): no es un criterio WCAG,
 * pero sin él las capas vuelven a quedarse en dos grises casi iguales y pasan la CI.
 */
const DARK_LAYERS: ReadonlyArray<{
  readonly name: string;
  readonly upper: string;
  readonly lower: string;
  readonly minimumLightnessStep?: number;
  readonly minimumRatio?: number;
}> = [
  // Lo que más se ve de una capa es su luminosidad: OKLCH la mide como la percibe el ojo.
  { name: 'la card sobre el lienzo', upper: 'card', lower: 'canvas', minimumLightnessStep: 0.05 },
  { name: 'el popover sobre la card', upper: 'popover', lower: 'card', minimumLightnessStep: 0.03 },
  // El borde de la card se pinta por fuera, sobre el lienzo, y también separa las filas dentro de ella.
  { name: 'el borde de la card frente al lienzo', upper: 'border', lower: 'canvas', minimumRatio: 1.5 },
  { name: 'el borde frente a la card', upper: 'border', lower: 'card', minimumRatio: 1.3 },
  { name: 'el botón secundario frente a la card', upper: 'secondary', lower: 'card', minimumRatio: 1.3 },
  { name: 'el botón secundario frente a la cabecera', upper: 'secondary', lower: 'background', minimumRatio: 1.3 },
];

describe('capas del tema oscuro', () => {
  const tokens = new Map([...readTokens(':root'), ...readTokens('.dark')]);
  const color = (token: string) => {
    const value = tokens.get(token);
    if (value === undefined) throw new Error(`falta --${token} en .dark`);
    return value;
  };

  it.each(DARK_LAYERS)('$name se distingue', ({ upper, lower, minimumLightnessStep, minimumRatio }) => {
    if (minimumLightnessStep !== undefined) {
      expect(hexToOklch(color(upper))[0] - hexToOklch(color(lower))[0]).toBeGreaterThanOrEqual(minimumLightnessStep);
    }
    if (minimumRatio !== undefined) {
      expect(contrastRatio(color(upper), color(lower))).toBeGreaterThanOrEqual(minimumRatio);
    }
  });
});

describe.each<[Theme, string]>([
  ['claro', ':root'],
  ['oscuro', '.dark'],
])('tema %s', (theme, selector) => {
  // Lo que .dark no redefine lo hereda de :root, como en la cascada.
  const tokens = new Map([...readTokens(':root'), ...readTokens(selector)]);
  const color = (token: string) => {
    const value = tokens.get(token);
    if (value === undefined) throw new Error(`falta --${token} en ${selector}`);
    return value;
  };
  const inTheme = (pairTheme: Theme | undefined) => pairTheme === undefined || pairTheme === theme;
  const pairsInTheme = (pairs: readonly Pair[]) =>
    pairs.filter(([, , pairTheme]) => inTheme(pairTheme)).map(([first, second]) => [first, second] as const);

  it.each(pairsInTheme(TEXT_PAIRS))('%s sobre %s pasa AA (4,5:1)', (text, surface) => {
    expect(contrastRatio(color(text), color(surface))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(pairsInTheme(FOCUS_PAIRS))('%s sobre %s llega a 3:1', (mark, surface) => {
    expect(contrastRatio(color(mark), color(surface))).toBeGreaterThanOrEqual(3);
  });

  it.each(MIXED_TEXT_PAIRS.filter((pair) => inTheme(pair.theme)))(
    '$name pasa AA (4,5:1)',
    ({ text, mark, alpha, over, fill }) => {
      const base = fill === undefined ? color(over) : mix(color(fill.mark), color(over), fill.alpha);
      expect(contrastRatio(color(text), mix(color(mark), base, alpha))).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(HOVER_TEXT_PAIRS.filter((pair) => inTheme(pair.theme)))(
    'el texto del $name al pasar por encima pasa AA (4,5:1)',
    ({ text, surface, weight }) => {
      const hover = mixInOklch(color(surface), color('foreground'), weight);
      expect(contrastRatio(color(text), hover)).toBeGreaterThanOrEqual(4.5);
    },
  );

  it.each(STATE_PAIRS.filter((pair) => inTheme(pair.theme)))('$name llega a 3:1', ({ mark, alpha, over, against }) => {
    expect(contrastRatio(mix(color(mark), color(over), alpha), color(against))).toBeGreaterThanOrEqual(3);
  });
});

describe('mix', () => {
  it('deja el fondo con opacidad 0, el color con 1 y el punto medio con 0,5', () => {
    expect(mix('#ffffff', '#000000', 0)).toBe('#000000');
    expect(mix('#ffffff', '#000000', 1)).toBe('#ffffff');
    expect(mix('#ffffff', '#000000', 0.5)).toBe('#808080');
  });
});

describe('mixInOklch', () => {
  it('deja el primer color con peso 0 y el segundo con peso 1', () => {
    expect(mixInOklch('#0f6e6a', '#0f172a', 0)).toBe('#0f6e6a');
    expect(mixInOklch('#0f6e6a', '#0f172a', 1)).toBe('#0f172a');
  });

  it('da el gris medio en OKLCH entre blanco y negro, más oscuro que el de sRGB', () => {
    // La luminosidad OKLCH de 0,5 es #636363, no el #808080 de la media en sRGB.
    expect(mixInOklch('#ffffff', '#000000', 0.5)).toBe('#636363');
  });
});

describe('contrastRatio', () => {
  it('da 21:1 entre blanco y negro y 1:1 entre un color y él mismo', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#0f6e6a', '#0f6e6a')).toBe(1);
  });
});
