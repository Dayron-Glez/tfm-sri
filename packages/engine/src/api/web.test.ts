// La web compilada servida por la API (D-117, #201), con una carpeta temporal que hace de `vite build`.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadProfile } from '@sri/shared';
import { ApiErrorSchema, BuildingListSchema } from '@sri/shared/api';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadSetupConfig } from '../window.ts';
import { createApiServer, type ApiContext } from './server.ts';

const INDEX = '<!doctype html><title>SRI</title><div id="root"></div>';
const SCRIPT = 'console.log("sri")';

let webRoot: string;
// Solo se piden la lista de edificios y la web: las fuentes de datos no se usan.
const context = (root: string | undefined): ApiContext => ({
  buildingIds: () => ['seville-house'],
  loadProfile,
  config: loadSetupConfig(),
  sources: {
    dataSource: () => {
      throw new Error('sin datos en este test');
    },
    seriesStatus: async () => ({ series: [], sourceStates: false }),
    diary: () => [],
  },
  webRoot: root,
});
let server: ReturnType<typeof createApiServer>;

beforeAll(() => {
  webRoot = mkdtempSync(join(tmpdir(), 'sri-web-'));
  writeFileSync(join(webRoot, 'index.html'), INDEX);
  mkdirSync(join(webRoot, 'assets'));
  writeFileSync(join(webRoot, 'assets', 'index-a1b2c3.js'), SCRIPT);
  server = createApiServer(context(webRoot));
});
afterAll(async () => {
  await server.close();
  rmSync(webRoot, { recursive: true, force: true });
});

const get = (url: string) => server.inject({ method: 'GET', url });

describe('la API sirve la web compilada', () => {
  it('la raíz es index.html, sin caché: cambia con cada versión', async () => {
    const response = await get('/');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.body).toBe(INDEX);
  });

  it('los recursos con hash, con caché larga: no cambian nunca', async () => {
    const response = await get('/assets/index-a1b2c3.js');
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toMatch(/javascript/);
    expect(response.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(response.body).toBe(SCRIPT);
  });

  it('cualquier otra página es la web: la navegación va en el hash', async () => {
    const response = await get('/resumen');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.body).toBe(INDEX);
  });

  it('un recurso que no existe tampoco rompe: es la web', async () => {
    expect((await get('/assets/no-existe.js')).body).toBe(INDEX);
  });

  it('no sale de su carpeta', async () => {
    const response = await get('/..%2f..%2fpackage.json');
    expect(response.body).not.toContain('"name"');
  });

  it('/api sigue siendo la API, y una ruta que no existe responde con la forma del contrato', async () => {
    const list = await get('/api/buildings');
    expect(list.statusCode).toBe(200);
    expect(BuildingListSchema.parse(list.json()).buildings).toHaveLength(1);
    const missing = await get('/api/no-existe');
    expect(missing.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(missing.json())).toEqual({ error: 'No existe esa ruta' });
  });

  it('lo que no es una página (otro método) no recibe la web', async () => {
    const response = await server.inject({ method: 'POST', url: '/resumen' });
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'No existe esa ruta' });
  });
});

describe('sin la web compilada', () => {
  it('la API solo atiende /api, como en desarrollo', async () => {
    const plain = createApiServer(context(undefined));
    const response = await plain.inject({ method: 'GET', url: '/' });
    await plain.close();
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'No existe esa ruta' });
  });

  it('una carpeta sin index.html no arranca: suele faltar el vite build', () => {
    const empty = mkdtempSync(join(tmpdir(), 'sri-web-vacia-'));
    try {
      expect(() => createApiServer(context(empty))).toThrow(/no tiene index.html/);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });
});
