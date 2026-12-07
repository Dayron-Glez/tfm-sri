import { describe, expect, it } from 'vitest';
import { formatHash, parseHash, type HashRoute } from './hash-route.ts';

describe('parseHash', () => {
  it('sin hash, el resumen de la base real', () => {
    expect(parseHash('')).toEqual({ section: 'resumen', database: 'sri_real' });
    expect(parseHash('#')).toEqual({ section: 'resumen', database: 'sri_real' });
  });

  it('una sección desconocida lleva al resumen', () => {
    expect(parseHash('#ajustes').section).toBe('resumen');
  });

  it('el servicio y la unidad de #servicios', () => {
    expect(parseHash('#servicios/L-2/living_room')).toEqual({
      section: 'servicios',
      serviceId: 'L-2',
      unitId: 'living_room',
      database: 'sri_real',
    });
  });

  it('`*` es el edificio entero', () => {
    expect(parseHash('#servicios/E-4/*').unitId).toBe('*');
  });

  it('en escenarios solo cuenta el servicio', () => {
    expect(parseHash('#escenarios/MC-3/bathroom')).toEqual({
      section: 'escenarios',
      serviceId: 'MC-3',
      database: 'sri_real',
    });
  });

  it('las secciones sin servicio descartan el resto de la ruta', () => {
    expect(parseHash('#datos/L-2/living_room')).toEqual({ section: 'datos', database: 'sri_real' });
  });

  it('edificio, base y ventana de la consulta', () => {
    expect(parseHash('#resumen?edificio=sim-building-2&base=sri_sim&desde=2026-11-01&hasta=2026-11-08')).toEqual({
      section: 'resumen',
      building: 'sim-building-2',
      database: 'sri_sim',
      from: '2026-11-01',
      to: '2026-11-08',
    });
  });

  it('descarta una base o una fecha que no valen', () => {
    expect(parseHash('#resumen?base=produccion&desde=ayer&hasta=2026-02-30')).toEqual({
      section: 'resumen',
      database: 'sri_real',
    });
  });

  it('un segmento mal codificado no rompe la página', () => {
    expect(parseHash('#servicios/L-2/%E0%A4%A')).toEqual({
      section: 'servicios',
      serviceId: 'L-2',
      database: 'sri_real',
    });
  });

  it('decodifica los segmentos', () => {
    expect(parseHash('#servicios/L-2/sal%C3%B3n').unitId).toBe('salón');
  });
});

describe('formatHash', () => {
  it('omite los valores por defecto', () => {
    expect(formatHash({ section: 'resumen', database: 'sri_real' })).toBe('#resumen');
  });

  it('servicio, unidad y consulta en un orden fijo', () => {
    expect(
      formatHash({
        section: 'servicios',
        serviceId: 'L-2',
        unitId: 'living_room',
        building: 'seville-house',
        database: 'sri_sim',
        from: '2026-11-29',
        to: '2026-12-06',
      }),
    ).toBe('#servicios/L-2/living_room?edificio=seville-house&base=sri_sim&desde=2026-11-29&hasta=2026-12-06');
  });

  it('no pone servicio en las secciones que no lo tienen', () => {
    expect(formatHash({ section: 'edificio', serviceId: 'L-2', unitId: 'living_room', database: 'sri_real' })).toBe(
      '#edificio',
    );
    expect(formatHash({ section: 'escenarios', serviceId: 'MC-3', unitId: 'bathroom', database: 'sri_real' })).toBe(
      '#escenarios/MC-3',
    );
  });

  it('ida y vuelta', () => {
    const routes: HashRoute[] = [
      { section: 'resumen', database: 'sri_real' },
      { section: 'servicios', serviceId: 'E-4', unitId: '*', database: 'sri_real' },
      { section: 'servicios', serviceId: 'L-2', unitId: 'salón', building: 'casa 2', database: 'sri_sim' },
      { section: 'escenarios', serviceId: 'DE-2', database: 'sri_sim', from: '2026-12-01' },
    ];
    for (const route of routes) expect(parseHash(formatHash(route))).toEqual(route);
  });
});
