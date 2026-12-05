// Exportación para la memoria: CSV con separador «,», punto decimal y UTF-8, y
// los ficheros que lo acompañan (gráficas en SVG).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type CsvValue = string | number;

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n') + '\n';
}

export function writeCsv(
  directory: string,
  name: string,
  header: readonly string[],
  rows: readonly (readonly CsvValue[])[],
): void {
  writeExport(directory, name, toCsv(header, rows));
}

/** Un fichero de la exportación (CSV, SVG) en la carpeta indicada, que se crea si no existe. */
export function writeExport(directory: string, name: string, content: string): void {
  const base = fromLaunchDirectory(directory);
  mkdirSync(base, { recursive: true });
  writeFileSync(join(base, name), content, 'utf8');
}

/** `pnpm sri` corre dentro de packages/engine: una ruta relativa es la de donde se lanzó pnpm. */
export function fromLaunchDirectory(path: string): string {
  return resolve(process.env['INIT_CWD'] ?? process.cwd(), path);
}

function csvCell(value: CsvValue): string {
  const text = typeof value === 'number' ? String(Number(value.toFixed(6))) : value;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
