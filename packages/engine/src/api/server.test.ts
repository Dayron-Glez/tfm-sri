import { API_APPLICABILITY_STATES, ApiErrorSchema, BuildingDetailSchema, BuildingListSchema } from '@sri/shared/api';
import { loadCatalog, loadMaps, loadProfile } from '@sri/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { APPLICABILITY_STATES } from '../applicability.ts';
import { createApiServer } from './server.ts';

const server = createApiServer({
  buildingIds: () => ['seville-house'],
  loadProfile,
  catalog: loadCatalog(),
  maps: loadMaps(),
});
afterAll(() => server.close());

describe('API: edificios', () => {
  it('los estados de aplicabilidad del contrato son los del motor', () => {
    expect([...API_APPLICABILITY_STATES]).toEqual([...APPLICABILITY_STATES]);
  });

  it('GET /api/buildings da los edificios con su tamaño', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings' });
    expect(response.statusCode).toBe(200);
    const { buildings } = BuildingListSchema.parse(response.json());
    expect(buildings).toEqual([expect.objectContaining({ id: 'seville-house', timezone: 'Europe/Madrid' })]);
    expect(buildings[0]!.installations).toBeGreaterThan(0);
  });

  it('GET /api/buildings/:id da zonas, instalaciones con su origen y los 54 servicios', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings/seville-house' });
    expect(response.statusCode).toBe(200);
    const detail = BuildingDetailSchema.parse(response.json());
    expect(detail.services).toHaveLength(54);
    expect(detail.domains).toHaveLength(9);
    // La luz virtual del salón (D-83) es simulada y tiene adaptador.
    expect(detail.installations.find((item) => item.id === 'living_room_light')).toMatchObject({
      origin: 'simulated',
      connected: true,
    });
    // MC-3 se puede evaluar en el calefactor del baño con datos medidos.
    const heating = detail.services.find((item) => item.serviceId === 'MC-3');
    expect(heating?.state).toBe('rule');
    expect(heating?.units).toContainEqual(expect.objectContaining({ id: 'bathroom_f2_heater', origin: 'measured' }));
  });

  it('un servicio sin unidades medidas dice qué falta instalar', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings/seville-house' });
    const detail = BuildingDetailSchema.parse(response.json());
    const ventilation = detail.services.find((item) => item.serviceId === 'V-1a');
    expect(ventilation?.units.every((unit) => unit.origin !== 'measured')).toBe(true);
    expect(ventilation?.toInstall.length).toBeGreaterThan(0);
  });

  it('un edificio desconocido da 404 con su error', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings/no-existe' });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'No hay ningún edificio «no-existe»' });
  });
});

describe('API: errores con la forma del contrato', () => {
  it('un id vacío es un edificio que no existe', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings/' });
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).error).toMatch(/edificio/);
  });

  it('una ruta que no existe da 404', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/nada' });
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'No existe esa ruta' });
  });

  it('una URL mal formada da 400 con su error', async () => {
    const response = await server.inject({ method: 'GET', url: '/api/buildings/%E0%A4%A' });
    expect(response.statusCode).toBe(400);
    expect(() => ApiErrorSchema.parse(response.json())).not.toThrow();
  });

  it('un fallo interno da 500 sin enseñar sus detalles', async () => {
    const broken = createApiServer({
      buildingIds: () => ['roto'],
      loadProfile: () => {
        throw new Error('No se puede leer D:\\ruta\\secreta.yaml');
      },
      catalog: loadCatalog(),
      maps: loadMaps(),
    });
    const response = await broken.inject({ method: 'GET', url: '/api/buildings/roto' });
    await broken.close();
    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'Error interno de la API' });
  });
});
