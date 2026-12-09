import { describe, expect, it } from 'vitest';
import { SECTION_IDS } from '../../routing/hash-route.ts';
import {
  recalcBlockedReason,
  recalcDisabled,
  recalcOutcome,
  recalcVariant,
  showsScope,
  type RecalcContext,
} from './recalc-view.ts';

const context = (overrides: Partial<RecalcContext>): RecalcContext => ({
  section: 'resumen',
  database: 'sri_real',
  apiDown: false,
  situations: [],
  ...overrides,
});

describe('variante de «Recalcular»', () => {
  it('es la acción principal en cualquier sección con resultado', () => {
    for (const section of SECTION_IDS) {
      expect(recalcVariant(context({ section }))).toBe('default');
      expect(recalcVariant(context({ section, database: 'sri_sim' }))).toBe('default');
    }
  });

  it('cede con la API caída, aunque la sección siga viendo el último resultado', () => {
    expect(recalcVariant(context({ apiDown: true }))).toBe('secondary');
    expect(recalcVariant(context({ section: 'datos', situations: ['api-down'] }))).toBe('secondary');
  });

  it('cede ante el error de cualquier sección', () => {
    for (const section of SECTION_IDS) {
      expect(recalcVariant(context({ section, situations: ['error'] }))).toBe('secondary');
    }
  });

  it('cede ante el cálculo cancelado de cualquier sección', () => {
    for (const section of SECTION_IDS) {
      expect(recalcVariant(context({ section, situations: ['cancelled'] }))).toBe('secondary');
    }
  });

  it('cede en Escenarios con la base real a la espera de la campaña, no con la simulación', () => {
    expect(recalcVariant(context({ section: 'escenarios', situations: ['campaign-pending'] }))).toBe('secondary');
    expect(
      recalcVariant(context({ section: 'escenarios', database: 'sri_sim', situations: ['campaign-pending'] })),
    ).toBe('default');
  });

  it('cede en el Resumen de un periodo sin mediciones, no en otras secciones', () => {
    expect(recalcVariant(context({ section: 'resumen', situations: ['no-measurements'] }))).toBe('secondary');
    expect(recalcVariant(context({ section: 'servicios', situations: ['no-measurements'] }))).toBe('default');
  });

  it('basta una situación que ceda entre varias', () => {
    expect(recalcVariant(context({ section: 'resumen', situations: ['cancelled', 'error'] }))).toBe('secondary');
  });
});

describe('«Recalcular» durante un cálculo largo', () => {
  it('cede la acción principal y no se puede pulsar', () => {
    expect(recalcVariant(context({ section: 'escenarios', situations: ['long-task'] }))).toBe('secondary');
    expect(recalcDisabled(['long-task'])).toBe(true);
  });

  it('se puede pulsar en cualquier otra situación', () => {
    expect(recalcDisabled([])).toBe(false);
    expect(recalcDisabled(['cancelled', 'error', 'api-down', 'campaign-pending', 'no-measurements'])).toBe(false);
  });
});

describe('por qué no se puede pulsar «Recalcular»', () => {
  it('sin edificio, lo dice: sin conexión con el motor, cargando o ninguno', () => {
    expect(recalcBlockedReason('loading', true, [])).toMatch(/^Sin conexión con el motor/);
    expect(recalcBlockedReason('none', true, [])).toMatch(/^Sin conexión con el motor/);
    expect(recalcBlockedReason('loading', false, [])).toBe('Cargando los edificios…');
    expect(recalcBlockedReason('none', false, [])).toBe('No hay ningún edificio que recalcular');
  });

  it('con edificio, solo un cálculo largo lo impide', () => {
    expect(recalcBlockedReason('shown', false, ['long-task'])).toMatch(/cálculo largo/);
    expect(recalcBlockedReason('shown', false, [])).toBeUndefined();
    // Con la API caída después de cargar, se puede pulsar: si falla, lo dice el aviso del recálculo.
    expect(recalcBlockedReason('shown', true, ['api-down'])).toBeUndefined();
  });
});

describe('alcance de la cabecera', () => {
  it('sin diario no hay campaña que enseñar, y «Recalcular» sigue siendo la acción principal', () => {
    expect(showsScope(['no-diary'])).toBe(false);
    expect(showsScope([])).toBe(true);
    expect(recalcVariant(context({ section: 'escenarios', situations: ['no-diary'] }))).toBe('default');
  });
});

describe('cómo acabó «Recalcular»', () => {
  const done = { isInvalidated: false, status: 'success' } as const;
  it('recalculada solo si todas las consultas activas se han calculado de nuevo', () => {
    expect(recalcOutcome([done, done])).toBe('done');
    expect(recalcOutcome([])).toBe('done');
  });

  it('al cancelar, la consulta vuelve a su resultado anterior pero sigue invalidada', () => {
    expect(recalcOutcome([done, { isInvalidated: true, status: 'success' }])).toBe('cancelled');
    expect(recalcOutcome([{ isInvalidated: true, status: 'pending' }])).toBe('cancelled');
  });

  it('un fallo pesa más que una cancelación', () => {
    expect(
      recalcOutcome([
        { isInvalidated: true, status: 'success' },
        { isInvalidated: true, status: 'error' },
      ]),
    ).toBe('failed');
  });
});
