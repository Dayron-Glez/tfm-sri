// Arranque de la API del motor:
//
//   pnpm api        (http://127.0.0.1:3001; API_PORT y API_HOST lo cambian)
//
// Solo escucha en la propia máquina: la web la usa a través del proxy de Vite.
import { listProfileIds, loadCatalog, loadMaps, loadProfile } from '@sri/shared';
import { createApiServer } from './server.ts';

const port = Number(process.env['API_PORT'] ?? 3001);
const host = process.env['API_HOST'] ?? '127.0.0.1';

const server = createApiServer(
  { buildingIds: () => listProfileIds(), loadProfile, catalog: loadCatalog(), maps: loadMaps() },
  { logger: true },
);
await server.listen({ port, host });
