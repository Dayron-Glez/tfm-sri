// Gráfica de estabilidad de la campaña (D-98): por cada unidad de un servicio,
// el nivel esperado del diario (escalones) y el inferido semana a semana. Un
// «desconocido» va en su propia franja, con el punto hueco. SVG estático para la
// memoria, sin dependencias: la tabla con los mismos datos es comparacion-semanas.csv.
import { periodLabel, type ComparisonRow } from '../compare.ts';
import { place } from './applicability.ts';

const WIDTH = 720;
const MARGIN = { left: 96, right: 24 };
const PANEL = { height: 150, top: 44, bottom: 30 };
const HEADER = 64;
const COLORS = {
  expected: '#257de0',
  inferred: '#f47230',
  text: '#191919',
  muted: '#666666',
  grid: '#e5e5e5',
  surface: '#ffffff',
} as const;

interface Column {
  key: string;
  /** El inicio del periodo: lo que lo distingue. */
  periodFrom: string;
  period: string;
  week: number;
}

/** El SVG de un servicio; vacío si no tiene filas. */
export function stabilityChartSvg(rows: readonly ComparisonRow[], serviceId: string): string {
  const own = rows.filter((row) => row.serviceId === serviceId);
  if (own.length === 0) return '';
  const columns = weekColumns(own);
  const panels = [...new Set(own.map(panelKey))];
  const height = HEADER + panels.length * PANEL.height;
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const columnX = (index: number) => MARGIN.left + ((index + 0.5) * plotWidth) / columns.length;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="system-ui, sans-serif" role="img" aria-labelledby="title">`,
    `<title id="title">${escape(`Estabilidad de ${serviceId}: nivel esperado e inferido por semana`)}</title>`,
    `<rect width="${WIDTH}" height="${height}" fill="${COLORS.surface}"/>`,
    `<text x="${MARGIN.left}" y="24" font-size="15" font-weight="600" fill="${COLORS.text}">${escape(`${serviceId}: nivel esperado e inferido por semana`)}</text>`,
    legend(MARGIN.left, 46),
  ];

  panels.forEach((key, panelIndex) => {
    const panelRows = own.filter((row) => panelKey(row) === key);
    const first = panelRows[0];
    if (!first) return;
    const top = HEADER + panelIndex * PANEL.height;
    const levels = levelRange(panelRows);
    // Una franja por nivel y, debajo, la de «desconocido».
    const bands = levels.length + 1;
    const plotTop = top + PANEL.top;
    const plotHeight = PANEL.height - PANEL.top - PANEL.bottom;
    const bandY = (band: number) => plotTop + ((bands - 1 - band + 0.5) * plotHeight) / bands;
    const levelY = (level: number) => bandY(levels.indexOf(level) + 1);
    const unknownY = bandY(0);

    const title = `${place(first.unit.id)}${first.simulated ? ' · datos simulados' : ''}`;
    parts.push(
      `<text x="${MARGIN.left}" y="${top + 26}" font-size="13" font-weight="600" fill="${COLORS.text}">${escape(title)}</text>`,
    );
    for (const level of levels) {
      const y = levelY(level);
      parts.push(
        `<line x1="${MARGIN.left}" x2="${WIDTH - MARGIN.right}" y1="${y}" y2="${y}" stroke="${COLORS.grid}" stroke-width="1"/>`,
        `<text x="${MARGIN.left - 10}" y="${y + 4}" font-size="11" text-anchor="end" fill="${COLORS.muted}">nivel ${level}</text>`,
      );
    }
    parts.push(
      `<text x="${MARGIN.left - 10}" y="${unknownY + 4}" font-size="11" text-anchor="end" fill="${COLORS.muted}">desconocido</text>`,
    );
    // Separadores de periodo y etiquetas de semana.
    columns.forEach((column, index) => {
      const previous = columns[index - 1];
      if (previous && previous.periodFrom !== column.periodFrom) {
        const x = MARGIN.left + (index * plotWidth) / columns.length;
        parts.push(
          `<line x1="${x}" x2="${x}" y1="${plotTop - 6}" y2="${plotTop + plotHeight}" stroke="${COLORS.muted}" stroke-width="1" stroke-dasharray="3 3"/>`,
        );
      }
      parts.push(
        `<text x="${columnX(index)}" y="${plotTop + plotHeight + 16}" font-size="10" text-anchor="middle" fill="${COLORS.muted}">${escape(`${shortPeriod(column.period)} s${column.week}`)}</text>`,
      );
    });

    // Esperado: escalones de una semana a otra.
    const expected = columns
      .map((column, index) => ({ index, row: panelRows.find((row) => columnKey(row) === column.key) }))
      .filter((item): item is { index: number; row: ComparisonRow } => item.row !== undefined);
    const halfColumn = plotWidth / columns.length / 2;
    const path = expected
      .map(({ index, row }, position) => {
        const y = levelY(row.expected);
        const from = columnX(index) - halfColumn;
        const to = columnX(index) + halfColumn;
        // Una semana sin fila corta el escalón: el diario no fija nada ahí para la unidad.
        const continues = position > 0 && expected[position - 1]?.index === index - 1;
        return `${continues ? 'L' : 'M'}${from} ${y} L${to} ${y}`;
      })
      .join(' ');
    parts.push(`<path d="${path}" fill="none" stroke="${COLORS.expected}" stroke-width="2"/>`);

    // Inferido: un punto por semana; hueco si es «desconocido».
    for (const { index, row } of expected) {
      const known = typeof row.inferred === 'number';
      const y = typeof row.inferred === 'number' ? levelY(row.inferred) : unknownY;
      parts.push(
        `<circle cx="${columnX(index)}" cy="${y}" r="5" fill="${known ? COLORS.inferred : COLORS.surface}" stroke="${known ? COLORS.surface : COLORS.inferred}" stroke-width="2"><title>${escape(`${periodLabel(row.week.period)}, semana ${row.week.number}: esperado ${row.expected}, inferido ${row.inferred}`)}</title></circle>`,
      );
    }
  });
  parts.push('</svg>');
  return parts.join('\n') + '\n';
}

function legend(x: number, y: number): string {
  return [
    `<line x1="${x}" x2="${x + 24}" y1="${y - 4}" y2="${y - 4}" stroke="${COLORS.expected}" stroke-width="2"/>`,
    `<text x="${x + 30}" y="${y}" font-size="12" fill="${COLORS.text}">esperado (diario)</text>`,
    `<circle cx="${x + 160}" cy="${y - 4}" r="5" fill="${COLORS.inferred}"/>`,
    `<text x="${x + 172}" y="${y}" font-size="12" fill="${COLORS.text}">inferido</text>`,
    `<circle cx="${x + 250}" cy="${y - 4}" r="5" fill="${COLORS.surface}" stroke="${COLORS.inferred}" stroke-width="2"/>`,
    `<text x="${x + 262}" y="${y}" font-size="12" fill="${COLORS.text}">desconocido</text>`,
  ].join('\n');
}

/** Las semanas, en el orden de la campaña: por el inicio del periodo y el número de semana. */
function weekColumns(rows: readonly ComparisonRow[]): Column[] {
  const columns: Column[] = [];
  for (const row of rows) {
    const key = columnKey(row);
    if (!columns.some((column) => column.key === key)) {
      columns.push({
        key,
        periodFrom: row.week.period.from,
        period: periodLabel(row.week.period),
        week: row.week.number,
      });
    }
  }
  return columns.sort((first, second) => first.periodFrom.localeCompare(second.periodFrom) || first.week - second.week);
}

/** Los niveles del eje, de 0 al mayor que aparece. */
function levelRange(rows: readonly ComparisonRow[]): number[] {
  const values = rows.flatMap((row) => [row.expected, ...(typeof row.inferred === 'number' ? [row.inferred] : [])]);
  const highest = Math.max(0, ...values);
  return Array.from({ length: highest + 1 }, (_, level) => level);
}

// Por el periodo, no por su etiqueta: dos periodos pueden llamarse igual (un A-B-A).
const columnKey = (row: ComparisonRow) => `${row.week.period.from}|${row.week.number}`;
const panelKey = (row: ComparisonRow) => `${row.unit.id}|${row.simulated}`;

/** «Referencia» → «Ref.», «Escenario 1» → «Esc. 1»: cabe debajo de cada semana. */
function shortPeriod(label: string): string {
  return label.replace(/^Referencia/, 'Ref.').replace(/^Escenario/, 'Esc.');
}

function escape(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
