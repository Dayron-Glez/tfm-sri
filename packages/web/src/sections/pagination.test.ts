import { describe, expect, it } from 'vitest';
import { clampPage, pageCount, pageItems, pageSlice } from './pagination.ts';

describe('pageCount', () => {
  it('redondea hacia arriba y una lista vacía tiene una página', () => {
    expect(pageCount(0, 20)).toBe(1);
    expect(pageCount(20, 20)).toBe(1);
    expect(pageCount(21, 20)).toBe(2);
    expect(pageCount(61, 20)).toBe(4);
  });
});

describe('clampPage', () => {
  it('deja la página dentro de las que hay', () => {
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(2, 3)).toBe(2);
    expect(clampPage(9, 3)).toBe(3);
  });
});

describe('pageSlice', () => {
  const rows = Array.from({ length: 25 }, (_, index) => index + 1);

  it('da las filas de cada página y la última, incompleta', () => {
    expect(pageSlice(rows, 1, 20)).toEqual(rows.slice(0, 20));
    expect(pageSlice(rows, 2, 20)).toEqual([21, 22, 23, 24, 25]);
  });

  it('no inventa filas más allá de la última página', () => {
    expect(pageSlice(rows, 3, 20)).toEqual([]);
  });
});

describe('pageItems', () => {
  it('pinta todas las páginas si son pocas', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(2, 3)).toEqual([1, 2, 3]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('con muchas, la primera, la última y las de alrededor, con un hueco en cada tramo que falta', () => {
    expect(pageItems(1, 10)).toEqual([1, 2, 'gap', 10]);
    expect(pageItems(5, 10)).toEqual([1, 'gap', 4, 5, 6, 'gap', 10]);
    expect(pageItems(10, 10)).toEqual([1, 'gap', 9, 10]);
  });

  it('un hueco de una sola página se pinta como esa página', () => {
    expect(pageItems(4, 10)).toEqual([1, 2, 3, 4, 5, 'gap', 10]);
    expect(pageItems(7, 10)).toEqual([1, 'gap', 6, 7, 8, 9, 10]);
  });

  it('nunca repite una página ni se sale de las que hay', () => {
    for (let pages = 1; pages <= 30; pages++) {
      for (let page = 1; page <= pages; page++) {
        const numbers = pageItems(page, pages).filter((item): item is number => item !== 'gap');
        expect(new Set(numbers).size).toBe(numbers.length);
        expect(numbers).toContain(page);
        expect(numbers[0]).toBe(1);
        expect(numbers.at(-1)).toBe(pages);
        expect(numbers).toEqual([...numbers].sort((first, second) => first - second));
      }
    }
  });
});
