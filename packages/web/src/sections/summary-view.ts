// Lo que el resumen calcula de la estimación (PLAN §11), sin dibujar nada: la
// escala de clases, las partes de la cobertura, las filas de la tabla de
// unidades con su filtro y su orden, y lo que hay que saber. Puro, con tests.
import type { Confidence, DataOriginView, EstimateResponse } from '@sri/shared/api';
import { placeName, type Place } from './places.ts';

// ── Clases del SRI ──────────────────────────────────────────────────────────

export interface SriClassStep {
  /** Su puesto en la escala, desde 1. */
  position: number;
  min: number;
  max: number;
  /** Para leer: «menos del 20 %», «del 20 al 35 %», «más del 90 %». */
  name: string;
  current: boolean;
}

/**
 * Las clases del catálogo (de menor a mayor) y en cuál cae la estimación. La
 * última incluye su máximo, como en el motor.
 */
export function sriClassScale(classes: EstimateResponse['sriClasses'], total: number | null): SriClassStep[] {
  const sorted = [...classes].sort((a, b) => a.min - b.min);
  const lowest = sorted[0]?.min;
  const top = sorted.at(-1)?.max;
  return sorted.map((sriClass, index) => {
    const first = sriClass.min === lowest;
    const last = sriClass.max === top;
    return {
      position: index + 1,
      min: sriClass.min,
      max: sriClass.max,
      name: first
        ? `menos del ${sriClass.max} %`
        : last
          ? `más del ${sriClass.min} %`
          : `del ${sriClass.min} al ${sriClass.max} %`,
      current: total !== null && total >= sriClass.min && (total < sriClass.max || (last && total === sriClass.max)),
    };
  });
}

const ORDINALS = [
  'primera',
  'segunda',
  'tercera',
  'cuarta',
  'quinta',
  'sexta',
  'séptima',
  'octava',
  'novena',
  'décima',
];

/**
 * La línea que lee la cifra bajo el medidor: en qué clase cae y de qué sale.
 * Sin unidades que juzguen, la cifra sale solo de lo declarado y lo dice.
 */
export function estimateLead(
  steps: readonly SriClassStep[],
  { databaseIsSimulation, onlyDeclared }: { databaseIsSimulation: boolean; onlyDeclared: boolean },
): string {
  const current = steps.find((step) => step.current);
  if (!current) return 'Nada puntúa: este periodo no tiene clase del SRI.';
  if (onlyDeclared) {
    return 'Sin mediciones que juzguen, la cifra sale solo de lo declarado: no dice nada de cómo funciona el edificio.';
  }
  const ordinal = ORDINALS[current.position - 1] ?? `${current.position}.ª`;
  const source = databaseIsSimulation ? 'los datos simulados' : 'los datos de la ventana';
  return `Con ${source} y lo declarado, el edificio está en la ${ordinal} de las ${steps.length} clases del SRI.`;
}

export interface GaugeSegment extends SriClassStep {
  /**
   * Dónde empieza y acaba el trazo del tramo en la escala de 0 a 100, ya sin
   * el hueco ni el remate redondo.
   */
  start: number;
  end: number;
  /** Hasta dónde llega el trazo relleno; null si la estimación no llega al tramo. */
  filledEnd: number | null;
}

/**
 * Los tramos del medidor: uno por clase, separados por `gap` puntos de la
 * escala. Con extremos redondeados, el remate sobresale `cap` puntos (medio
 * grosor) por cada lado: el trazo se acorta eso para que el hueco entre clases
 * se vea igual y el arco siga yendo de 0 a 100. El relleno llega hasta la
 * cifra; las clases superadas van enteras.
 */
export function gaugeSegments(
  steps: readonly SriClassStep[],
  total: number | null,
  gap: number,
  cap: number,
): GaugeSegment[] {
  const lastIndex = steps.length - 1;
  return steps.map((step, index) => {
    const outerStart = step.min + (index > 0 ? gap / 2 : 0);
    const outerEnd = step.max - (index < lastIndex ? gap / 2 : 0);
    const start = outerStart + cap;
    const end = Math.max(start, outerEnd - cap);
    const filledEnd = total !== null && total > outerStart ? Math.min(end, Math.max(start, total - cap)) : null;
    return { ...step, start, end, filledEnd };
  });
}

// ── Cobertura ───────────────────────────────────────────────────────────────

export type CoverageKey = keyof Omit<EstimateResponse['coverage'], 'simulated'>;

export interface CoveragePart {
  key: CoverageKey;
  count: number;
  label: string;
  /** El nombre en la leyenda y en la tabla: «Ausentes (puntúan 0)». */
  legend: string;
  description: string;
  /** Los que entran en la estimación. */
  scores: boolean;
}

const COVERAGE_PARTS: readonly Omit<CoveragePart, 'count'>[] = [
  {
    key: 'inferred',
    label: 'inferidos con datos',
    legend: 'Inferidos con datos',
    description: 'Una regla los evalúa con las series de la ventana.',
    scores: true,
  },
  {
    key: 'declared',
    label: 'declarados',
    legend: 'Declarados',
    description: 'Nivel del cuestionario: no hay datos para inferirlo.',
    scores: true,
  },
  {
    key: 'absentScoredZero',
    label: 'ausentes',
    legend: 'Ausentes (puntúan 0)',
    description: 'No están en el edificio pero deberían: cuentan con nivel 0.',
    scores: true,
  },
  {
    key: 'notEvaluable',
    label: 'no evaluables',
    legend: 'No evaluables',
    description: 'Sin regla, sin datos o «desconocido»: no puntúan.',
    scores: false,
  },
  {
    key: 'excluded',
    label: 'fuera por el triaje',
    legend: 'Fuera por el triaje',
    description: 'No aplican al edificio según el método oficial.',
    scores: false,
  },
];

/** Las partes de los servicios del catálogo, en un orden fijo; las vacías también, para la leyenda. */
export function coverageParts(coverage: EstimateResponse['coverage']): CoveragePart[] {
  return COVERAGE_PARTS.map((part) => ({ ...part, count: coverage[part.key].length }));
}

export interface CoverageGroup {
  /** Si entra en la estimación. */
  scores: boolean;
  label: string;
  count: number;
  /** Sus partes con algún servicio, en el orden de la barra. */
  parts: CoveragePart[];
}

/**
 * La barra de la cobertura en dos grupos, cada uno con su llave: lo que puntúa
 * y lo que no. Un grupo sin servicios no se dibuja.
 */
export function coverageGroups(parts: readonly CoveragePart[]): CoverageGroup[] {
  return [true, false]
    .map((scores) => {
      const members = parts.filter((part) => part.scores === scores);
      return {
        scores,
        label: scores ? 'Puntúan' : 'No puntúan',
        count: members.reduce((sum, part) => sum + part.count, 0),
        parts: members.filter((part) => part.count > 0),
      };
    })
    .filter((group) => group.count > 0);
}

export interface SimulatedNote {
  text: string;
  serviceIds: readonly string[];
}

/**
 * La nota de los servicios inferidos que usan datos simulados (D-28), con sus
 * ids; null si ninguno los usa.
 */
export function simulatedNote(
  coverage: Pick<EstimateResponse['coverage'], 'inferred' | 'simulated'>,
  databaseIsSimulation: boolean,
): SimulatedNote | null {
  const count = coverage.simulated.length;
  if (count === 0) return null;
  const text = databaseIsSimulation
    ? 'Base de simulación: todos los servicios inferidos son simulados'
    : `${count} de los ${coverage.inferred.length} servicios inferidos ${count === 1 ? 'usa' : 'usan'} datos simulados`;
  return { text, serviceIds: coverage.simulated };
}

// ── Unidades evaluadas con regla ────────────────────────────────────────────

export interface UnitRow {
  /** «MC-3|bathroom_f2_heater»: la fila y su evidencia. */
  key: string;
  serviceId: string;
  /** El nombre oficial, largo: el título de la evidencia. */
  serviceName: string;
  /** El nombre corto del catálogo, para las listas: «Horario de la climatización» (D-108). */
  serviceShortName: string;
  domainName: string;
  unitId: string;
  place: Place;
  /** De dónde salen de verdad sus datos, con lo que dice su insignia: ver `unitDataOrigin`. */
  dataOrigin: DataOriginView;
  /** Lleva la etiqueta «simulado»: base de simulación, unidad virtual o serie simulada. */
  simulated: boolean;
  /** null = «desconocido»: la regla no llega a juzgar. */
  level: number | null;
  maxLevel: number;
  confidence: Confidence;
  agreement: number;
}

/**
 * El origen que enseña una unidad (D-28): todo simulado en la base de
 * simulación o si la unidad lo es; mixto si lo es o si, aun siendo medida, la
 * regla ha usado alguna serie simulada. Nunca «medido» con datos simulados.
 */
export function unitDataOrigin(
  databaseIsSimulation: boolean,
  unitOrigin: DataOriginView,
  usesSimulatedData: boolean,
): DataOriginView {
  if (databaseIsSimulation || unitOrigin === 'simulated') return 'simulated';
  if (unitOrigin === 'mixed' || usesSimulatedData) return 'mixed';
  return 'measured';
}

export function unitRows(
  estimate: Pick<EstimateResponse, 'results' | 'services' | 'simulation'>,
  places: ReadonlyMap<string, Place>,
  domainNames: ReadonlyMap<string, string>,
): UnitRow[] {
  const services = new Map(estimate.services.map((service) => [service.serviceId, service]));
  return estimate.results.map((result) => {
    const service = services.get(result.serviceId);
    const dataOrigin = unitDataOrigin(estimate.simulation, result.unit.origin, result.usesSimulatedData);
    return {
      key: `${result.serviceId}|${result.unit.id}`,
      serviceId: result.serviceId,
      serviceName: service?.name ?? result.serviceId,
      serviceShortName: service?.shortName ?? result.serviceId,
      domainName: service ? (domainNames.get(service.domain) ?? service.domain) : '',
      unitId: result.unit.id,
      place: placeName(places, result.unit.id),
      dataOrigin,
      simulated: dataOrigin !== 'measured',
      level: typeof result.level === 'number' ? result.level : null,
      maxLevel: service?.maxLevel ?? 0,
      confidence: result.confidence,
      agreement: result.agreement,
    };
  });
}

/**
 * Hay estimación pero ninguna unidad con regla tiene nivel (o no hay ninguna):
 * la cifra sale solo de lo declarado y no dice nada de cómo funciona el edificio.
 */
export function onlyDeclared(total: number | null, rows: readonly Pick<UnitRow, 'level'>[]): boolean {
  return total !== null && rows.every((row) => row.level === null);
}

export const UNIT_FILTERS = ['all', 'known', 'unknown', 'simulated'] as const;
export type UnitFilter = (typeof UNIT_FILTERS)[number];

const matchesFilter = (row: UnitRow, filter: UnitFilter) =>
  filter === 'all' ||
  (filter === 'known' && row.level !== null) ||
  (filter === 'unknown' && row.level === null) ||
  (filter === 'simulated' && row.simulated);

/** Sin mayúsculas ni tildes: «salon» encuentra «Salón». */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

export function filterUnits(rows: readonly UnitRow[], filter: UnitFilter, query: string): UnitRow[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (!matchesFilter(row, filter)) return false;
    const text = normalize(
      [row.serviceId, row.serviceShortName, row.serviceName, row.domainName, row.place.label, row.unitId].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
}

export function unitFilterCounts(rows: readonly UnitRow[]): Record<UnitFilter, number> {
  return Object.fromEntries(
    UNIT_FILTERS.map((filter) => [filter, rows.filter((row) => matchesFilter(row, filter)).length]),
  ) as Record<UnitFilter, number>;
}

export const UNIT_SORT_KEYS = ['service', 'place', 'level', 'confidence', 'agreement'] as const;
export type UnitSortKey = (typeof UNIT_SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

const CONFIDENCE_ORDER: Record<Confidence, number> = { baja: 0, media: 1, alta: 2 };

/** Las columnas que una unidad «desconocida» no tiene: en la tabla salen con «—». */
const NEEDS_LEVEL: ReadonlySet<UnitSortKey> = new Set(['level', 'confidence', 'agreement']);

/**
 * Orden estable por una columna. Al ordenar por nivel, confianza o acuerdo,
 * «desconocido» va siempre al final, en los dos sentidos: no es un nivel más
 * bajo que 0 y no tiene confianza ni acuerdo que comparar.
 */
export function sortUnits(rows: readonly UnitRow[], key: UnitSortKey, direction: SortDirection): UnitRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  const compare = (a: UnitRow, b: UnitRow): number => {
    switch (key) {
      case 'service':
        return a.serviceId.localeCompare(b.serviceId, 'es') || a.place.label.localeCompare(b.place.label, 'es');
      case 'place':
        return a.place.label.localeCompare(b.place.label, 'es');
      case 'level':
        return (a.level ?? 0) - (b.level ?? 0);
      case 'confidence':
        return CONFIDENCE_ORDER[a.confidence] - CONFIDENCE_ORDER[b.confidence];
      case 'agreement':
        return a.agreement - b.agreement;
    }
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      if (NEEDS_LEVEL.has(key) && (a.row.level === null) !== (b.row.level === null)) {
        return a.row.level === null ? 1 : -1;
      }
      return sign * compare(a.row, b.row) || a.index - b.index;
    })
    .map(({ row }) => row);
}

// ── Detalles a tener en cuenta ──────────────────────────────────────────────

export interface Insight {
  kind: 'best' | 'unknown' | 'simulated';
  title: string;
  text: string;
  /**
   * Las unidades que abre, en el orden de la tabla. Todas las notas abren el
   * panel de evidencia; con varias, se recorren desde él.
   */
  keys: string[];
}

/** Las claves de las unidades del filtro, en el orden inicial de la tabla. */
const keysOf = (rows: readonly UnitRow[], filter: UnitFilter) =>
  sortUnits(filterUnits(rows, filter, ''), 'level', 'desc').map((row) => row.key);

const list = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;

const COUNT_WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'];

/** «MC-3 (dos), DE-2 y L-1a (dos)»: cada servicio una vez, con cuántas unidades si son varias. */
function servicesWithCounts(rows: readonly UnitRow[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.serviceId, (counts.get(row.serviceId) ?? 0) + 1);
  return list(
    [...counts].map(([serviceId, count]) =>
      count === 1 ? serviceId : `${serviceId} (${COUNT_WORDS[count] ?? count})`,
    ),
  );
}

/**
 * Unas pocas notas sacadas de los datos, nunca escritas a mano para un
 * edificio. En la base de simulación, lo primero es que todo es simulado.
 */
export function summaryInsights(rows: readonly UnitRow[], databaseIsSimulation: boolean): Insight[] {
  const insights: Insight[] = [];
  // En la base real, lo simulado ya lo dice la nota bajo la cobertura.
  if (databaseIsSimulation) {
    insights.push({
      kind: 'simulated',
      title: 'Todo en esta base es simulado',
      text: 'Sirve para enseñar el método completo; no entra en la validación con datos reales.',
      keys: keysOf(rows, 'simulated'),
    });
  }
  const known = rows.filter((row) => row.level !== null && row.maxLevel > 0);
  const best = [...known].sort((a, b) => b.level! / b.maxLevel - a.level! / a.maxLevel)[0];
  if (best && best.level! > 0) {
    insights.push({
      kind: 'best',
      title: `${best.serviceId} alcanza el nivel ${best.level} de ${best.maxLevel}`,
      text: `${best.serviceShortName}, en ${best.place.label}.${best.simulated ? ' Usa datos simulados.' : ''}`,
      keys: [best.key],
    });
  }
  const unknown = rows.filter((row) => row.level === null);
  if (unknown.length > 0) {
    insights.push({
      kind: 'unknown',
      title: `${unknown.length} ${unknown.length === 1 ? 'unidad queda' : 'unidades quedan'} sin juzgar`,
      text: `${servicesWithCounts(unknown)}: faltan eventos o datos para que la regla decida.`,
      keys: keysOf(rows, 'unknown'),
    });
  }
  return insights;
}
