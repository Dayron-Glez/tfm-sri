// API del motor (PLAN §5.2 y §11): pocas rutas, solo de lectura, que la web
// consume. Las dependencias llegan por `ApiContext`, así que los tests usan la
// configuración y las fuentes de datos que quieran, sin base de datos. Cada
// respuesta pasa por su esquema de `@sri/shared/api` antes de salir: el
// contrato se cumple o la ruta falla, nunca se envía otra forma. Los errores
// también siguen el contrato (`ApiErrorSchema`), y un error interno no enseña
// sus detalles (D-96). En el despliegue sirve además la web compilada en su
// mismo puerto (D-117, #201): todo lo que no es /api es la web.
import { existsSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import { expectedSeries } from '@sri/collector';
import type { Profile } from '@sri/shared';
import {
  BuildingDetailSchema,
  BuildingListSchema,
  ComparisonResponseSchema,
  DataStatusResponseSchema,
  DatabaseQuerySchema,
  EstimateResponseSchema,
  ServiceEvidenceSchema,
  WindowQuerySchema,
  type ApiError,
} from '@sri/shared/api';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from 'fastify';
import { z } from 'zod';
import { classifyServices } from '../applicability.ts';
import type { SetupConfig } from '../window.ts';
import { buildingDetail, buildingSummary } from './building-view.ts';
import { ApiInputError, ResultStore, type ResultSources } from './results.ts';

export interface ApiContext {
  /** Los ids de los edificios que se pueden pedir. */
  buildingIds(): string[];
  loadProfile(id: string): Profile;
  config: SetupConfig;
  sources: ResultSources;
  now?: () => number;
  /**
   * La carpeta de la web compilada (`vite build`). Sin ella, la API solo atiende /api, como en desarrollo,
   * donde la web la sirve Vite (D-96).
   */
  webRoot?: string | undefined;
}

/** Los recursos de Vite llevan el hash en el nombre: no cambian nunca. index.html sí, con cada versión. */
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'no-cache';

const BuildingParamsSchema = z.object({ id: z.string() });
const ServiceParamsSchema = z.object({ id: z.string(), serviceId: z.string() });

/** Los errores de Fastify por una petición mal formada traen su código 4xx. */
const ClientErrorSchema = z.object({ statusCode: z.number().int().min(400).max(499), message: z.string() });

const INTERNAL_ERROR: ApiError = { error: 'Error interno de la API' };

class NotFoundError extends Error {
  readonly statusCode = 404;
}

/** Valida los parámetros de la petición; si no valen, es un error de quien pide (400). */
function parseInput<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ApiInputError(`Parámetros no válidos: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export function createApiServer(context: ApiContext, options: FastifyServerOptions = {}): FastifyInstance {
  const server = Fastify({
    ...options,
    // Fastify contesta él mismo a una URL que no puede decodificar; así también sigue el contrato.
    frameworkErrors: (_error, _request, reply: FastifyReply) =>
      reply.code(400).send({ error: 'Petición mal formada' } satisfies ApiError),
  });
  const results = new ResultStore({
    setupConfig: context.config,
    sources: context.sources,
    ...(context.now ? { now: context.now } : {}),
  });

  /** El perfil de un edificio que se puede pedir; si no, la ruta acaba en 404. */
  const profileOf = (id: string): Profile => {
    if (!context.buildingIds().includes(id)) throw new NotFoundError(`No hay ningún edificio «${id}»`);
    return context.loadProfile(id);
  };

  const webRoot = context.webRoot === undefined ? undefined : resolve(context.webRoot);
  if (webRoot !== undefined) {
    // Mejor no arrancar que servir una web en blanco: suele ser que falta el `vite build`.
    if (!existsSync(join(webRoot, 'index.html'))) {
      throw new Error(`La carpeta de la web no tiene index.html (¿falta compilarla?): ${webRoot}`);
    }
    void server.register(fastifyStatic, {
      root: webRoot,
      setHeaders: (response, path) =>
        response.header('cache-control', path.includes(`${sep}assets${sep}`) ? IMMUTABLE : REVALIDATE),
    });
  }

  // Una ruta de /api que no existe responde con la forma del contrato. Con la web, cualquier otra
  // página devuelve index.html: la navegación va en el hash, así que basta con la entrada.
  server.setNotFoundHandler((request, reply) => {
    const page = request.method === 'GET' || request.method === 'HEAD';
    if (webRoot !== undefined && page && !request.url.startsWith('/api')) {
      return reply.header('cache-control', REVALIDATE).sendFile('index.html');
    }
    return reply.code(404).send({ error: 'No existe esa ruta' });
  });
  server.setErrorHandler((error, request, reply) => {
    const clientError = ClientErrorSchema.safeParse(error);
    if (clientError.success) {
      return reply.code(clientError.data.statusCode).send({ error: clientError.data.message } satisfies ApiError);
    }
    request.log.error(error);
    return reply.code(500).send(INTERNAL_ERROR);
  });

  server.get('/api/buildings', async () =>
    BuildingListSchema.parse({
      buildings: context.buildingIds().map((id) => buildingSummary(context.loadProfile(id))),
    }),
  );

  server.get('/api/buildings/:id', async (request) => {
    const profile = profileOf(parseInput(BuildingParamsSchema, request.params).id);
    const { catalog, maps } = context.config;
    const series = expectedSeries(profile, maps);
    const applicability = classifyServices(profile, catalog, series);
    return BuildingDetailSchema.parse(buildingDetail(profile, catalog, applicability, series));
  });

  server.get('/api/buildings/:id/estimate', async (request) => {
    const profile = profileOf(parseInput(BuildingParamsSchema, request.params).id);
    const query = parseInput(WindowQuerySchema, request.query);
    return EstimateResponseSchema.parse(await results.estimate(profile, query));
  });

  server.get('/api/buildings/:id/services/:serviceId', async (request) => {
    const params = parseInput(ServiceParamsSchema, request.params);
    const profile = profileOf(params.id);
    const evidence = await results.serviceEvidence(
      profile,
      params.serviceId,
      parseInput(WindowQuerySchema, request.query),
    );
    if (!evidence) throw new NotFoundError(`${params.serviceId} no se infiere con su regla en este edificio`);
    return ServiceEvidenceSchema.parse(evidence);
  });

  server.get('/api/buildings/:id/comparison', async (request) => {
    const profile = profileOf(parseInput(BuildingParamsSchema, request.params).id);
    const { database } = parseInput(DatabaseQuerySchema, request.query);
    return ComparisonResponseSchema.parse(await results.comparison(profile, database));
  });

  server.get('/api/buildings/:id/data-status', async (request) => {
    const profile = profileOf(parseInput(BuildingParamsSchema, request.params).id);
    const { database } = parseInput(DatabaseQuerySchema, request.query);
    return DataStatusResponseSchema.parse(await results.dataStatus(profile, database));
  });

  server.post('/api/buildings/:id/refresh', async (request, reply) => {
    const profile = profileOf(parseInput(BuildingParamsSchema, request.params).id);
    results.clear(profile.building);
    return reply.code(204).send();
  });

  return server;
}
