// Arranque de la API del motor:
//
//   pnpm api        (http://127.0.0.1:3001; API_PORT y API_HOST lo cambian)
//
// Solo escucha en la propia máquina. En desarrollo, la web la usa a través del
// proxy de Vite; en el despliegue, WEB_DIST apunta a la web compilada y la API
// la sirve en su mismo puerto (D-117, #201).
// Abre una conexión por base (sri_real, sri_sim) la primera vez que se pide.
import { openDatabase, seriesStatus, type Database } from '@sri/collector';
import { listProfileIds, loadDiaries, loadProfile } from '@sri/shared';
import type { ApiDatabase } from '@sri/shared/api';
import { CollectorSource } from '../datasource/collector-source.ts';
import { loadSetupConfig } from '../window.ts';
import { createApiServer } from './server.ts';

const port = Number(process.env['API_PORT'] ?? 3001);
const host = process.env['API_HOST'] ?? '127.0.0.1';

const databases = new Map<ApiDatabase, Database>();
const databaseOf = (name: ApiDatabase): Database => {
  let database = databases.get(name);
  if (!database) {
    database = openDatabase(name);
    databases.set(name, database);
  }
  return database;
};

// Cada base se compara con su diario (D-109): se leen al arrancar.
const diaries = loadDiaries();

const server = createApiServer(
  {
    buildingIds: () => listProfileIds(),
    loadProfile,
    config: loadSetupConfig(),
    webRoot: process.env['WEB_DIST'],
    sources: {
      dataSource: (name) => new CollectorSource(databaseOf(name)),
      seriesStatus: (name, query) => seriesStatus(databaseOf(name), query),
      diary: (name) => diaries[name],
    },
  },
  { logger: true },
);
server.addHook('onClose', async () => {
  await Promise.all([...databases.values()].map((database) => database.end()));
});
await server.listen({ port, host });
