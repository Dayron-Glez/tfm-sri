import { describe, expect, it } from 'vitest';
import { scrollTopForKey, type ScrollBox, type ScrollKeyPress } from './page-scroll.ts';

const press = (key: string, modifiers: Partial<ScrollKeyPress> = {}): ScrollKeyPress => ({
  key,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...modifiers,
});

// 800 px visibles de 2000: el scroll va de 0 a 1200 y una página son 700 px.
const middle: ScrollBox = { scrollTop: 600, clientHeight: 800, scrollHeight: 2000 };

describe('scrollTopForKey', () => {
  it('baja y sube una línea con las flechas', () => {
    expect(scrollTopForKey(press('ArrowDown'), middle)).toBe(640);
    expect(scrollTopForKey(press('ArrowUp'), middle)).toBe(560);
  });

  it('baja y sube casi una pantalla con AvPág, RePág y Espacio', () => {
    expect(scrollTopForKey(press('PageDown'), middle)).toBe(1200);
    expect(scrollTopForKey(press('PageUp'), middle)).toBe(0);
    expect(scrollTopForKey(press(' '), { ...middle, scrollTop: 100 })).toBe(800);
    expect(scrollTopForKey(press(' ', { shiftKey: true }), { ...middle, scrollTop: 1000 })).toBe(300);
  });

  it('va al principio y al final con Inicio y Fin', () => {
    expect(scrollTopForKey(press('Home'), middle)).toBe(0);
    expect(scrollTopForKey(press('End'), middle)).toBe(1200);
  });

  it('no se pasa de los extremos', () => {
    expect(scrollTopForKey(press('PageDown'), { ...middle, scrollTop: 1150 })).toBe(1200);
    expect(scrollTopForKey(press('ArrowUp'), { ...middle, scrollTop: 10 })).toBe(0);
  });

  it('deja pasar las demás teclas y las combinaciones con Ctrl, Alt o Meta', () => {
    expect(scrollTopForKey(press('Tab'), middle)).toBeUndefined();
    expect(scrollTopForKey(press('a'), middle)).toBeUndefined();
    expect(scrollTopForKey(press('ArrowDown', { ctrlKey: true }), middle)).toBeUndefined();
    expect(scrollTopForKey(press('ArrowLeft', { altKey: true }), middle)).toBeUndefined();
    expect(scrollTopForKey(press('End', { metaKey: true }), middle)).toBeUndefined();
  });

  it('no hace nada si el contenido cabe en la pantalla', () => {
    expect(scrollTopForKey(press('PageDown'), { scrollTop: 0, clientHeight: 800, scrollHeight: 800 })).toBeUndefined();
  });
});
