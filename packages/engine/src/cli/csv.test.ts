import { describe, expect, it } from 'vitest';
import { toCsv } from './csv.ts';

describe('toCsv', () => {
  it('separa con comas, con punto decimal, y entrecomilla lo que hace falta', () => {
    expect(
      toCsv(
        ['a', 'b'],
        [
          [1 / 3, 'x, "y"'],
          ['desconocido', 2],
        ],
      ),
    ).toBe('a,b\n0.333333,"x, ""y"""\ndesconocido,2\n');
  });
});
