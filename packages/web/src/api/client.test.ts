import { BuildingListSchema } from '@sri/shared/api';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiResponseError, ApiUnavailableError, ContractError, apiGet, apiUrl } from './client.ts';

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
    respond(200, { buildings: [{ id: 'casa', name: 'Casa', timezone: 'Europe/Madrid', zones: 1, installations: 2 }] });
    const list = await apiGet('/buildings', {}, BuildingListSchema);
    expect(list.buildings[0]?.id).toBe('casa');
  });

  it('una respuesta con otra forma es un ContractError con dónde falla', async () => {
    respond(200, { buildings: 'no es una lista' });
    const error = await apiGet('/buildings', {}, BuildingListSchema).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ContractError);
    expect((error as ContractError).message).toMatch(/GET \/buildings.*forma inesperada/);
    expect((error as ContractError).issues[0]).toMatch(/^buildings: /);
  });

  it('una respuesta que no es JSON también es un ContractError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { status: 200 })),
    );
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toBeInstanceOf(ContractError);
  });

  it('un error de la API es un ApiResponseError con su texto', async () => {
    respond(400, { error: 'La ventana no puede pasar de 62 días' });
    const error = await apiGet('/buildings', {}, BuildingListSchema).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiResponseError);
    expect(error).toMatchObject({ status: 400, message: 'La ventana no puede pasar de 62 días' });
  });

  it('un error sin el formato de la API conserva el código', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('fallo', { status: 500 })),
    );
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toMatchObject({
      name: 'ApiResponseError',
      status: 500,
      message: 'Error 500',
    });
  });

  it('sin red, ApiUnavailableError dice cómo arrancar la API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      }),
    );
    const error = await apiGet('/buildings', {}, BuildingListSchema).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiUnavailableError);
    expect((error as Error).message).toMatch(/pnpm api/);
  });

  it('el 502 del proxy de Vite es la API apagada', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 502 })),
    );
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toBeInstanceOf(ApiUnavailableError);
  });

  it('una petición cancelada no es un error de la API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('cancelada', 'AbortError');
      }),
    );
    await expect(apiGet('/buildings', {}, BuildingListSchema)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
