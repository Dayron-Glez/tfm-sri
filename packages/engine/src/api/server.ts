// API del motor (PLAN §5.2 y §11): pocas rutas, solo de lectura, que la web
// consume. Las dependencias llegan por `ApiContext`, así que los tests usan la
// configuración que quieran sin base de datos. Cada respuesta pasa por su
// esquema de `@sri/shared/api` antes de salir: el contrato se cumple o la ruta
// falla, nunca se envía otra forma. Los errores también siguen el contrato
// (`ApiErrorSchema`), y un error interno no enseña sus detalles (D-96).
import { BuildingDetailSchema, BuildingListSchema, type ApiError } from '@sri/shared/api';
import { expectedSeries } from '@sri/collector';
import type { Catalog, Maps, Profile } from '@sri/shared';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyServerOptions } from 'fastify';
import { z } from 'zod';
import { classifyServices } from '../applicability.ts';
import { buildingDetail, buildingSummary } from './building-view.ts';

export interface ApiContext {
  /** Los ids de los edificios que se pueden pedir. */
  buildingIds(): string[];
  loadProfile(id: string): Profile;
  catalog: Catalog;
  maps: Maps;
}

const BuildingParamsSchema = z.object({ id: z.string() });

const INTERNAL_ERROR: ApiError = { error: 'Error interno de la API' };

/** Los errores de Fastify por una petición mal formada traen su código 4xx. */
const ClientErrorSchema = z.object({ statusCode: z.number().int().min(400).max(499), message: z.string() });

export function createApiServer(context: ApiContext, options: FastifyServerOptions = {}): FastifyInstance {
  const server = Fastify({
    ...options,
    // Fastify contesta él mismo a una URL que no puede decodificar; así también sigue el contrato.
    frameworkErrors: (_error, _request, reply: FastifyReply) =>
      reply.code(400).send({ error: 'Petición mal formada' } satisfies ApiError),
  });

  server.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'No existe esa ruta' }));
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

  server.get('/api/buildings/:id', async (request, reply) => {
    const { id } = BuildingParamsSchema.parse(request.params);
    if (!context.buildingIds().includes(id)) {
      return reply.code(404).send({ error: `No hay ningún edificio «${id}»` });
    }
    const profile = context.loadProfile(id);
    const applicability = classifyServices(profile, context.catalog, expectedSeries(profile, context.maps));
    return BuildingDetailSchema.parse(buildingDetail(profile, context.catalog, applicability));
  });

  return server;
}
