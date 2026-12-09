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

/** Los tokens con un color #rrggbb de un bloque (`:root` o `.dark`). */
function readTokens(selector: string): Tokens {
  const start = styles.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`styles.css no tiene el bloque ${selector}`);
  const block = styles.slice(start, styles.indexOf('\n}', start));
  return new Map([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((match) => [match[1]!, match[2]!]));
}

function relativeLuminance(hex: string): number {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

/** El color que se ve al pintar `foreground` con opacidad `alpha` sobre `background`. */
function mix(foreground: string, background: string, alpha: number): string {
  const channels = [1, 3, 5].map((offset) => {
    const top = Number.parseInt(foreground.slice(offset, offset + 2), 16);
    const bottom = Number.parseInt(background.slice(offset, offset + 2), 16);
    return Math.round(top * alpha + bottom * (1 - alpha))
      .toString(16)
      .padStart(2, '0');
  });
  return `#${channels.join('')}`;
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
const TEXT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ...SURFACES.map((surface) => ['foreground', surface] as const),
  ...SURFACES.map((surface) => ['muted-foreground', surface] as const),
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
const FOCUS_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['ring', 'background'],
  ['ring', 'card'],
  ['ring', 'canvas'],
  // El ítem enfocado de un menú: en oscuro accent y popover son el mismo color, el anillo es lo que se ve.
  ['ring', 'popover'],
  ['ring', 'accent'],
  ['sidebar-ring', 'sidebar'],
  // Las series de las gráficas por días, sobre la card y el fondo de la página; y la marca del hueco.
  ...[1, 2, 3, 4, 5].flatMap((step) => ['card', 'background'].map((surface) => [`series-${step}`, surface] as const)),
  ['muted-foreground', 'muted'],
  // Los contornos de las casillas «inferible» y «faltan datos» sobre la card.
  ['cls', 'card'],
];

/** Una marca con opacidad: `mark`/`alpha` pintada sobre `over`, frente a `against`. */
interface StatePair {
  readonly name: string;
  readonly mark: string;
  readonly alpha: number;
  readonly over: string;
  readonly against: string;
}

/**
 * Texto sobre una mezcla: `text` sobre `mark`/`alpha` pintada encima de `over`
 * (las casillas de la clasificación: el tinte del 55 % y las dos rayas del parcial).
 */
const MIXED_TEXT_PAIRS: ReadonlyArray<
  { readonly name: string; readonly text: string } & Omit<StatePair, 'name' | 'against'>
> = [0.55, 0.42, 0.14].map((alpha) => ({
  name: `foreground sobre cls al ${Math.round(alpha * 100)} % en la card`,
  text: 'foreground',
  mark: 'cls',
  alpha,
  over: 'card',
}));

/** Estados que tienen que distinguirse de su alrededor (3:1), en los dos temas. */
const STATE_PAIRS: readonly StatePair[] = ['card', 'popover'].map((surface) => ({
  name: `carril apagado del switch sobre ${surface}`,
  mark: 'muted-foreground',
  alpha: 0.8,
  over: surface,
  against: surface,
}));

/**
 * Solo en oscuro: el borde muted-foreground/70 de los seleccionados (tabs,
 * toggle, field, badge primary) sobre su fondo muted, frente a lo que lo rodea.
 */
const DARK_STATE_PAIRS: readonly StatePair[] = ['accent', 'card', 'popover'].map((surface) => ({
  name: `borde del seleccionado frente a ${surface}`,
  mark: 'muted-foreground',
  alpha: 0.7,
  over: 'muted',
  against: surface,
}));

describe.each([
  ['claro', ':root'],
  ['oscuro', '.dark'],
])('tema %s', (_name, selector) => {
  // Lo que .dark no redefine lo hereda de :root, como en la cascada.
  const tokens = new Map([...readTokens(':root'), ...readTokens(selector)]);
  const color = (token: string) => {
    const value = tokens.get(token);
    if (value === undefined) throw new Error(`falta --${token} en ${selector}`);
    return value;
  };

  it.each(TEXT_PAIRS)('%s sobre %s pasa AA (4,5:1)', (text, surface) => {
    expect(contrastRatio(color(text), color(surface))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(FOCUS_PAIRS)('%s sobre %s llega a 3:1', (mark, surface) => {
    expect(contrastRatio(color(mark), color(surface))).toBeGreaterThanOrEqual(3);
  });

  const mixedRatio = ({ mark, alpha, over, against }: StatePair) =>
    contrastRatio(mix(color(mark), color(over), alpha), color(against));

  it.each(MIXED_TEXT_PAIRS)('$name pasa AA (4,5:1)', ({ text, mark, alpha, over }) => {
    expect(contrastRatio(color(text), mix(color(mark), color(over), alpha))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(STATE_PAIRS)('$name llega a 3:1', (pair) => {
    expect(mixedRatio(pair)).toBeGreaterThanOrEqual(3);
  });

  if (selector === '.dark') {
    it.each(DARK_STATE_PAIRS)('$name llega a 3:1', (pair) => {
      expect(mixedRatio(pair)).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('mix', () => {
  it('deja el fondo con opacidad 0, el color con 1 y el punto medio con 0,5', () => {
    expect(mix('#ffffff', '#000000', 0)).toBe('#000000');
    expect(mix('#ffffff', '#000000', 1)).toBe('#ffffff');
    expect(mix('#ffffff', '#000000', 0.5)).toBe('#808080');
  });
});

describe('contrastRatio', () => {
  it('da 21:1 entre blanco y negro y 1:1 entre un color y él mismo', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#0f6e6a', '#0f6e6a')).toBe(1);
  });
});
