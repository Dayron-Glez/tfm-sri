import { BuildingListSchema } from '@sri/shared/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, apiGet, apiUrl } from './client.ts';

afterEach(() => vi.unstubAllGlobals());

const respond = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })),
  );

describe('cliente de la API', () => {
  it('monta la URL sin los parámetros vacíos', () => {
    expect(apiUrl('/buildings/x/estimate', { database: 'sri_sim', from: undefined })).toBe(
      '/api/buildings/x/estimate?database=sri_sim',
    );
    expect(apiUrl('/buildings')).toBe('/api/buildings');
  });

  it('valida la respuesta con su esquema', async () => {
    respond(200, { buildings: [{ id: 'casa', timezone: 'Europe/Madrid', zones: 1, installations: 2 }] });
    const list = await apiGet('/buildings', {}, BuildingListSchema);
    expect(list.buildings[0]?.id).toBe('casa');
  });

  it('una respuesta con otra forma es un error, no datos', async () => {
    respond(200, { buildings: 'no es una lista' });
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toThrow(/forma inesperada/);
  });

  it('un error de la API llega con su texto', async () => {
    respond(400, { error: 'La ventana no puede pasar de 62 días' });
    const error = await apiGet('/buildings', {}, BuildingListSchema).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 400, message: 'La ventana no puede pasar de 62 días' });
  });

  it('sin API, dice cómo arrancarla', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toThrow(/pnpm api/);
  });
});
