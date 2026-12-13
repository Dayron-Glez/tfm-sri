import { describe, expect, it } from 'vitest';
import { dependsOnWindow, sameButWindow } from './window-queries.ts';

const estimate = (building: string, database: string, from?: string, to?: string) => [
  'building',
  building,
  'estimate',
  database,
  from,
  to,
];
const evidence = (service: string, from?: string, to?: string) => [
  'building',
  'casa',
  'service',
  service,
  'sri_real',
  from,
  to,
];

describe('consultas que dependen de la ventana', () => {
  it('la estimación y la evidencia de un servicio sí; el detalle o la comparación, no', () => {
    expect(dependsOnWindow(estimate('casa', 'sri_real'))).toBe(true);
    expect(dependsOnWindow(evidence('MC-3'))).toBe(true);
    expect(dependsOnWindow(['building', 'casa', 'detail'])).toBe(false);
    expect(dependsOnWindow(['building', 'casa', 'comparison', 'sri_real'])).toBe(false);
    expect(dependsOnWindow(['buildings'])).toBe(false);
  });
});

describe('misma consulta salvo la ventana', () => {
  it('con otra ventana, sí, también desde la de por defecto (sin fechas)', () => {
    expect(sameButWindow(estimate('casa', 'sri_real'), estimate('casa', 'sri_real', '2026-11-13', '2026-12-13'))).toBe(
      true,
    );
    expect(sameButWindow(evidence('MC-3', '2026-12-06', '2026-12-13'), evidence('MC-3'))).toBe(true);
  });

  it('con otro edificio, otra base u otro servicio, no: sería de otra cosa', () => {
    expect(sameButWindow(estimate('casa', 'sri_real'), estimate('oficina', 'sri_real'))).toBe(false);
    expect(sameButWindow(estimate('casa', 'sri_real'), estimate('casa', 'sri_sim'))).toBe(false);
    expect(sameButWindow(evidence('MC-3'), evidence('H-1a'))).toBe(false);
  });

  it('entre consultas de distinto tipo, no', () => {
    expect(sameButWindow(evidence('MC-3'), estimate('casa', 'sri_real'))).toBe(false);
    expect(sameButWindow(['building', 'casa', 'detail', 'x', 'y'], ['building', 'casa', 'detail', 'x', 'z'])).toBe(
      false,
    );
  });
});
