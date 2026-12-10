// Datos (PLAN §11, tablero «SecDatos» del lienzo): el estado de la ingesta de
// las últimas 24 h. Arriba, el aviso de una fuente caída, solo si la hay;
// después, la recogida (cifras y una fila por conector) y la tabla de
// instalaciones, que se despliegan en sus series. Lo sano va en neutros: el
// rojo es «sin datos», el ámbar «con huecos» o «señal débil» y el violeta lo
// simulado, y cada estado lleva icono y texto (#147).
import type { BuildingDetail, DataStatusResponse } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRightIcon,
  CircleCheckIcon,
  CircleXIcon,
  DatabaseIcon,
  FlaskConicalIcon,
  ListChecksIcon,
  ListFilterIcon,
  SearchIcon,
  ShieldCheckIcon,
  TriangleAlertIcon,
  UnplugIcon,
  WifiOffIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useMemo, useRef, useState, type Ref } from 'react';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, dataStatusQuery } from '../api/queries.ts';
import { InfoTip } from '../components/sri/info-tip.tsx';
import { CARD_TITLE, CardHeading } from '../components/sri/card-heading.tsx';
import { FilterChip } from '../components/sri/filter-chip.tsx';
import { PlaceIcon } from '../components/sri/place-icon.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { SimulatedBadge } from '../components/sri/simulated-badge.tsx';
import { StateView } from '../components/sri/state-view.tsx';
import { SortButton } from '../components/sri/units-table.tsx';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { Collapsible, CollapsibleTrigger } from '../components/ui/collapsible.tsx';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '../components/ui/input-group.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { Table, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx';
import { cn } from 'cn';
import { FOCUS_TARGET, revealAndFocus } from '../lib/focus.ts';
import { connectorLabel, formatDayTime, formatNumber, formatSince } from '../format.ts';
import {
  connectorSummaries,
  dataEmptyKind,
  dataKpis,
  filterRows,
  gapText,
  hasProblems,
  installationRows,
  installationStatus,
  isDownRow,
  rowFilterCounts,
  seriesStatus,
  sortRows,
  sourceAlert,
  visibleFilters,
  weakSignalApplies,
  withoutSeriesText,
  type ConnectorSummary,
  type DataEmptyKind,
  type DataKpi,
  type DownCause,
  type GapSummary,
  type InstallationRow,
  type RowFilter,
  type RowSortKey,
  type SeriesRow,
  type StatusIcon,
  type StatusView,
} from './data-view.ts';
import { placeNames } from './places.ts';
import type { SortDirection } from './summary-view.ts';

interface DataSectionProps {
  selection: Selection;
  timeZone: string;
  /** Los vacíos llevan a donde sí hay algo: la base de simulación o Servicios. */
  onShowSimulation: () => void;
  onShowServices: () => void;
}

export function DataSection({ selection, timeZone, onShowSimulation, onShowServices }: DataSectionProps) {
  const status = useQuery(dataStatusQuery(selection));
  // El perfil da los nombres de las instalaciones y qué reglas beben de cada una.
  const detail = useQuery(buildingDetailQuery(selection.building));
  return (
    <QueryView query={status} what="el estado de los datos" skeleton={<DataSkeleton />}>
      {(value) => (
        <QueryView query={detail} what="el edificio" skeleton={<DataSkeleton />}>
          {(building) => (
            <DataStatus
              status={value}
              detail={building}
              timeZone={timeZone}
              onShowSimulation={onShowSimulation}
              onShowServices={onShowServices}
            />
          )}
        </QueryView>
      )}
    </QueryView>
  );
}

interface DataStatusProps {
  status: DataStatusResponse;
  detail: BuildingDetail;
  timeZone: string;
  onShowSimulation: () => void;
  onShowServices: () => void;
}

function DataStatus({ status, detail, timeZone, onShowSimulation, onShowServices }: DataStatusProps) {
  const simulation = status.database === 'sri_sim';
  const places = useMemo(() => placeNames(detail), [detail]);
  const rows = useMemo(() => installationRows(status, detail, places), [status, detail, places]);
  const [filter, setFilter] = useState<RowFilter>('all');
  // undefined: la de por defecto (la primera con problemas); null: ninguna.
  const [openId, setOpenId] = useState<string | null | undefined>(undefined);
  const table = useRef<HTMLDivElement>(null);

  const empty = dataEmptyKind(status, detail);
  if (empty !== null) {
    return (
      <DataEmpty
        kind={empty}
        series={status.series.length}
        onShowSimulation={onShowSimulation}
        onShowServices={onShowServices}
      />
    );
  }

  const alert = sourceAlert(rows, detail, timeZone);
  const showProblems = () => {
    setFilter('problems');
    setOpenId(rows.find(isDownRow)?.id ?? null);
    // El foco va al título de la tabla: el siguiente Tab sigue por las instalaciones con problemas.
    const card = table.current;
    if (card) revealAndFocus(card, card.querySelector<HTMLElement>(`#${INSTALLATIONS_HEADING_ID}`));
  };

  return (
    <div className="@container/datos flex flex-col gap-5">
      {alert && (
        <Alert variant="destructive" role="status">
          <CauseIcon cause={alert.cause} />
          <AlertTitle>{alert.title}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-3">
            <p>{alert.text}</p>
            {alert.backup && (
              <p>
                Los huecos se pueden rellenar importando sus exportaciones:{' '}
                <code className="font-mono text-[0.9em]">pnpm import-exports</code>.
              </p>
            )}
            <Button variant="secondary" size="sm" onClick={showProblems}>
              <ListFilterIcon />
              Ver instalaciones con problemas
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!simulation && !status.sourceStates && (
        <Alert variant="warning" role="status">
          <TriangleAlertIcon />
          <AlertTitle>Sin registro de los cortes de red</AlertTitle>
          <AlertDescription>
            Todos los huecos cuentan como inesperados, aunque los cause un corte de red ajeno al sistema.
          </AlertDescription>
        </Alert>
      )}
      <CollectionCard
        status={status}
        kpis={dataKpis(rows, simulation)}
        connectors={connectorSummaries(rows, simulation, timeZone)}
        simulation={simulation}
        timeZone={timeZone}
      />
      <InstallationsCard
        ref={table}
        rows={rows}
        status={status}
        footNote={withoutSeriesText(detail, rows)}
        simulation={simulation}
        timeZone={timeZone}
        filter={filter}
        onFilterChange={setFilter}
        openId={openId}
        onOpenChange={setOpenId}
      />
    </div>
  );
}

// ── Estado en icono y texto ─────────────────────────────────────────────────

const STATUS_ICONS: Record<StatusIcon, LucideIcon> = {
  'wifi-off': WifiOffIcon,
  unplug: UnplugIcon,
  'circle-x': CircleXIcon,
  'triangle-alert': TriangleAlertIcon,
  'circle-check': CircleCheckIcon,
};

const CAUSE_ICONS: Record<DownCause, LucideIcon> = {
  'network-down': WifiOffIcon,
  'device-down': UnplugIcon,
  'unknown-down': CircleXIcon,
};

function CauseIcon({ cause }: { cause: DownCause | null }) {
  const Icon = cause === null ? CircleXIcon : CAUSE_ICONS[cause];
  return <Icon aria-hidden="true" />;
}

const TONE_TEXT = { error: 'text-destructive', warning: 'text-warning', muted: 'text-muted-foreground' } as const;

/**
 * Un estado con su icono y su palabra. Con `badge`, lo que pide atención va en
 * insignia (roja o ámbar); lo sano, siempre en texto neutro.
 */
function StatusLabel({ status, badge = false }: { status: StatusView; badge?: boolean }) {
  const Icon = STATUS_ICONS[status.icon];
  if (badge && status.tone !== 'muted') {
    return (
      <Badge variant={status.tone === 'error' ? 'destructive' : 'warning'}>
        <Icon aria-hidden="true" />
        {status.label}
      </Badge>
    );
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[13px]', TONE_TEXT[status.tone])}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {status.label}
    </span>
  );
}

/** El título de la tabla de instalaciones: «Ver instalaciones con problemas» lleva ahí el foco. */
const INSTALLATIONS_HEADING_ID = 'data-installations';

const GAP_TIP =
  'Un hueco es un tramo sin datos más largo de lo esperado para su sensor; las pausas normales entre muestras no cuentan.';

// ── Recogida de datos ───────────────────────────────────────────────────────

interface CollectionCardProps {
  status: DataStatusResponse;
  kpis: readonly DataKpi[];
  connectors: readonly ConnectorSummary[];
  simulation: boolean;
  timeZone: string;
}

function CollectionCard({ status, kpis, connectors, simulation, timeZone }: CollectionCardProps) {
  return (
    <Card role="region" aria-labelledby="data-collection" className="gap-0 py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-[22px] pt-5">
        <CardHeading
          className="flex-1"
          title={
            <h2 id="data-collection" className={CARD_TITLE}>
              Recogida de datos
            </h2>
          }
          meta={`últimas 24 h · ${formatDayTime(status.from, timeZone)} – ${formatDayTime(status.to, timeZone)}`}
        />
        {simulation && <SimulatedBadge title="Toda la base es de simulación (sri_sim)" />}
      </div>
      {/* Un píxel de hueco sobre el color del borde: las líneas entre celdas en 4 columnas o en 2×2. */}
      <dl className="mt-4 grid grid-cols-2 gap-px border-t bg-border @min-[52rem]/datos:grid-cols-4">
        {kpis.map((kpi) => (
          <div key={kpi.key} className="flex min-w-0 flex-col gap-1 bg-card px-[22px] pt-3.5 pb-4">
            <dt className="flex items-center gap-1.5 text-xs font-[510] text-muted-foreground">
              {kpi.key === 'simulated' && <FlaskConicalIcon aria-hidden="true" className="size-3.5 text-simulated" />}
              {kpi.label}
              {kpi.key === 'gaps' && <InfoTip label="Qué es un hueco">{GAP_TIP}</InfoTip>}
            </dt>
            <dd className="text-2xl leading-tight font-[590] tracking-[-0.022em] tabular-nums">
              {formatNumber(kpi.value, 0)}
              {kpi.of !== null && (
                <span className="ml-1 text-sm font-normal tracking-normal text-muted-foreground">/ {kpi.of}</span>
              )}
            </dd>
            <dd className="text-xs text-muted-foreground">{kpi.foot}</dd>
          </div>
        ))}
      </dl>
      <div role="list" aria-label="Series por conector" className="border-t">
        {connectors.map((connector) => (
          <ConnectorRow key={connector.connector} connector={connector} />
        ))}
      </div>
    </Card>
  );
}

function ConnectorRow({ connector }: { connector: ConnectorSummary }) {
  const missing = connector.total - connector.withData;
  return (
    <div
      role="listitem"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-[22px] py-3 not-first:border-t @xl/datos:grid-cols-[minmax(0,150px)_minmax(0,1fr)_72px_minmax(0,220px)]"
    >
      <span className="flex min-w-0 flex-col gap-0.5 text-[13px] font-[510]">
        {connector.label}
        {connector.simulated > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
            <FlaskConicalIcon aria-hidden="true" className="size-3 text-simulated" />
            {connector.simulated === 1 ? '1 simulada' : `${connector.simulated} simuladas`}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="order-3 col-span-full flex h-1.5 gap-0.5 @xl/datos:order-none @xl/datos:col-span-1"
      >
        {connector.withData > 0 && (
          <i className="rounded-full bg-muted-foreground" style={{ flex: connector.withData }} />
        )}
        {missing > 0 && <i className="rounded-full bg-destructive-mark" style={{ flex: missing }} />}
      </span>
      <span className="text-right text-[13px] tabular-nums">
        <b className="font-[590]">{connector.withData}</b>
        <span className="text-muted-foreground"> de {connector.total}</span>
      </span>
      <span className="order-4 col-span-full @xl/datos:order-none @xl/datos:col-span-1 @xl/datos:justify-self-end">
        <StatusLabel status={connector.status} badge />
      </span>
    </div>
  );
}

// ── Instalaciones y series ──────────────────────────────────────────────────

const FILTER_LABELS: Record<RowFilter, string> = {
  all: 'Todas',
  problems: 'Con problemas',
  simulated: 'Simuladas',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

interface InstallationsCardProps {
  ref: Ref<HTMLDivElement>;
  rows: readonly InstallationRow[];
  status: DataStatusResponse;
  /** Las instalaciones del perfil sin series, para el pie. */
  footNote: string;
  simulation: boolean;
  timeZone: string;
  filter: RowFilter;
  onFilterChange: (filter: RowFilter) => void;
  openId: string | null | undefined;
  onOpenChange: (id: string | null) => void;
}

function InstallationsCard({
  ref,
  rows,
  status,
  footNote,
  simulation,
  timeZone,
  filter,
  onFilterChange,
  openId,
  onOpenChange,
}: InstallationsCardProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: RowSortKey; direction: SortDirection }>({
    key: 'status',
    direction: 'desc',
  });
  const counts = useMemo(() => rowFilterCounts(rows), [rows]);
  const filters = visibleFilters(counts);
  // Un filtro que ya no filtra nada (otra base, otro edificio) vuelve a «Todas».
  const activeFilter = filters.includes(filter) ? filter : 'all';
  const visible = useMemo(
    () => sortRows(filterRows(rows, activeFilter, query), sort.key, sort.direction),
    [rows, activeFilter, query, sort],
  );
  // Desplegada al entrar: la primera con problemas; si no hay, ninguna.
  const open = openId === undefined ? visible.find((row) => hasProblems(row.health))?.id : openId;
  const seriesCount = rows.reduce((sum, row) => sum + row.series.length, 0);
  const visibleSeries = visible.reduce((sum, row) => sum + row.series.length, 0);

  const toggleSort = (key: RowSortKey) =>
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc' }));
  const clear = () => {
    onFilterChange('all');
    setQuery('');
  };

  const columns: { key: RowSortKey | null; label: string; className?: string; tip?: [string, string] }[] = [
    { key: 'name', label: 'Instalación' },
    { key: 'status', label: 'Estado' },
    { key: null, label: 'Huecos', className: WIDE_ONLY, tip: ['Qué es un hueco', GAP_TIP] },
    { key: 'last', label: 'Último dato', className: LAST_MEDIUM },
    {
      key: null,
      label: 'Señal débil',
      className: cn(WIDE_ONLY, 'text-right'),
      tip: ['Qué es la señal débil', 'Muestras Zigbee con linkquality bajo en las últimas 24 h.'],
    },
  ];

  return (
    <Card ref={ref} role="region" aria-labelledby={INSTALLATIONS_HEADING_ID} className="scroll-mt-20 gap-0 py-0">
      <div className="flex flex-wrap items-center justify-between gap-3 px-[22px] pt-5">
        <CardHeading
          className="flex-[1_1_160px]"
          title={
            <h2 id={INSTALLATIONS_HEADING_ID} tabIndex={-1} className={cn(CARD_TITLE, FOCUS_TARGET)}>
              Instalaciones y series
            </h2>
          }
          meta={`${plural(rows.length, 'instalación', 'instalaciones')} · ${plural(seriesCount, 'serie', 'series')}`}
        />
        <div className="flex w-full items-center gap-2 @xl/datos:w-auto">
          {simulation && <SimulatedBadge size="md" title="Toda la base es de simulación (sri_sim)" />}
          <InputGroup size="sm" className="flex-1 @xl/datos:w-60 @xl/datos:flex-none">
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              // Texto y no «search»: el navegador pondría su propia equis junto a la nuestra.
              type="text"
              inputMode="search"
              enterKeyHint="search"
              aria-label="Buscar instalación o métrica"
              placeholder="Buscar instalación o métrica…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Borrar la búsqueda" onClick={() => setQuery('')}>
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>
      </div>
      {filters.length > 1 && (
        <div className="flex flex-wrap gap-2 px-[22px] pt-3.5" role="group" aria-label="Filtrar instalaciones">
          {filters.map((key) => (
            <FilterChip
              key={key}
              pressed={activeFilter === key}
              count={counts[key]}
              onClick={() => onFilterChange(key)}
            >
              {FILTER_LABELS[key]}
            </FilterChip>
          ))}
        </div>
      )}
      <p className="sr-only" role="status">
        {visible.length === 0
          ? 'Ninguna instalación coincide'
          : `${visible.length} de ${plural(rows.length, 'instalación', 'instalaciones')}`}
      </p>

      {visible.length === 0 ? (
        <div className="m-[22px] flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center">
          <p className="font-medium">Ninguna instalación coincide</p>
          <p className="text-sm text-muted-foreground">Prueba con otro filtro o borra la búsqueda.</p>
          <Button variant="outline" size="sm" onClick={clear}>
            <XIcon />
            Borrar filtros
          </Button>
        </div>
      ) : (
        <>
          <Table label="Tabla de las instalaciones" className="mt-3.5 @max-xl/datos:block">
            <caption className="sr-only">Instalaciones del edificio y estado de sus series en las últimas 24 h</caption>
            <TableHeader className="@max-xl/datos:hidden">
              <TableRow className="hover:bg-transparent">
                {columns.map((column) => (
                  <TableHead
                    key={column.label}
                    scope="col"
                    className={cn(
                      'px-3.5 text-[13px] text-muted-foreground first:pl-[22px] last:pr-[22px]',
                      column.className,
                    )}
                    aria-sort={
                      column.key === null || sort.key !== column.key
                        ? undefined
                        : sort.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                    }
                  >
                    <span className="inline-flex items-center gap-1">
                      {column.key === null ? (
                        column.label
                      ) : (
                        <SortButton
                          label={column.label}
                          active={sort.key === column.key}
                          direction={sort.direction}
                          onClick={() => toggleSort(column.key!)}
                        />
                      )}
                      {column.tip && <InfoTip label={column.tip[0]}>{column.tip[1]}</InfoTip>}
                    </span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            {visible.map((row) => (
              <InstallationRows
                key={row.id}
                row={row}
                now={status.to}
                simulation={simulation}
                timeZone={timeZone}
                open={open === row.id}
                onOpenChange={(next) => onOpenChange(next ? row.id : null)}
              />
            ))}
          </Table>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-[22px] py-3 text-xs text-muted-foreground">
            <span>
              {visible.length} de {plural(rows.length, 'instalación', 'instalaciones')} ·{' '}
              {plural(visibleSeries, 'serie', 'series')}
              {footNote !== '' && ` · ${footNote}`}
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheckIcon aria-hidden="true" className="size-3.5 shrink-0" />
              El último dato se da a la hora: al minuto delataría cuándo hay alguien.
            </span>
          </div>
        </>
      )}
    </Card>
  );
}

// Tres anchos de la sección (su contenedor, @container/datos):
// - menos de 36rem: cada instalación es una tarjeta con sus datos etiquetados;
// - de 36 a 52rem: Huecos y Señal débil bajan bajo el Estado, para que el nombre quepa;
// - desde 52rem: las cinco columnas.
const WIDE_ONLY = 'hidden @min-[52rem]/datos:table-cell';
const MEDIUM_ONLY = 'hidden @xl/datos:@max-[52rem]/datos:flex';
const CARD_ROW =
  '@max-xl/datos:grid @max-xl/datos:grid-cols-2 @max-xl/datos:gap-x-4 @max-xl/datos:gap-y-2 @max-xl/datos:px-[22px] @max-xl/datos:py-3';
const CARD_CELL =
  '@max-xl/datos:flex @max-xl/datos:flex-col @max-xl/datos:items-start @max-xl/datos:gap-0.5 @max-xl/datos:p-0 @max-xl/datos:before:text-xs @max-xl/datos:before:font-[510] @max-xl/datos:before:text-muted-foreground @max-xl/datos:before:content-[attr(data-label)]';
const SERIES_ROW =
  'bg-muted/50 hover:bg-muted/50 @max-xl/datos:grid @max-xl/datos:grid-cols-2 @max-xl/datos:gap-x-4 @max-xl/datos:gap-y-2 @max-xl/datos:py-2 @max-xl/datos:pr-[22px] @max-xl/datos:pl-11';
const CELL =
  'px-3.5 py-2.5 align-middle whitespace-nowrap first:pl-[22px] last:pr-[22px] @max-xl/datos:first:pl-0 @max-xl/datos:last:pr-0';
/** En el ancho medio, Último dato es la última columna visible: lleva el margen de la tarjeta. */
const LAST_MEDIUM = '@xl/datos:@max-[52rem]/datos:pr-[22px]';

interface InstallationRowsProps {
  row: InstallationRow;
  /** El final de la ventana: desde ahí se cuenta «hace 3 h». */
  now: string;
  simulation: boolean;
  timeZone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Una instalación y, desplegadas, sus series: filas del mismo tbody en las
 * mismas columnas, así que cada métrica se alinea con su madre. El nombre es
 * el disparador (Collapsible de Base UI, con aria-expanded); la fila entera
 * responde también al ratón.
 */
function InstallationRows({ row, now, simulation, timeZone, open, onOpenChange }: InstallationRowsProps) {
  const status = installationStatus(row);
  const applies = weakSignalApplies(row.connector);
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      render={<tbody className="border-b last:border-b-0 @max-xl/datos:block" />}
    >
      <TableRow
        className={cn('cursor-pointer has-aria-expanded:bg-transparent hover:bg-muted/50', CARD_ROW)}
        onClick={() => onOpenChange(!open)}
      >
        <th
          scope="row"
          className={cn(CELL, 'text-left font-normal whitespace-normal @max-xl/datos:col-span-2 @max-xl/datos:p-0')}
        >
          <CollapsibleTrigger
            // Las series aún no existen cerradas: solo se apuntan abiertas.
            aria-controls={open ? row.series.map((series) => series.domId).join(' ') : undefined}
            className="group/trigger flex min-h-9 w-full items-center gap-2 rounded-sm text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            onClick={(event) => event.stopPropagation()}
          >
            <ChevronRightIcon
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/trigger:rotate-90 group-aria-expanded/trigger:text-foreground"
            />
            <PlaceIcon icon={row.place.icon} className="mr-1 text-muted-foreground" />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-[510]">{row.place.label}</span>
                {!simulation && row.simulated && (
                  <Badge variant="simulated">
                    <FlaskConicalIcon aria-hidden="true" />
                    simulada
                  </Badge>
                )}
              </span>
              <span className="text-xs text-muted-foreground">
                <span className="font-mono">{row.id}</span> · {connectorLabel(row.connector)} ·{' '}
                {plural(row.series.length, 'serie', 'series')}
              </span>
            </span>
          </CollapsibleTrigger>
        </th>
        <td data-label="Estado" className={cn(CELL, CARD_CELL)}>
          <span className="flex flex-col items-start gap-0.5">
            <StatusLabel status={status} badge />
            <MediumNotes gaps={row.gaps} weakSignal={applies ? row.weakSignal : 0} />
          </span>
        </td>
        <td data-label="Huecos" className={cn(CELL, WIDE_ONLY, CARD_CELL, '@max-xl/datos:flex')}>
          <GapCell gaps={row.gaps} />
        </td>
        <td data-label="Último dato" className={cn(CELL, CARD_CELL, LAST_MEDIUM)}>
          <span className="flex flex-col gap-0.5" title="El de su serie más atrasada">
            <span className="font-[510] whitespace-nowrap">{formatSince(row.lastAt, now)}</span>
            {row.lastAt !== null && (
              <span className="text-xs text-muted-foreground tabular-nums">{formatDayTime(row.lastAt, timeZone)}</span>
            )}
          </span>
        </td>
        <td data-label="Señal débil" className={cn(CELL, WIDE_ONLY, CARD_CELL, '@max-xl/datos:flex text-right')}>
          <WeakSignal applies={applies} count={row.weakSignal} />
        </td>
      </TableRow>
      {open &&
        row.series.map((series) => (
          <SeriesRowView
            key={series.domId}
            series={series}
            parent={row.place.label}
            applies={applies}
            now={now}
            timeZone={timeZone}
          />
        ))}
    </Collapsible>
  );
}

interface SeriesRowViewProps {
  series: SeriesRow;
  /** El nombre de su instalación, para el lector de pantalla. */
  parent: string;
  applies: boolean;
  now: string;
  timeZone: string;
}

function SeriesRowView({ series, parent, applies, now, timeZone }: SeriesRowViewProps) {
  return (
    <TableRow id={series.domId} className={cn('text-[13px]', SERIES_ROW)}>
      {/* 52 px de sangría: chevron, hueco, icono y hueco; la métrica empieza donde el nombre de la instalación. */}
      <th
        scope="row"
        className={cn(CELL, 'py-2 text-left font-normal whitespace-normal @max-xl/datos:col-span-2 @max-xl/datos:p-0')}
      >
        <span className="flex flex-col gap-0.5 pl-[52px] @max-xl/datos:pl-0">
          <span className="font-[510]">
            <span className="sr-only">{parent}: </span>
            {series.label}
          </span>
          <span className="text-xs text-muted-foreground">
            <span className="font-mono">{series.metric}</span> ·{' '}
            {series.samples === 1 ? '1 muestra' : `${formatNumber(series.samples, 0)} muestras`}
          </span>
        </span>
      </th>
      <td data-label="Estado" className={cn(CELL, CARD_CELL, 'py-2')}>
        <span className="flex flex-col items-start gap-0.5">
          <StatusLabel status={seriesStatus(series)} />
          <MediumNotes gaps={series.gaps} weakSignal={applies ? series.weakSignal : 0} />
        </span>
      </td>
      <td data-label="Huecos" className={cn(CELL, WIDE_ONLY, CARD_CELL, 'py-2')}>
        <GapCell gaps={series.gaps} />
      </td>
      <td data-label="Último dato" className={cn(CELL, CARD_CELL, LAST_MEDIUM, 'py-2 whitespace-nowrap tabular-nums')}>
        <span title={series.lastAt === null ? 'sin datos' : formatDayTime(series.lastAt, timeZone)}>
          {formatSince(series.lastAt, now)}
        </span>
      </td>
      <td data-label="Señal débil" className={cn(CELL, WIDE_ONLY, CARD_CELL, 'py-2 text-right')}>
        <WeakSignal applies={applies} count={series.weakSignal} />
      </td>
    </TableRow>
  );
}

/**
 * Los huecos inesperados en texto normal; lo demás, en gris. Sin atenuar más:
 * «ninguno» también es un dato y debe leerse con contraste AA.
 */
function GapCell({ gaps }: { gaps: GapSummary }) {
  const tone = gaps.gaps > 0 ? 'tabular-nums' : 'text-muted-foreground';
  return <span className={cn('text-[13px]', tone)}>{gapText(gaps)}</span>;
}

/** Fuera de Zigbee la raya es decorativa: el lector oye por qué no aplica. */
function WeakSignal({ applies, count }: { applies: boolean; count: number }) {
  if (!applies) {
    return (
      <span title="Solo Zigbee da linkquality">
        <span aria-hidden="true" className="text-muted-foreground">
          —
        </span>
        <span className="sr-only">no aplica: solo Zigbee da linkquality</span>
      </span>
    );
  }
  if (count === 0) {
    return (
      <span className="text-muted-foreground tabular-nums" title="Ninguna muestra con linkquality bajo">
        0
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 text-warning tabular-nums"
      title={`${plural(count, 'muestra', 'muestras')} con linkquality bajo en las últimas 24 h`}
    >
      <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
      {formatNumber(count, 0)}
    </span>
  );
}

/** En el ancho medio, los huecos y la señal débil van bajo el estado. */
function MediumNotes({ gaps, weakSignal }: { gaps: GapSummary; weakSignal: number }) {
  return (
    <span className={cn(MEDIUM_ONLY, 'flex-col gap-0.5 text-xs whitespace-normal')}>
      <span className="text-muted-foreground">huecos: {gapText(gaps)}</span>
      {weakSignal > 0 && (
        <span className="inline-flex items-center gap-1 text-warning">
          <TriangleAlertIcon aria-hidden="true" className="size-3" />
          {formatNumber(weakSignal, 0)} con señal débil
        </span>
      )}
    </span>
  );
}

// ── Vacíos y carga ──────────────────────────────────────────────────────────

interface DataEmptyProps {
  kind: DataEmptyKind;
  series: number;
  onShowSimulation: () => void;
  onShowServices: () => void;
}

/** Cada base da su salida, y es una acción que funciona (D-11, D-66). */
function DataEmpty({ kind, series, onShowSimulation, onShowServices }: DataEmptyProps) {
  const illustration = <DatabaseIcon aria-hidden="true" className="size-16 text-muted-foreground" />;
  switch (kind) {
    case 'real-has-none':
      return (
        <StateView
          illustration={illustration}
          title="Este edificio no tiene datos en la base de la vivienda"
          description={`Sus ${series} series solo se escriben en la base de simulación, con el backfill o con el simulador. Esta base guarda lo medido en la vivienda.`}
          actions={
            <Button variant="secondary" onClick={onShowSimulation}>
              <FlaskConicalIcon />
              Ver la base de simulación
            </Button>
          }
        />
      );
    case 'outside-window':
      return (
        <StateView
          illustration={illustration}
          title={`Ninguna de sus ${series} series tiene datos en las últimas 24 h`}
          description="Esta sección enseña la ingesta de las últimas 24 h, y en la base de simulación este edificio solo tiene los días que escribieron el backfill o el simulador. Su evidencia está en Servicios."
          actions={
            <Button variant="secondary" onClick={onShowServices}>
              <ListChecksIcon />
              Ver Servicios
            </Button>
          }
        />
      );
    case 'no-series':
      return (
        <StateView
          illustration={illustration}
          title="Este edificio no da ninguna serie"
          description="Todas sus instalaciones son declarativas o no tienen adaptador: no hay ingesta que vigilar."
        />
      );
  }
}

/** La forma de la sección mientras carga: la recogida con sus 4 cifras y 3 conectores, y la tabla. */
function DataSkeleton() {
  return (
    <div className="@container/datos flex flex-col gap-5">
      <div className="flex flex-col rounded-xl border bg-card pt-5">
        <Skeleton className="mx-[22px] h-4 w-1/4" />
        <div className="mt-4 grid grid-cols-2 gap-px border-t bg-border @min-[52rem]/datos:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex flex-col gap-2 bg-card px-[22px] pt-3.5 pb-4">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-2 w-2/3" />
            </div>
          ))}
        </div>
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="grid grid-cols-[minmax(0,1fr)_72px] items-center gap-4 border-t px-[22px] py-3 @xl/datos:grid-cols-[150px_1fr_72px_160px]"
          >
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="order-3 col-span-full h-1.5 @xl/datos:order-none @xl/datos:col-span-1" />
            <Skeleton className="h-3 w-3/5 justify-self-end" />
            <Skeleton className="hidden h-5 w-28 justify-self-end rounded-full @xl/datos:block" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 rounded-xl border bg-card px-[22px] py-5">
        <Skeleton className="h-4 w-1/4" />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
          <div key={index} className="grid grid-cols-[minmax(0,2.4fr)_1fr_1fr_1fr_0.6fr] items-center gap-4">
            <div className="flex items-center gap-3">
              <Skeleton className="size-4 rounded-sm" />
              <Skeleton className="h-3 w-3/4" />
            </div>
            <Skeleton className="h-5 w-3/4 rounded-full" />
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-3 w-2/5 justify-self-end" />
          </div>
        ))}
      </div>
    </div>
  );
}
