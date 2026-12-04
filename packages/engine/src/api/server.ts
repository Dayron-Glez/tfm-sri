// API del motor (PLAN §5.2 y §11): pocas rutas, solo de lectura, que la web
// consume. Las dependencias llegan por `ApiContext`, así que los tests usan la
// configuración que quieran sin base de datos. Cada respuesta pasa por su
// esquema de `@sri/shared/api` antes de salir: el contrato se cumple o la ruta
// falla, nunca se envía otra forma.
import { BuildingDetailSchema, BuildingListSchema, type ApiError } from '@sri/shared/api';
import { expectedSeries } from '@sri/collector';
import type { Catalog, Maps, Profile } from '@sri/shared';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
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

const BuildingParamsSchema = z.object({ id: z.string().min(1) });

export function createApiServer(context: ApiContext, options: FastifyServerOptions = {}): FastifyInstance {
  const server = Fastify(options);

  /** El perfil de un edificio conocido, o un 404 si no lo es. */
  const profileOf = (params: unknown): Profile | undefined => {
    const { id } = BuildingParamsSchema.parse(params);
    return context.buildingIds().includes(id) ? context.loadProfile(id) : undefined;
  };
  const notFound = (id: unknown): ApiError => ({ error: `No hay ningún edificio «${String(id)}»` });

  server.get('/api/buildings', async () =>
    BuildingListSchema.parse({
      buildings: context.buildingIds().map((id) => buildingSummary(context.loadProfile(id))),
    }),
  );

  server.get('/api/buildings/:id', async (request, reply) => {
    const profile = profileOf(request.params);
    if (!profile) return reply.code(404).send(notFound((request.params as { id?: unknown }).id));
    const applicability = classifyServices(profile, context.catalog, expectedSeries(profile, context.maps));
    return BuildingDetailSchema.parse(buildingDetail(profile, context.catalog, applicability));
  });

  return server;
}
