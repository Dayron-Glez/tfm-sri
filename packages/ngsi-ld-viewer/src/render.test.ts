import { describe, expect, it } from 'vitest';
import { networkView } from './network.ts';
import { REFRESH_SECONDS, renderPage } from './render.ts';
import { buildings, devices, indicators } from './test-entities.ts';

const now = new Date('2026-12-15T10:00:30.000Z');
const page = renderPage({ network: networkView(buildings, devices, indicators) }, 'http://broker:1026', now);

describe('renderPage', () => {
  it('escapa lo que llega del broker', () => {
    expect(page).toContain('Piso de &#60;Madrid&#62;');
    expect(page).not.toContain('<Madrid>');
  });

  it('cada edificio con su estimación del SRI, que no es un certificado, y la marca de simulado', () => {
    expect(page).toContain('16,1 %');
    expect(page).toContain('del 08/12/2026 al 15/12/2026');
    expect(page).toContain('no un certificado');
    expect(page.match(/class="badge">Simulado/g)).toHaveLength(1);
    expect(page).toContain('sin puntuación');
    expect(page).toContain('40,42 N, 3,70 O');
  });

  it('el último valor de cada equipo, como lo diría una persona', () => {
    expect(page).toContain('Temperatura</span> 21,3\u00a0°C');
    expect(page).toContain('Ventana</span> abierta');
    expect(page).toContain('Fotovoltaica</span> 1200\u00a0W');
    expect(page).toContain('Energía vertida</span> 3,2\u00a0kWh');
    expect(page).toContain('hace 25 s');
    expect(page).toContain('sin valores recientes');
    expect(page).toContain('Salón');
  });

  it('dice qué no se comparte y se recarga sola', () => {
    expect(page).toContain('la ocupación de las estancias no sale de ningún edificio');
    expect(page).toContain(`<meta http-equiv="refresh" content="${REFRESH_SECONDS}">`);
  });

  it('si el broker no responde, lo dice', () => {
    const failed = renderPage({ error: 'fetch failed' }, 'http://broker:1026', now);
    expect(failed).toContain('El broker no responde: fetch failed');
  });
});
