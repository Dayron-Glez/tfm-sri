// Exportación en CSV para la memoria: separador «,», punto decimal y UTF-8.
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
  // `pnpm sri` corre dentro de packages/engine: una ruta relativa es la de donde se lanzó pnpm.
  const base = resolve(process.env['INIT_CWD'] ?? process.cwd(), directory);
  mkdirSync(base, { recursive: true });
  writeFileSync(join(base, name), toCsv(header, rows), 'utf8');
}

function csvCell(value: CsvValue): string {
  const text = typeof value === 'number' ? String(Number(value.toFixed(6))) : value;
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
