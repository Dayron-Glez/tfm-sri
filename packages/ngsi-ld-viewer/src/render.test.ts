import { describe, expect, it } from 'vitest';
import { historiesOf, networkView } from './network.ts';
import { REFRESH_SECONDS, renderPage } from './render.ts';
import { buildings, devices, indicators, temporalDevices } from './test-entities.ts';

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
    expect(page).toContain('sin estimación');
    expect(page).not.toContain('puntuación');
    expect(page).toContain('40,42 N, 3,70 O');
  });

  it('el último valor de cada equipo, como lo diría una persona', () => {
    expect(page).toContain('Temperatura</span> 21,3\u00a0°C');
    expect(page).toContain('Ventana</span> abierta');
    expect(page).toContain('Fotovoltaica</span> 1200\u00a0W');
    expect(page).toContain('Energía vertida</span> 3,2\u00a0kWh');
    expect(page).toContain('Energía</span> 0,02\u00a0kWh');
    expect(page).toContain('hace 25 s');
    expect(page).toContain('sin valores recientes');
    expect(page).toContain('Salón');
  });

  it('dice qué no se comparte y se recarga sola', () => {
    expect(page).toContain('la ocupación de las estancias no sale de ningún edificio');
    expect(page).toContain(`<meta http-equiv="refresh" content="${REFRESH_SECONDS}">`);
  });

  it('sin histórico pedido, no dibuja líneas', () => {
    expect(page).not.toContain('<svg');
    expect(page).toContain('<th>Último valor</th>');
  });

  it('si el broker no responde, lo dice', () => {
    const failed = renderPage({ error: 'fetch failed' }, 'http://broker:1026', now);
    expect(failed).toContain('El broker no responde: fetch failed');
  });
});

describe('renderPage con el histórico', () => {
  const withHistory = (available: boolean) =>
    renderPage(
      {
        network: {
          ...networkView(buildings, devices, indicators, available ? historiesOf(temporalDevices) : undefined),
          history: { hours: 6, available },
        },
      },
      'http://broker:1026',
      now,
    );

  it('una línea por medida con al menos dos valores, en escalones y con su rango al pasar el ratón', () => {
    const page = withHistory(true);
    expect(page.match(/<svg class="spark"/g)).toHaveLength(2);
    expect(page).toContain('<title>Temperatura: entre 20,5\u00a0°C y 21,3\u00a0°C, 3 valores</title>');
    expect(page).toContain('<title>Fotovoltaica: entre 1100\u00a0W y 1200\u00a0W, 2 valores</title>');
    expect(page).toContain('Último valor y evolución');
    // Desde el primer valor del histórico (09:40) hasta ahora (10:00:30).
    expect(page).toContain('Las líneas son la evolución desde hace 21 min (como mucho, las últimas 6 h)');
  });

  it('la línea empieza en el primer valor y acaba en el último, que llega hasta ahora', () => {
    const temperature =
      /aria-label="Temperatura[^"]*"><title>[^<]*<\/title><polyline points="([^"]+)"\/><circle cx="([^"]+)" cy="([^"]+)"/.exec(
        withHistory(true),
      );
    const points = temperature?.[1]?.split(' ').map((pair) => pair.split(',').map(Number)) ?? [];
    expect(points[0]).toEqual([3, 21]);
    expect(points.at(-1)).toEqual([117, 3]);
    expect([temperature?.[2], temperature?.[3]]).toEqual(['117.0', '3.0']);
    // En escalones: cada cambio es un tramo vertical.
    expect(points[1]?.[0]).toBe(points[2]?.[0]);
  });

  it('si la API temporal no responde, lo dice y sigue con el último valor', () => {
    const page = withHistory(false);
    expect(page).toContain('la API temporal NGSI-LD no responde');
    expect(page).not.toContain('<svg');
    expect(page).toContain('Temperatura</span> 21,3\u00a0°C');
  });
});
