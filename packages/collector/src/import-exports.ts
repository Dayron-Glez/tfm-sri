// Importa exportaciones de FusionSolar (o de otra plataforma con mapa de
// ficheros) en las series de una instalación con respaldo por ficheros, solo
// donde faltó la fuente en directo (D-97). Acepta ficheros o carpetas (busca los
// .xlsx dentro). Escribe en la base de PGDATABASE, sri_real si no se indica.
//
//   pnpm import-exports -- --building seville-house --installation inverter "C:/…/Exportación FusionSolar"
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { readExportWorksheet } from '@sri/connectors';
import { isConnected, loadIngestSettings, loadMaps, loadProfile } from '@sri/shared';
import { currentDatabase, openDatabase } from './db.ts';
import { importExports, type ExportSheet } from './file-import.ts';
import { migrate } from './migrate.ts';

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  options: {
    building: { type: 'string', default: 'seville-house' },
    installation: { type: 'string' },
  },
  allowPositionals: true,
});
if (!options.installation || positionals.length === 0) {
  throw new Error('Uso: pnpm import-exports -- --installation <id> <fichero o carpeta>…');
}

const profile = loadProfile(options.building);
const maps = loadMaps();
const installation = profile.installations.find((item) => item.id === options.installation);
const map =
  installation &&
  isConnected(installation) &&
  installation.fileBackup &&
  maps.fileById.get(installation.fileBackup.map);
if (!map)
  throw new Error(`${options.installation}: no tiene respaldo por ficheros (fileBackup) en ${profile.building}`);

const files = positionals.flatMap(exportFiles);
if (files.length === 0) throw new Error('No hay ningún .xlsx en lo indicado');
const sheets: ExportSheet[] = [];
// La ruta, no solo el nombre: dos exportaciones del mismo día en carpetas distintas se llaman igual.
for (const file of files)
  sheets.push({ name: relative(process.cwd(), file), worksheet: await readExportWorksheet(map, file) });

// Lo importado es medido: va a la base real, nunca a la de simulación (D-11).
const database = openDatabase(process.env.PGDATABASE ?? 'sri_real');
try {
  if ((await currentDatabase(database)) === 'sri_sim' && installation.origin === 'measured') {
    throw new Error('Los datos medidos no se importan en sri_sim (D-11)');
  }
  // En un despliegue nuevo puede que aún no haya corrido la ingesta, que es quien creaba el esquema.
  await migrate(database);
  console.log(
    `[import] ${files.length} ficheros de ${map.id} → ${profile.building}/${options.installation} en ${await currentDatabase(database)}`,
  );
  const summary = await importExports(database, {
    profile,
    maps,
    settings: loadIngestSettings(),
    installationId: options.installation,
    sheets,
    importedAt: new Date().toISOString(),
  });
  const { missing, italic, invalid, rows } = summary.skips;
  console.log(
    `[import] ${summary.read} lecturas en los ficheros; ${summary.written} nuevas en huecos de la fuente en directo`,
  );
  console.log(
    `[import] saltadas: ${missing} sin dato, ${italic} complementarias, ${invalid} no numéricas, ${rows} filas de otro equipo o sin hora`,
  );
} finally {
  await database.end();
}

/** Un fichero `.xlsx`, o los de una carpeta y sus subcarpetas, en orden. */
function exportFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path)
    .sort()
    .flatMap((name) => {
      const child = join(path, name);
      if (statSync(child).isDirectory()) return exportFiles(child);
      return name.toLowerCase().endsWith('.xlsx') && !name.startsWith('~$') ? [child] : [];
    });
}
