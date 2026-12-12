// Lo que la sección Datos calcula del estado de la ingesta (PLAN §11, tablero
// «SecDatos»), sin dibujar nada: la salud de cada serie, las instalaciones con
// sus series, las cifras de la recogida, el estado por conector, el aviso de
// una fuente caída, los filtros y el orden de la tabla. Los nombres salen del
// perfil (placeNames): ninguna instalación ni conector está fijado aquí. Puro,
// con tests.
import type { Metric } from '@sri/shared';
import type { BuildingDetail, DataStatusResponse, SourceState } from '@sri/shared/api';
import {
  CONNECTOR_LABELS,
  INSTALLATION_TYPE_LABELS,
  METRIC_LABELS,
  SOURCE_STATE_LABELS,
  connectorLabel,
  formatClock,
  formatDuration,
  formatInstantDay,
  isSimulated,
} from '../format.ts';
import { isAllSimulated, listPhrase, ruleInstallations } from './building-view.ts';
import { placeName, type Place } from './places.ts';
import type { SortDirection } from './summary-view.ts';

type Series = DataStatusResponse['series'][number];

// ── Salud de una serie ──────────────────────────────────────────────────────

export type SeriesHealth = 'down' | 'empty' | 'gaps' | 'external' | 'ok';

/**
 * - `down`: su fuente está caída ahora (sin red, sin respuesta o por causa
 *   desconocida). Manda sobre todo lo demás: con la red caída, los huecos por
 *   corte de red no son «huecos ajenos» de los que ya se recuperó (D-111).
 * - `empty`: ningún dato en la ventana ni huecos ajenos que lo expliquen.
 * - `gaps`: huecos inesperados.
 * - `external`: solo huecos por cortes de red, de los que se recuperó a tiempo (D-70).
 */
export function seriesHealth(series: Pick<Series, 'sourceState' | 'samples' | 'gaps' | 'externalGaps'>): SeriesHealth {
  if (series.sourceState !== null && series.sourceState !== 'reading') return 'down';
  if (series.samples === 0 && series.externalGaps === 0) return 'empty';
  if (series.gaps > 0) return 'gaps';
  if (series.externalGaps > 0) return 'external';
  return 'ok';
}

/** De peor a mejor: el estado de una instalación es el peor de sus series. */
export const HEALTH_RANK: Record<SeriesHealth, number> = { down: 4, empty: 3, gaps: 2, external: 1, ok: 0 };

/** Con problemas: sin datos o con huecos inesperados. La señal débil es calidad del dato y no impide el cálculo. */
export const hasProblems = (health: SeriesHealth): boolean => HEALTH_RANK[health] >= HEALTH_RANK.gaps;

/** Por qué no lee una fuente caída. */
export type DownCause = Exclude<SourceState, 'reading'>;

const downCause = (state: SourceState | null): DownCause | null =>
  state === null || state === 'reading' ? null : state;

// ── Huecos y señal débil ────────────────────────────────────────────────────

export interface GapSummary {
  /** Ningún dato en toda la ventana. */
  noData: boolean;
  gaps: number;
  largestSeconds: number | null;
  /** Huecos por cortes de red ajenos al sistema (D-70). */
  external: number;
}

/** «toda la ventana», «1 · mayor 1 h 40 min», «2 por corte de red» o «ninguno». */
export function gapText(summary: GapSummary): string {
  if (summary.noData) return 'toda la ventana';
  const external = summary.external > 0 ? `${summary.external} por corte de red` : '';
  if (summary.gaps > 0) {
    const gaps = `${summary.gaps} · mayor ${formatDuration(summary.largestSeconds ?? 0)}`;
    return external === '' ? gaps : `${gaps} + ${external}`;
  }
  return external === '' ? 'ninguno' : external;
}

/** Solo Zigbee da la calidad del enlace (`linkquality`, D-13): en el resto, la señal débil no aplica. */
const LINK_QUALITY_CONNECTORS: ReadonlySet<string> = new Set(['mqtt-z2m']);

export const weakSignalApplies = (connector: string): boolean => LINK_QUALITY_CONNECTORS.has(connector);

// ── Estado en icono y texto ─────────────────────────────────────────────────

export type StatusTone = 'error' | 'warning' | 'muted';
export type StatusIcon = 'wifi-off' | 'unplug' | 'circle-x' | 'triangle-alert' | 'circle-check';

/** Un estado siempre con icono y palabra, nunca solo el color (criterio de #147). */
export interface StatusView {
  tone: StatusTone;
  icon: StatusIcon;
  label: string;
}

const CAUSE_ICONS: Record<DownCause, StatusIcon> = {
  'network-down': 'wifi-off',
  'device-down': 'unplug',
  'unknown-down': 'circle-x',
};

const CAUSE_SINCE: Record<DownCause, string> = {
  'network-down': 'sin red desde el',
  'device-down': 'no responde desde el',
  'unknown-down': 'sin datos desde el',
};

const causeStatus = (cause: DownCause): StatusView => ({
  tone: 'error',
  icon: CAUSE_ICONS[cause],
  label: SOURCE_STATE_LABELS[cause],
});

// ── Instalaciones y series ──────────────────────────────────────────────────

export interface SeriesRow {
  /** El id de su fila, para el aria-controls de la instalación. */
  domId: string;
  metric: Metric;
  label: string;
  samples: number;
  health: SeriesHealth;
  cause: DownCause | null;
  gaps: GapSummary;
  lastAt: string | null;
  weakSignal: number;
}

export interface InstallationRow {
  id: string;
  place: Place;
  /** El nombre sin la zona, para los avisos: «Inversor fotovoltaico». */
  name: string;
  connector: string;
  /** Sus datos son simulados (D-28). */
  simulated: boolean;
  series: SeriesRow[];
  /** La peor salud de sus series. */
  health: SeriesHealth;
  /** Cuántas de sus series tienen esa peor salud. */
  worstCount: number;
  cause: DownCause | null;
  /** Con el máximo de sus series: los huecos de un equipo salen en todas ellas. */
  gaps: GapSummary;
  /** El de su serie más atrasada, que es la que delata un equipo caído; null si alguna nunca dio datos. */
  lastAt: string | null;
  /** El más reciente de sus series: desde cuándo no llega nada. */
  newestAt: string | null;
  /** Con el máximo de sus series: una lectura Zigbee con mala señal marca todas sus métricas. */
  weakSignal: number;
}

const maxOf = (values: readonly number[]) => values.reduce((max, value) => Math.max(max, value), 0);

function seriesRow(series: Series, installation: string, index: number): SeriesRow {
  return {
    domId: `serie-${installation}-${index}`,
    metric: series.metric,
    label: METRIC_LABELS[series.metric],
    samples: series.samples,
    health: seriesHealth(series),
    cause: downCause(series.sourceState),
    gaps: {
      noData: series.samples === 0,
      gaps: series.gaps,
      largestSeconds: series.largestGapSeconds,
      external: series.externalGaps,
    },
    lastAt: series.lastAt,
    weakSignal: series.suspectSamples,
  };
}

const byTime = (left: string, right: string) => Date.parse(left) - Date.parse(right);

/** Una fila por instalación con series, en el orden de la API, y sus series debajo. */
export function installationRows(
  status: DataStatusResponse,
  detail: Pick<BuildingDetail, 'installations'>,
  places: ReadonlyMap<string, Place>,
): InstallationRow[] {
  const simulation = status.database === 'sri_sim';
  const groups = new Map<string, Series[]>();
  for (const series of status.series)
    groups.set(series.installation, [...(groups.get(series.installation) ?? []), series]);
  const profile = new Map(detail.installations.map((installation) => [installation.id, installation]));

  return [...groups].map(([id, items]) => {
    const series = items.map((item, index) => seriesRow(item, id, index));
    const health = series.reduce<SeriesHealth>(
      (worst, item) => (HEALTH_RANK[item.health] > HEALTH_RANK[worst] ? item.health : worst),
      'ok',
    );
    const times = series
      .map((item) => item.lastAt)
      .filter((at): at is string => at !== null)
      .sort(byTime);
    const installation = profile.get(id);
    const place = placeName(places, id);
    return {
      id,
      place,
      name: installation ? (installation.name ?? INSTALLATION_TYPE_LABELS[installation.type]) : place.label,
      connector: items[0]?.connector ?? '',
      simulated: items.some((item) => isSimulated(simulation, item.origin)),
      series,
      health,
      worstCount: series.filter((item) => item.health === health).length,
      cause: series.find((item) => item.cause !== null)?.cause ?? null,
      gaps: {
        noData: series.every((item) => item.samples === 0),
        gaps: maxOf(series.map((item) => item.gaps.gaps)),
        largestSeconds: series.some((item) => item.gaps.largestSeconds !== null)
          ? maxOf(series.map((item) => item.gaps.largestSeconds ?? 0))
          : null,
        external: maxOf(series.map((item) => item.gaps.external)),
      },
      lastAt: times.length < series.length ? null : (times[0] ?? null),
      newestAt: times.at(-1) ?? null,
      weakSignal: maxOf(series.map((item) => item.weakSignal)),
    };
  });
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** El estado de una instalación: la peor salud de sus series, con su causa o cuántas son. */
export function installationStatus(
  row: Pick<InstallationRow, 'health' | 'cause' | 'worstCount' | 'series'>,
): StatusView {
  const of = `${row.worstCount} de ${row.series.length}`;
  switch (row.health) {
    case 'down':
      return causeStatus(row.cause ?? 'unknown-down');
    case 'empty':
      return { tone: 'error', icon: 'circle-x', label: `${of} sin datos` };
    case 'gaps':
      return { tone: 'warning', icon: 'triangle-alert', label: `${of} con huecos` };
    case 'external':
      return { tone: 'muted', icon: 'wifi-off', label: 'cortes de red' };
    case 'ok':
      return { tone: 'muted', icon: 'circle-check', label: 'sin huecos' };
  }
}

/** El estado de una serie: sin datos, la causa de su fuente caída, con huecos… */
export function seriesStatus(series: Pick<SeriesRow, 'health' | 'cause' | 'samples'>): StatusView {
  switch (series.health) {
    case 'down':
      return series.samples === 0
        ? { tone: 'error', icon: 'circle-x', label: 'sin datos' }
        : causeStatus(series.cause ?? 'unknown-down');
    case 'empty':
      return { tone: 'error', icon: 'circle-x', label: 'sin datos' };
    case 'gaps':
      return { tone: 'warning', icon: 'triangle-alert', label: 'con huecos' };
    case 'external':
      return { tone: 'muted', icon: 'wifi-off', label: 'cortes de red' };
    case 'ok':
      return { tone: 'muted', icon: 'circle-check', label: 'sin huecos' };
  }
}

// ── Cifras de la recogida ───────────────────────────────────────────────────

export type DataKpiKey = 'with-data' | 'gaps' | 'weak-signal' | 'simulated';

export interface DataKpi {
  key: DataKpiKey;
  label: string;
  value: number;
  /** El total de series, si la cifra es una parte: «24 / 30». */
  of: number | null;
  foot: string;
}

/**
 * El nombre sin la planta, para una nota al pie que no debe crecer:
 * «Sensor ambiental · Despacho, planta 3» → «Sensor ambiental · Despacho».
 * La tabla sigue dando el nombre entero.
 */
export function shortPlaceLabel(label: string): string {
  const zoneStart = label.lastIndexOf(' · ');
  const comma = label.indexOf(',', zoneStart === -1 ? 0 : zoneStart);
  return comma === -1 ? label : label.slice(0, comma);
}

export function dataKpis(rows: readonly InstallationRow[], simulation: boolean): DataKpi[] {
  const series = rows.flatMap((row) => row.series);
  const total = series.length;
  const empty = rows.filter((row) => row.series.some((item) => item.samples === 0));
  const noData = series.filter((item) => item.samples === 0).length;
  const withGaps = rows.filter((row) => row.series.some((item) => item.health === 'gaps'));
  const simulatedRows = rows.filter((row) => row.simulated);
  const simulatedSeries = simulatedRows.reduce((sum, row) => sum + row.series.length, 0);

  const noDataFoot =
    noData === 0
      ? 'todas en las últimas 24 h'
      : empty.length <= 2
        ? `${noData} sin datos: ${listPhrase(empty.map((row) => row.place.label))}`
        : `${noData} sin datos, de ${empty.length} instalaciones`;
  // Como «sin datos»: con pocas instalaciones se nombran; con más, una lista no cabe en el pie.
  const worstGap = withGaps.reduce<InstallationRow | null>(
    (worst, row) => (worst && (worst.gaps.largestSeconds ?? 0) >= (row.gaps.largestSeconds ?? 0) ? worst : row),
    null,
  );
  const gapsFoot =
    withGaps.length === 0 || !worstGap
      ? 'ninguna'
      : withGaps.length <= 2
        ? withGaps
            .map((row) => {
              const largest = formatDuration(row.gaps.largestSeconds ?? 0);
              const gaps =
                row.gaps.gaps === 1 ? `1 hueco de ${largest}` : `${row.gaps.gaps} huecos, el mayor de ${largest}`;
              return `${shortPlaceLabel(row.place.label)}: ${gaps}`;
            })
            .join('; ')
        : `en ${withGaps.length} instalaciones; el mayor, ${formatDuration(worstGap.gaps.largestSeconds ?? 0)} en ${shortPlaceLabel(worstGap.place.label)}`;
  const simulatedFoot = simulation
    ? 'base de simulación: todo es simulado'
    : simulatedRows.length === 0
      ? 'ninguna: todo lo que llega es medido'
      : `de ${plural(simulatedRows.length, 'instalación virtual', 'instalaciones virtuales')}: fuera de la validación real`;

  return [
    { key: 'with-data', label: 'Series con datos', value: total - noData, of: total, foot: noDataFoot },
    {
      key: 'gaps',
      label: 'Series con huecos',
      value: series.filter((item) => item.health === 'gaps').length,
      of: total,
      foot: gapsFoot,
    },
    {
      key: 'weak-signal',
      label: 'Señal débil',
      // La suma de lo que dice cada fila, para que la cifra cuadre con la tabla.
      value: rows.reduce((sum, row) => sum + (weakSignalApplies(row.connector) ? row.weakSignal : 0), 0),
      of: null,
      foot: 'muestras Zigbee con linkquality bajo',
    },
    { key: 'simulated', label: 'Series simuladas', value: simulatedSeries, of: total, foot: simulatedFoot },
  ];
}

// ── Por conector ────────────────────────────────────────────────────────────

export interface ConnectorSummary {
  connector: string;
  label: string;
  total: number;
  withData: number;
  /** Series simuladas dentro de la base real; 0 en la de simulación, donde todo lo es. */
  simulated: number;
  status: StatusView;
}

const CONNECTOR_ORDER: readonly string[] = Object.keys(CONNECTOR_LABELS);
const connectorRank = (connector: string) => {
  const index = CONNECTOR_ORDER.indexOf(connector);
  return index === -1 ? CONNECTOR_ORDER.length : index;
};

/** Una fila por conector con series, en el orden de los protocolos; el estado, en icono y texto. */
export function connectorSummaries(
  rows: readonly InstallationRow[],
  simulation: boolean,
  timeZone: string,
): ConnectorSummary[] {
  const connectors = [...new Set(rows.map((row) => row.connector))].sort(
    (left, right) => connectorRank(left) - connectorRank(right) || left.localeCompare(right),
  );
  return connectors.map((connector) => {
    const own = rows.filter((row) => row.connector === connector);
    const series = own.flatMap((row) => row.series);
    const withData = series.filter((item) => item.samples > 0).length;
    const down = own.find((row) => row.health === 'down');
    let status: StatusView;
    if (down) {
      const cause = down.cause ?? 'unknown-down';
      status = {
        tone: 'error',
        icon: CAUSE_ICONS[cause],
        label:
          down.newestAt === null
            ? SOURCE_STATE_LABELS[cause]
            : `${CAUSE_SINCE[cause]} ${formatInstantDay(down.newestAt, timeZone)}`,
      };
    } else if (withData < series.length) {
      status = { tone: 'error', icon: 'circle-x', label: `${series.length - withData} sin datos` };
    } else {
      status = { tone: 'muted', icon: 'circle-check', label: 'todas con datos' };
    }
    return {
      connector,
      label: connectorLabel(connector),
      total: series.length,
      withData,
      simulated: simulation ? 0 : own.filter((row) => row.simulated).reduce((sum, row) => sum + row.series.length, 0),
      status,
    };
  });
}

// ── Aviso de fuente caída ───────────────────────────────────────────────────

export interface SourceAlert {
  /** El icono: la causa común o, si no la hay, «sin datos». */
  cause: DownCause | null;
  title: string;
  text: string;
  /** Sus huecos se pueden rellenar importando exportaciones (D-97); solo con una instalación caída. */
  backup: boolean;
}

const CAUSE_TEXTS: Record<DownCause, string> = {
  'network-down':
    'La red del equipo no está disponible. Es un corte ajeno al sistema: la ingesta retomará las lecturas sola cuando se recupere la red.',
  'device-down': 'Hay red, pero el equipo no responde a las lecturas.',
  'unknown-down': 'No se sabe la causa: la red del equipo no se ha visto desde que arrancó la ingesta.',
};

/** Las instalaciones sin datos o con su fuente caída, que son las que salen en el aviso. */
export const isDownRow = (row: Pick<InstallationRow, 'health'>): boolean =>
  row.health === 'down' || row.health === 'empty';

/**
 * Las reglas que se quedan sin los datos de una instalación: las que beben de
 * ella según dónde se ejecutan (la misma heurística que Edificio, D-106).
 */
function affectedServices(id: string, detail: BuildingDetail): string[] {
  return detail.services
    .filter((service) => service.state === 'rule')
    .filter((service) => ruleInstallations(service, detail).some((installation) => installation.id === id))
    .map((service) => service.serviceId);
}

function lastDataText(row: InstallationRow, timeZone: string): string {
  if (row.newestAt === null) return 'No ha enviado ningún dato.';
  // A la hora, como lo da la API (D-96): «entre las 02:00 y las 03:00», no al minuto.
  const next = new Date(Date.parse(row.newestAt) + 3_600_000).toISOString();
  return `Último dato: ${formatInstantDay(row.newestAt, timeZone)}, entre las ${formatClock(row.newestAt, timeZone)} y las ${formatClock(next, timeZone)}.`;
}

/** El aviso de arriba si alguna instalación está sin datos; null si todas leen. */
export function sourceAlert(
  rows: readonly InstallationRow[],
  detail: BuildingDetail,
  timeZone: string,
): SourceAlert | null {
  const down = rows.filter(isDownRow);
  const [row] = down;
  if (row === undefined) return null;
  if (down.length > 1) {
    const causes = new Set(down.map((item) => item.cause));
    const [cause] = causes;
    return {
      cause: causes.size === 1 ? (cause ?? null) : null,
      title: `${down.length} instalaciones sin datos`,
      text: `${listPhrase(down.map((item) => item.place.label))}.`,
      backup: false,
    };
  }
  const empty = row.series.filter((item) => item.samples === 0).length;
  const why =
    row.cause !== null
      ? CAUSE_TEXTS[row.cause]
      : empty === row.series.length
        ? row.series.length === 1
          ? 'Su serie no tiene datos en las últimas 24 h.'
          : `Sus ${row.series.length} series no tienen datos en las últimas 24 h.`
        : `${empty} de sus ${row.series.length} series no tienen datos en las últimas 24 h.`;
  const services = affectedServices(row.id, detail);
  const affects =
    services.length === 0
      ? ''
      : ` Afecta a ${listPhrase(services)}, que ${services.length === 1 ? 'se evalúa' : 'se evalúan'} con menos días.`;
  return {
    cause: row.cause,
    title:
      row.newestAt === null
        ? `${row.name}: sin ningún dato`
        : `${row.name}: sin datos desde el ${formatInstantDay(row.newestAt, timeZone)}`,
    text: `${why} ${lastDataText(row, timeZone)}${affects}`,
    backup: detail.installations.some((installation) => installation.id === row.id && installation.fileBackup),
  };
}

// ── Filtros, búsqueda y orden ───────────────────────────────────────────────

export const ROW_FILTERS = ['all', 'problems', 'simulated'] as const;
export type RowFilter = (typeof ROW_FILTERS)[number];

const matchesFilter = (row: InstallationRow, filter: RowFilter) =>
  filter === 'all' || (filter === 'problems' && hasProblems(row.health)) || (filter === 'simulated' && row.simulated);

export function rowFilterCounts(rows: readonly InstallationRow[]): Record<RowFilter, number> {
  return Object.fromEntries(
    ROW_FILTERS.map((filter) => [filter, rows.filter((row) => matchesFilter(row, filter)).length]),
  ) as Record<RowFilter, number>;
}

/** Los chips que filtran algo: «Todas» y los que dejan alguna fila pero no todas. */
export function visibleFilters(counts: Record<RowFilter, number>): RowFilter[] {
  return ROW_FILTERS.filter((filter) => filter === 'all' || (counts[filter] > 0 && counts[filter] < counts.all));
}

/** Sin mayúsculas ni tildes: «senal» encuentra «Señal». */
const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Por filtro y por nombre, id, métrica o clave de sus series. */
export function filterRows(rows: readonly InstallationRow[], filter: RowFilter, query: string): InstallationRow[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (!matchesFilter(row, filter)) return false;
    const text = normalize(
      [
        row.place.label,
        row.id,
        connectorLabel(row.connector),
        ...row.series.flatMap((item) => [item.label, item.metric]),
      ].join(' '),
    );
    return words.every((word) => text.includes(word));
  });
}

export type RowSortKey = 'name' | 'status' | 'last';

const byName = (left: InstallationRow, right: InstallationRow): number =>
  left.place.label.localeCompare(right.place.label, 'es');

const sortValue = (row: InstallationRow, key: Exclude<RowSortKey, 'name'>): number => {
  switch (key) {
    case 'status':
      return HEALTH_RANK[row.health];
    case 'last':
      // Sin ningún dato es lo más antiguo.
      return row.lastAt === null ? Number.NEGATIVE_INFINITY : Date.parse(row.lastAt);
  }
};

/** Por nombre, estado o último dato; a igual valor, por nombre. */
export function sortRows(
  rows: readonly InstallationRow[],
  key: RowSortKey,
  direction: SortDirection,
): InstallationRow[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    // Los nombres, con la colación española: «Lámpara» va antes que «Lavadora».
    if (key === 'name') return byName(left, right) * sign;
    const a = sortValue(left, key);
    const b = sortValue(right, key);
    const order = a < b ? -1 : a > b ? 1 : 0;
    return order * sign || byName(left, right);
  });
}

// ── Pie y vacíos ────────────────────────────────────────────────────────────

/**
 * Las instalaciones del perfil que no dan series, para el pie de la tabla:
 * «3 más sin series: 2 declarativas y 1 virtual sin adaptador». Vacío si no hay.
 */
export function withoutSeriesText(
  detail: Pick<BuildingDetail, 'installations'>,
  rows: readonly Pick<InstallationRow, 'id'>[],
): string {
  const withSeries = new Set(rows.map((row) => row.id));
  const rest = detail.installations.filter((installation) => !withSeries.has(installation.id));
  if (rest.length === 0) return '';
  const declarative = rest.filter((installation) => installation.declarative).length;
  const virtual = rest.filter(
    (installation) => !installation.declarative && !installation.connected && installation.origin === 'simulated',
  ).length;
  const other = rest.length - declarative - virtual;
  const parts = [
    declarative > 0 ? plural(declarative, 'declarativa', 'declarativas') : '',
    virtual > 0 ? plural(virtual, 'virtual sin adaptador', 'virtuales sin adaptador') : '',
    other > 0 ? plural(other, 'sin adaptador', 'sin adaptador') : '',
  ].filter(Boolean);
  return `${rest.length} más sin series: ${listPhrase(parts)}`;
}

/**
 * Cuándo la sección no tiene nada que enseñar:
 * - `no-series`: ninguna instalación da series.
 * - `real-has-none`: un edificio todo simulado mirado en la base real, donde nunca escribe (D-11).
 * - `outside-window`: en la de simulación, ninguna serie tiene datos en las
 *   últimas 24 h (el backfill escribe días pasados).
 * Una casa real sin ningún dato no es un vacío: se ve entera, con su aviso.
 */
export type DataEmptyKind = 'no-series' | 'real-has-none' | 'outside-window';

export function dataEmptyKind(
  status: Pick<DataStatusResponse, 'database' | 'series'>,
  detail: BuildingDetail,
): DataEmptyKind | null {
  if (status.series.length === 0) return 'no-series';
  if (status.series.some((series) => series.samples > 0)) return null;
  if (status.database === 'sri_sim') return 'outside-window';
  return isAllSimulated(detail) ? 'real-has-none' : null;
}
