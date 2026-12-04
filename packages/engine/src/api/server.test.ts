import { API_APPLICABILITY_STATES, BuildingDetailSchema, BuildingListSchema } from '@sri/shared/api';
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
