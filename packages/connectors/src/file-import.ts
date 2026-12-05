// Exportaciones de una plataforma (FusionSolar) → lecturas canónicas, con el
// mapa de ficheros (D-97). Una hoja por equipo y una fila por intervalo, en la
// hora local del edificio. No se inventa nada: las celdas sin dato, las de otro
// tipo y las complementarias (en cursiva) se cuentan y se saltan.
import ExcelJS from 'exceljs';
import { localDateTime, type ConnectedInstallation, type FileMap, type Metric, type Reading } from '@sri/shared';
import { canonicalReading, type RawMessage } from './connector.ts';

/** Un valor de una métrica en un instante, ya en unidades canónicas. */
export interface ExportValue {
  /** ISO UTC */
  ts: string;
  metric: Metric;
  value: number;
  /** El mensaje crudo de su fila (`fichero#fila`). */
  source: string;
}

export interface ExportSkips {
  /** Celdas con uno de los textos sin dato del mapa («N/A», «-»). */
  missing: number;
  /** Celdas complementarias, solo de referencia. */
  italic: number;
  /** Celdas que no son un número ni un texto sin dato. */
  invalid: number;
  /** Filas de un equipo que el mapa no conoce, o sin hora. */
  rows: number;
}

/** La hoja de una exportación, tal como la da ExcelJS. */
export type ExportWorksheet = ExcelJS.Worksheet;

/** El mensaje crudo de una fila: todas sus celdas, con el instante (ISO UTC) ya convertido. */
export interface ExportRowPayload {
  instant: string;
  cells: Record<string, unknown>;
}

export interface ParsedExport {
  values: ExportValue[];
  raw: RawMessage[];
  skips: ExportSkips;
}

export interface ParseExportInput {
  map: FileMap;
  worksheet: ExportWorksheet;
  timeZone: string;
  /** Nombre del fichero, para los mensajes crudos. */
  sourceName: string;
  /** ISO UTC de la importación. */
  importedAt: string;
}

/** Lee la hoja del mapa de un fichero `.xlsx`. */
export async function readExportWorksheet(map: FileMap, path: string): Promise<ExportWorksheet> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  const worksheet = workbook.getWorksheet(map.sheet);
  if (!worksheet) throw new Error(`${path}: no tiene la hoja «${map.sheet}»`);
  return worksheet;
}

export function parseExportSheet(input: ParseExportInput): ParsedExport {
  const { map, worksheet } = input;
  const headers = new Map<string, number>();
  worksheet.getRow(map.headerRow).eachCell((cell, column) => {
    if (typeof cell.value === 'string') headers.set(cell.value.trim(), column);
  });
  const columnOf = (header: string) => {
    const column = headers.get(header);
    if (column === undefined) throw new Error(`${input.sourceName}: falta la columna «${header}»`);
    return column;
  };
  const timeColumn = columnOf(map.timeColumn);
  const deviceColumn = columnOf(map.deviceColumn);
  const devices = map.devices.map((device) => ({ ...device, pattern: new RegExp(device.match) }));
  // Al atrasar el reloj, la hora repetida llega dos veces: la segunda vez es la segunda.
  const seenInstants = new Set<string>();
  const missing = new Set(map.missingValues);

  const values: ExportValue[] = [];
  const raw: RawMessage[] = [];
  const skips: ExportSkips = { missing: 0, italic: 0, invalid: 0, rows: 0 };
  for (let rowNumber = map.headerRow + 1; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    if (!row.hasValues) continue;
    const deviceName = cellText(row.getCell(deviceColumn).value);
    const device = devices.find((candidate) => deviceName !== null && candidate.pattern.test(deviceName));
    const ts = device ? instantOf(row.getCell(timeColumn).value, input.timeZone, `${device.id}|`, seenInstants) : null;
    if (!device || ts === null) {
      skips.rows++;
      continue;
    }
    const cells: Record<string, unknown> = {};
    for (const [header, column] of headers) cells[header] = jsonValue(row.getCell(column).value);
    const payload: ExportRowPayload = { instant: ts, cells };
    const source = `${input.sourceName}#${rowNumber}`;
    raw.push({
      receivedAt: input.importedAt,
      connector: 'file-import',
      source,
      payload,
    });

    for (const column of device.columns) {
      const cell = row.getCell(columnOf(column.header));
      if (map.skipItalic && cell.font?.italic) {
        skips.italic++;
      } else if (typeof cell.value === 'number' && Number.isFinite(cell.value)) {
        values.push({ ts, metric: column.metric, value: cell.value * column.factor * column.sign, source });
      } else if (typeof cell.value === 'string' && missing.has(cell.value.trim())) {
        skips.missing++;
      } else {
        skips.invalid++;
      }
    }
  }
  return { values, raw, skips };
}

export interface FileImportTranslationInput {
  building: string;
  installation: ConnectedInstallation;
  map: FileMap;
  /** Los valores de todos los ficheros de la instalación: las derivadas cruzan equipos (inversor y medidor). */
  values: readonly ExportValue[];
}

/** Valores de las exportaciones → lecturas canónicas, con las métricas derivadas de cada instante. */
export function fileImportReadings(input: FileImportTranslationInput): Reading[] {
  const byTime = new Map<string, Map<Metric, number>>();
  for (const { ts, metric, value } of input.values) {
    let metrics = byTime.get(ts);
    if (!metrics) byTime.set(ts, (metrics = new Map()));
    metrics.set(metric, value);
  }
  const readings: Reading[] = [];
  for (const [ts, metrics] of [...byTime].sort(([first], [second]) => first.localeCompare(second))) {
    for (const derived of input.map.derived) {
      const parts = derived.sumOf.map((metric) => metrics.get(metric));
      if (parts.every((part): part is number => part !== undefined)) {
        metrics.set(
          derived.metric,
          parts.reduce((sum, part) => sum + part, 0),
        );
      }
    }
    for (const [metric, value] of metrics) {
      readings.push(canonicalReading(input.building, input.installation, metric, value, ts));
    }
  }
  return readings;
}

function cellText(value: ExcelJS.CellValue): string | null {
  return typeof value === 'string' ? value.trim() : null;
}

/**
 * La hora local del fichero → ISO UTC. Viene como texto («2026-11-09 13:05:00»)
 * o como fecha de Excel, que ExcelJS da con la hora del reloj escrita en UTC.
 * Si el mismo equipo (`scope`) ya tuvo esa hora, es la segunda de la hora que
 * se repite al atrasar el reloj.
 */
function instantOf(value: ExcelJS.CellValue, timeZone: string, scope: string, seen: Set<string>): string | null {
  const local =
    typeof value === 'string'
      ? value.trim()
      : value instanceof Date && !Number.isNaN(value.getTime())
        ? value.toISOString().slice(0, 19)
        : null;
  if (local === null) return null;
  try {
    const first = new Date(localDateTime(local, timeZone)).toISOString();
    if (!seen.has(scope + first)) {
      seen.add(scope + first);
      return first;
    }
    return new Date(localDateTime(local, timeZone, 'second')).toISOString();
  } catch {
    return null;
  }
}

function jsonValue(value: ExcelJS.CellValue): unknown {
  return value instanceof Date ? value.toISOString() : (value ?? null);
}
