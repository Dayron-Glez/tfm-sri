// Escenarios (PLAN §11, §9.5, tablero «Sección Escenarios»): lo inferido
// frente al diario, semana a semana de la campaña (D-93). Una sola maqueta para
// las dos bases: arriba, la campaña con su origen y sus cifras; debajo, el
// acierto por servicio, que es el único selector, junto a su estabilidad; al
// final, lo de toda la campaña: la matriz de confusión y los cambios de nivel.
// La validación real nunca se mezcla con lo simulado (D-28): en la base real,
// lo que usa datos simulados va aparte. El color solo dice esperado e inferido,
// falla y simulado. La comparación tarda: la primera vez, cronómetro y
// «Cancelar», que solo deja de esperar.
import type { BuildingDetail, ComparisonResponse } from '@sri/shared/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ActivityIcon,
  ArrowRightIcon,
  CalendarClockIcon,
  CheckIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleXIcon,
  FlaskConicalIcon,
  HouseIcon,
  NotebookTabsIcon,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from 'cn';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, comparisonQuery } from '../api/queries.ts';
import { ViewToggle, type View } from '../components/sri/charts/chart-frame.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { useReportSectionSituation } from '../components/sri/section-situation.tsx';
import { ServiceTag } from '../components/sri/service-tag.tsx';
import { SimulatedBadge } from '../components/sri/simulated-badge.tsx';
import { StateView } from '../components/sri/state-view.tsx';
import { SortButton } from '../components/sri/units-table.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.tsx';
import { useOverflowsX } from '../hooks/use-overflows-x.ts';
import { CONFIDENCE_LABELS, formatShare } from '../format.ts';
import { placeNames, type Place } from './places.ts';
import {
  RESULT_LABELS,
  accuracyItems,
  accuracyWeekResults,
  campaignHeader,
  campaignInProgress,
  campaignRows,
  campaignStats,
  campaignSummary,
  campaignWeeks,
  changeRows,
  changesMeta,
  confusionFootnote,
  confusionMatrix,
  day,
  groupByPeriod,
  levelAxisMax,
  localDay,
  noChangesText,
  scenariosState,
  selectedAccuracyItem,
  simulatedRowsInReal,
  stabilityAria,
  stabilitySlots,
  weekStrip,
  type AccuracyItem,
  type CampaignStat,
  type CampaignWeek,
  type ChangeSortKey,
  type ConfusionCell,
  type SortDirection,
  type StabilityPoint,
  type StabilitySlot,
  type WeekResult,
} from './scenarios-view.ts';

const TITLE = 'm-0 text-[15px] font-[590] tracking-[-0.011em]';

interface ScenariosSectionProps {
  selection: Selection;
  /** La zona del edificio: qué semana está en curso. */
  timeZone: string;
  /** El servicio y la unidad de la ruta (#escenarios/L-1a/bedroom_f3); sin ellos, el primero que falla. */
  serviceId: string | undefined;
  unitId: string | undefined;
  /** Al elegir en la lista: la ruta lo guarda, así la vista se puede compartir y «Atrás» vuelve al anterior. */
  onSelectService: (serviceId: string, unitId: string) => void;
  /** «Ver la campaña simulada», desde la base real. */
  onShowSimulation: () => void;
  /** «Ver la vivienda» desde un edificio sin diario: el primero de la lista; sin él, ya se está en ese. */
  onShowHouse: (() => void) | undefined;
}

export function ScenariosSection({ selection, ...props }: ScenariosSectionProps) {
  const client = useQueryClient();
  const options = comparisonQuery(selection);
  const comparison = useQuery(options);
  // Los nombres cortos, el nivel máximo de cada servicio y los lugares salen del perfil; si aún no ha llegado, los ids.
  const detail = useQuery(buildingDetailQuery(selection.building));
  return (
    <QueryView
      query={comparison}
      what="la comparación de la campaña"
      recalcWhat="la comparación"
      skeleton={<ScenariosSkeleton />}
      // La primera vez tarda minutos: cronómetro y «Cancelar» en lugar del esqueleto. Cancelar solo deja de esperar.
      onCancel={() => void client.cancelQueries({ queryKey: options.queryKey })}
      longDescription="El motor infiere cada semana de la campaña con su ventana acumulada y la compara con el diario. Puedes seguir usando las demás secciones; si cancelas, el motor termina el cálculo y lo guarda."
    >
      {(value) => <Scenarios {...props} comparison={value} detail={detail.data} />}
    </QueryView>
  );
}

interface ScenariosProps extends Omit<ScenariosSectionProps, 'selection'> {
  comparison: ComparisonResponse;
  detail: BuildingDetail | undefined;
}

function Scenarios({ comparison, onShowSimulation, onShowHouse, ...props }: ScenariosProps) {
  const state = scenariosState(comparison);
  // Mientras la campaña real no acaba, la acción de la vista es ver la simulada: «Recalcular» no es la principal.
  useReportSectionSituation(campaignInProgress(comparison) ? 'campaign-pending' : undefined);

  if (state === 'no-diary') {
    return (
      <StateView
        situation="no-diary"
        illustration={<NotebookTabsIcon className="size-16 text-muted-foreground" aria-hidden="true" />}
        title="Este edificio no tiene diario de escenarios"
        description="La comparación necesita un diario con el nivel esperado de cada semana. Sin él, solo hay estimación y evidencia, no validación."
        actions={
          onShowHouse && (
            <Button variant="secondary" onClick={onShowHouse}>
              <HouseIcon />
              Ver la vivienda
            </Button>
          )
        }
      />
    );
  }
  if (state === 'pending') {
    const first = comparison.pending[0]!;
    return (
      <StateView
        illustration={<CalendarClockIcon className="size-16 text-muted-foreground" aria-hidden="true" />}
        title="La campaña aún no ha cerrado ninguna semana"
        description={`La primera semana se compara el ${day(first.comparedOn)}. Mientras tanto, la campaña simulada muestra el método completo.`}
        actions={
          comparison.simulation ? undefined : (
            <Button onClick={onShowSimulation}>
              <FlaskConicalIcon />
              Ver la campaña simulada
            </Button>
          )
        }
      />
    );
  }
  return <Campaign {...props} comparison={comparison} onShowSimulation={onShowSimulation} onShowHouse={onShowHouse} />;
}

function Campaign({
  comparison,
  detail,
  timeZone,
  serviceId,
  unitId,
  onSelectService,
  onShowSimulation,
}: ScenariosProps) {
  const places = useMemo(() => (detail ? placeNames(detail) : new Map<string, Place>()), [detail]);
  const shortNames = useMemo(
    () => new Map(detail?.services.map((service) => [service.serviceId, service.shortName]) ?? []),
    [detail],
  );
  const maxLevels = useMemo(
    () => new Map(detail?.services.map((service) => [service.serviceId, service.maxLevel]) ?? []),
    [detail],
  );
  const today = localDay(new Date(), timeZone);
  const weeks = useMemo(() => campaignWeeks(comparison, today), [comparison, today]);
  const rows = useMemo(() => campaignRows(comparison), [comparison]);
  const summary = campaignSummary(comparison);
  const pendingWeeks = weeks.filter((week) => week.state !== 'compared');
  const items = useMemo(
    () => accuracyItems(rows, pendingWeeks.length, shortNames, places),
    [rows, pendingWeeks.length, shortNames, places],
  );
  const selected = selectedAccuracyItem(items, serviceId, unitId);
  const simulated = comparison.simulation;
  const simulatedInReal = simulatedRowsInReal(comparison, shortNames, places);
  const weeksCompared = weeks.length - pendingWeeks.length;

  return (
    <div className="@container flex flex-col gap-5">
      <CampaignCard
        comparison={comparison}
        weeks={weeks}
        stats={campaignStats(rows, summary.changes, pendingWeeks)}
        onShowSimulation={onShowSimulation}
      />
      {/* Maestro y detalle, a la misma altura: el pie del acierto queda a ras con la estabilidad. */}
      <div className="grid gap-5 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <AccuracyCard
          items={items}
          weeks={weeks}
          selectedKey={selected?.key}
          simulated={simulated}
          showPending={pendingWeeks.length > 0}
          onSelect={(item) => onSelectService(item.serviceId, item.unitId)}
        />
        {selected && (
          <StabilityCard
            item={selected}
            slots={stabilitySlots(selected, weeks)}
            maxLevel={maxLevels.get(selected.serviceId)}
            pendingWeeks={pendingWeeks.length}
            simulated={simulated}
          />
        )}
      </div>
      <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <ConfusionCard summary={summary} rows={rows} weeksCompared={weeksCompared} simulated={simulated} />
        <ChangesCard
          changes={summary.changes}
          places={places}
          simulated={simulated}
          emptyText={noChangesText(pendingWeeks, rows)}
        />
      </div>
      {simulatedInReal.length > 0 && <SimulatedInRealCard rows={simulatedInReal} />}
    </div>
  );
}

/** La cabecera de una card en una línea: título y metadato a la izquierda; origen y acciones a la derecha. */
function CardHead({
  id,
  title,
  meta,
  actions,
}: {
  id: string;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5.5 pt-5">
      <div className="flex min-w-0 flex-[1_1_160px] flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 id={id} className={TITLE}>
          {title}
        </h2>
        {meta}
      </div>
      {actions !== undefined && <div className="flex shrink-0 items-center gap-2 @max-xl:w-full">{actions}</div>}
    </div>
  );
}

const Meta = ({ children }: { children: ReactNode }) => (
  <span className="text-[13px] text-muted-foreground">{children}</span>
);

// ── Campaña ───────────────────────────────────────────────────────────────────

function CampaignCard({
  comparison,
  weeks,
  stats,
  onShowSimulation,
}: {
  comparison: ComparisonResponse;
  weeks: readonly CampaignWeek[];
  stats: readonly CampaignStat[];
  onShowSimulation: () => void;
}) {
  const header = campaignHeader(comparison, weeks);
  // Mientras sigue, la tira enseña las semanas y «Ver la campaña simulada» es la acción principal.
  const inProgress = campaignInProgress(comparison);
  return (
    <Card className="gap-0 rounded-xl py-0" role="region" aria-labelledby="campaign-title">
      <CardHead
        id="campaign-title"
        title={header.title}
        meta={<Meta>{header.meta}</Meta>}
        actions={
          comparison.simulation ? (
            <SimulatedBadge size="md" />
          ) : (
            <>
              <Badge variant="outline" size="md" title="Datos medidos en la vivienda: es la validación real">
                <ActivityIcon aria-hidden="true" />
                medido
              </Badge>
              <Button
                variant={inProgress ? 'default' : 'secondary'}
                size="sm"
                className="@max-xl:flex-1"
                onClick={onShowSimulation}
              >
                <FlaskConicalIcon />
                Ver la campaña simulada
              </Button>
            </>
          )
        }
      />
      {inProgress && <WeekStrip weeks={weeks} />}
      {/* Cada cifra ocupa tres filas de la rejilla (subgrid): rótulo, valor y pie alineados entre celdas aunque uno se parta. */}
      <dl className="m-0 mt-4 grid auto-rows-auto grid-cols-2 border-t @3xl:grid-cols-4">
        {stats.map((stat, index) => (
          <div
            key={stat.label}
            className={cn(
              'row-span-3 grid min-w-0 grid-rows-subgrid content-start gap-y-1 px-5.5 pt-3.5 pb-4',
              index % 2 === 1 && 'border-l',
              index >= 2 && 'border-t @3xl:border-t-0',
              index === 2 && '@3xl:border-l',
            )}
          >
            <dt className="text-xs font-[510] text-muted-foreground">{stat.label}</dt>
            <dd className="m-0 text-2xl leading-tight font-[590] tracking-[-0.022em] tabular-nums">
              {stat.value}
              {stat.of !== undefined && (
                <span className="ml-1 text-sm font-normal tracking-normal text-muted-foreground">{stat.of}</span>
              )}
            </dd>
            <dd className="m-0 text-xs text-muted-foreground">{stat.foot}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** Las semanas de la campaña real por periodo: comparada, en curso (a medias según los días) o pendiente. */
function WeekStrip({ weeks }: { weeks: readonly CampaignWeek[] }) {
  return (
    <div role="list" aria-label="Semanas de la campaña real" className="grid gap-4 px-5.5 pt-4 @xl:grid-cols-3">
      {weekStrip(weeks).map((group) => (
        <div key={group.periodFrom} role="listitem" className="flex min-w-0 flex-col gap-2">
          <span className="text-xs font-[510]">{group.period}</span>
          <div className="grid grid-cols-2 gap-1.5">
            {group.items.map((week) => (
              <div key={week.key} className="flex min-w-0 flex-col gap-1">
                <span aria-hidden="true" className="mb-0.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    // En el teal de la marca, no en blanco: es el avance de la campaña, no un dato. La semana en
                    // curso, más tenue: a medias, no apagada como la pista vacía (D-118).
                    className={cn('block h-full', week.current ? 'bg-brand/70' : 'bg-brand')}
                    style={{ width: `${Math.round(week.progress * 100)}%` }}
                  />
                </span>
                <span className="text-xs">
                  <span className="sr-only">{group.period}, </span>
                  <span className="font-[510]">{week.label}</span>{' '}
                  <span className="text-muted-foreground">· {week.state}</span>
                </span>
                <span className="text-xs text-muted-foreground">{week.sub}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Acierto por servicio ──────────────────────────────────────────────────────

const SEGMENT_CLASSES: Record<WeekResult, string> = {
  // En success, como el badge de la tabla: en blanco era lo más brillante de la vista y se leía como interfaz (D-118).
  hit: 'bg-success',
  // Rayado con contorno: frente a «acierta», sólido, no se distingue solo por el color.
  miss: 'bg-stripes-miss shadow-[inset_0_0_0_1px_var(--destructive-mark)]',
  unjudged: 'shadow-[inset_0_0_0_1px_var(--muted-foreground)]',
  // Discontinuo para no confundirse con «sin juzgar»; un relleno tenue no llegaba a 3:1.
  pending: 'border border-dashed border-muted-foreground',
};

function Segment({ result, className }: { result: WeekResult; className?: string }) {
  return <i className={cn('block h-1.5 rounded-full', SEGMENT_CLASSES[result], className)} />;
}

function AccuracyCard({
  items,
  weeks,
  selectedKey,
  simulated,
  showPending,
  onSelect,
}: {
  items: readonly AccuracyItem[];
  weeks: readonly CampaignWeek[];
  selectedKey: string | undefined;
  simulated: boolean;
  showPending: boolean;
  onSelect: (item: AccuracyItem) => void;
}) {
  const [view, setView] = useState<View>('chart');
  const legend: WeekResult[] = ['hit', 'miss', 'unjudged', ...(showPending ? (['pending'] as const) : [])];
  return (
    <Card className="min-w-0 gap-0 py-0" role="region" aria-labelledby="accuracy-title">
      <CardHead
        id="accuracy-title"
        title="Acierto por servicio"
        meta={<Meta>semanas que coinciden con el diario</Meta>}
        actions={
          <>
            {simulated && <SimulatedBadge />}
            <ViewToggle title="el acierto por servicio" kind="bars" view={view} onChange={setView} />
          </>
        }
      />
      {view === 'table' ? (
        <AccuracyTable items={items} weeks={weeks} />
      ) : (
        <>
          <AccuracyList items={items} selectedKey={selectedKey} onSelect={onSelect} />
          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t px-5.5 py-2.5 text-xs text-muted-foreground">
            {legend.map((result) => (
              <span key={result} className="inline-flex items-center gap-1.5">
                <Segment result={result} className="w-3.5" />
                {RESULT_LABELS[result]}
              </span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** La tabla gemela de las barritas: servicio × semana. */
function AccuracyTable({ items, weeks }: { items: readonly AccuracyItem[]; weeks: readonly CampaignWeek[] }) {
  return (
    <div className="mt-3.5 pb-2">
      <Table label="Tabla del acierto por servicio">
        <TableHeader>
          <TableRow>
            <TableHead className="pr-2.5 pl-5.5">Servicio</TableHead>
            {weeks.map((week) => (
              <TableHead key={week.key} className="px-2.5">
                <span className="block text-xs font-normal text-muted-foreground">{week.period}</span>S{week.week}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.key}>
              <TableCell className="min-w-40 pr-2.5 pl-5.5 whitespace-normal">
                <span className="font-[510]">{item.serviceId}</span> {item.shortName}
                {item.unitLabel && <span className="text-muted-foreground"> · {item.unitLabel}</span>}
              </TableCell>
              {accuracyWeekResults(item, weeks).map((result, index) => (
                <TableCell
                  key={weeks[index]!.key}
                  className={cn('px-2.5', (result === null || result === 'pending') && 'text-muted-foreground')}
                >
                  {result === null ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">no se comparó</span>
                    </>
                  ) : (
                    RESULT_LABELS[result]
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AccuracyList({
  items,
  selectedKey,
  onSelect,
}: {
  items: readonly AccuracyItem[];
  selectedKey: string | undefined;
  onSelect: (item: AccuracyItem) => void;
}) {
  return (
    <div className="flex-1 pt-3 pb-2">
      {items.map((item) => {
        const current = item.key === selectedKey;
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={current}
            aria-label={item.aria}
            onClick={() => onSelect(item)}
            className={cn(
              'relative grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-2 px-5.5 py-2.5 text-left focus-visible:outline-hidden transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
              current && 'bg-muted hover:bg-muted',
            )}
          >
            {current && <span aria-hidden="true" className="absolute inset-y-2.5 left-0 w-0.5 rounded-full bg-brand" />}
            <span className="flex min-w-0 items-center gap-2">
              <ServiceTag size="sm">{item.serviceId}</ServiceTag>
              <span className={cn('truncate text-[13px]', current ? 'font-[590]' : 'font-[510]')}>
                {item.shortName}
                {item.unitLabel && <span className="font-normal text-muted-foreground"> · {item.unitLabel}</span>}
              </span>
            </span>
            <span aria-hidden="true" className="text-[13px] font-[590] tabular-nums">
              {item.hits}
              <span className="ml-1 text-xs font-normal text-muted-foreground">de {item.compared}</span>
            </span>
            <span aria-hidden="true" className="col-span-full flex gap-1">
              {item.results.map((result, index) => (
                <Segment key={index} result={result} className="flex-1" />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── Estabilidad ───────────────────────────────────────────────────────────────

const RESULT_BADGES: Record<
  Exclude<WeekResult, 'pending'>,
  { variant: 'success' | 'destructive' | 'unknown'; Icon: typeof CircleCheckIcon }
> = {
  hit: { variant: 'success', Icon: CircleCheckIcon },
  miss: { variant: 'destructive', Icon: CircleXIcon },
  unjudged: { variant: 'unknown', Icon: CircleHelpIcon },
};

function ResultBadge({ result }: { result: Exclude<WeekResult, 'pending'> }) {
  const { variant, Icon } = RESULT_BADGES[result];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" />
      {RESULT_LABELS[result]}
    </Badge>
  );
}

// En claro, chart-2 (#f47230, D-98) no llega a 3:1 sobre la card ni sobre la franja muted: los
// puntos del nivel inferido llevan un contorno de 1 px en foreground. En oscuro ya pasa.
const INFERRED_CONTOUR = 'ring-1 ring-foreground dark:ring-0';

function StabilityCard({
  item,
  slots,
  maxLevel,
  pendingWeeks,
  simulated,
}: {
  item: AccuracyItem;
  slots: readonly StabilitySlot[];
  maxLevel: number | undefined;
  pendingWeeks: number;
  simulated: boolean;
}) {
  const [view, setView] = useState<View>('chart');
  const points = slots.flatMap((slot) => (slot.point ? [slot.point] : []));
  return (
    <Card className="min-w-0 gap-0 py-0" role="region" aria-labelledby="stability-title">
      <CardHead
        id="stability-title"
        title="Estabilidad"
        meta={
          <>
            <ServiceTag size="sm" className="self-center">
              {item.serviceId}
            </ServiceTag>
            <Meta>{item.place.label}</Meta>
          </>
        }
        actions={
          <>
            {simulated && <SimulatedBadge size="md" />}
            <ViewToggle title="la estabilidad" kind="line" view={view} onChange={setView} />
          </>
        }
      />
      {view === 'chart' ? (
        <div className="flex flex-col gap-2.5 px-5.5 pt-3.5 pb-5">
          <ul aria-label="Leyenda" className="m-0 flex flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-muted-foreground">
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-4 rounded-full bg-chart-1" />
              Nivel esperado
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn('size-2.5 rounded-full bg-chart-2', INFERRED_CONTOUR)} />
              Nivel inferido
            </li>
            <li className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn('size-2.5 rounded-full border-2 border-chart-2', INFERRED_CONTOUR)}
              />
              «Desconocido»
            </li>
          </ul>
          <StabilityScroller>
            <StabilityChart
              slots={slots}
              maxLevel={levelAxisMax(maxLevel, points)}
              pendingWeeks={pendingWeeks}
              label={stabilityAria(item, pendingWeeks)}
            />
          </StabilityScroller>
        </div>
      ) : (
        <StabilityTable points={points} />
      )}
    </Card>
  );
}

/**
 * Lo que se desplaza en el móvil: entonces es una región enfocable con nombre, como `Table`; si cabe, no
 * añade una parada del teclado. El margen negativo con su padding deja sitio a «desconocido», que
 * sobresale del eje por la izquierda.
 */
function StabilityScroller({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const scrolls = useOverflowsX(container);
  return (
    <div
      ref={container}
      className="-ml-3 overflow-x-auto rounded-md pb-1 pl-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
      {...(scrolls ? { role: 'region', 'aria-label': 'Gráfica de estabilidad, desplazable', tabIndex: 0 } : {})}
    >
      {children}
    </div>
  );
}

// La geometría del tablero: un lienzo de 700 × 290 con el eje a la izquierda y la franja de «desconocido» arriba.
const WIDTH = 700;
const HEIGHT = 290;
const LEFT = 96;
const RIGHT = 690;
const LEVEL_0_Y = 230;
const TOP_LEVEL_Y = 74;
const UNKNOWN_Y = 37;
const pct = (value: number, total: number) => `${((value / total) * 100).toFixed(3)}%`;

function StabilityChart({
  slots,
  maxLevel,
  pendingWeeks,
  label,
}: {
  slots: readonly StabilitySlot[];
  maxLevel: number;
  pendingWeeks: number;
  label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const step = (RIGHT - LEFT) / Math.max(slots.length, 1);
  const slotX = (index: number) => LEFT + step * index;
  const centerX = (index: number) => slotX(index) + step / 2;
  const levelY = (level: number) => LEVEL_0_Y - (level * (LEVEL_0_Y - TOP_LEVEL_Y)) / maxLevel;
  const pointY = (point: StabilityPoint) => (typeof point.inferred === 'number' ? levelY(point.inferred) : UNKNOWN_Y);
  const levels = Array.from({ length: maxLevel + 1 }, (_, level) => level);
  const groups = groupByPeriod(
    slots.map((slot, index) => ({ ...slot, index, period: slot.week.period, periodFrom: slot.week.periodFrom })),
  );

  let expectedPath = '';
  slots.forEach((slot, index) => {
    if (!slot.point) return;
    const y = levelY(slot.point.expected);
    expectedPath += `${expectedPath === '' ? 'M' : ' L'}${slotX(index)} ${y} L${slotX(index) + step} ${y}`;
  });

  const firstPending = slots.findIndex((slot) => slot.point === null);
  const hovered = hover === null ? null : (slots[hover]?.point ?? null);
  const hoverX = hover === null ? 0 : (centerX(hover) / WIDTH) * 100;

  return (
    <div className="relative min-w-[440px]">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="group"
        aria-label={label}
        className="block h-auto w-full overflow-visible"
      >
        <rect x={LEFT} y={18} width={RIGHT - LEFT} height={38} rx={6} fill="var(--muted)" />
        {levels.map((level) => (
          <line
            key={level}
            x1={LEFT}
            x2={RIGHT}
            y1={levelY(level)}
            y2={levelY(level)}
            stroke={level === 0 ? 'var(--muted-foreground)' : 'var(--border)'}
            strokeOpacity={level === 0 ? 0.5 : 1}
          />
        ))}
        {groups.slice(1).map((group) => (
          <line
            key={group.periodFrom}
            x1={slotX(group.items[0]!.index)}
            x2={slotX(group.items[0]!.index)}
            y1={64}
            y2={244}
            stroke="var(--border)"
          />
        ))}
        {expectedPath !== '' && <path d={expectedPath} fill="none" stroke="var(--chart-1)" strokeWidth={2} />}
        {hover !== null && (
          <line
            x1={centerX(hover)}
            x2={centerX(hover)}
            y1={18}
            y2={244}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.6}
          />
        )}
        {slots.map((slot, index) =>
          slot.point ? (
            <g key={slot.week.key}>
              <circle
                cx={centerX(index)}
                cy={pointY(slot.point)}
                r={5}
                strokeWidth={2}
                fill={typeof slot.point.inferred === 'number' ? 'var(--chart-2)' : 'var(--card)'}
                stroke={typeof slot.point.inferred === 'number' ? 'var(--card)' : 'var(--chart-2)'}
              />
              {/* El contorno de INFERRED_CONTOUR, por fuera del trazo de 2 px. */}
              <circle
                cx={centerX(index)}
                cy={pointY(slot.point)}
                r={6}
                strokeWidth={1}
                fill="none"
                className="stroke-foreground dark:hidden"
              />
            </g>
          ) : null,
        )}
        {slots.map((slot, index) =>
          slot.point ? (
            <rect
              key={slot.week.key}
              x={slotX(index)}
              y={12}
              width={step}
              height={240}
              fill="transparent"
              // role=img: sin rol, el aria-label de un rect puede no llegar al lector.
              role="img"
              tabIndex={0}
              aria-label={pointAria(slot.point)}
              className="focus-visible:stroke-ring focus-visible:stroke-2 focus-visible:outline-hidden"
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(index)}
              onBlur={() => setHover(null)}
            />
          ) : null,
        )}
      </svg>
      <AxisLabel x={LEFT - 8} y={UNKNOWN_Y} align="end">
        desconocido
      </AxisLabel>
      {levels.map((level) => (
        <AxisLabel key={level} x={LEFT - 8} y={levelY(level)} align="end">
          nivel {level}
        </AxisLabel>
      ))}
      {slots.map((slot, index) => (
        <AxisLabel key={slot.week.key} x={centerX(index)} y={258}>
          S{slot.week.week}
        </AxisLabel>
      ))}
      {groups.map((group) => {
        const first = group.items[0]!.index;
        const last = group.items.at(-1)!.index;
        return (
          <AxisLabel key={group.periodFrom} x={(slotX(first) + slotX(last) + step) / 2} y={280} strong>
            {group.period}
          </AxisLabel>
        );
      })}
      {firstPending >= 0 && pendingWeeks > 0 && (
        <AxisLabel x={(centerX(firstPending) + centerX(slots.length - 1)) / 2} y={HEIGHT * 0.517} background>
          {pendingWeeks === 1 ? '1 semana pendiente' : `${pendingWeeks} semanas pendientes`}
        </AxisLabel>
      )}
      {hovered && hover !== null && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 z-10 min-w-36 -translate-y-1/2 rounded-lg border bg-popover px-2.5 py-2 text-xs shadow-lg"
          style={hoverX <= 60 ? { left: `${hoverX}%`, marginLeft: 14 } : { right: `${100 - hoverX}%`, marginRight: 14 }}
        >
          <div className="mb-1.5 font-[510] text-foreground">
            {hovered.period} · S{hovered.week} · {hovered.window}
          </div>
          <TooltipRow label="Esperado" swatch={<span className="h-0.5 w-3 rounded-full bg-chart-1" />}>
            {hovered.expected}
          </TooltipRow>
          <TooltipRow
            label="Inferido"
            swatch={<span className={cn('size-2 rounded-full bg-chart-2', INFERRED_CONTOUR)} />}
          >
            {hovered.inferred}
          </TooltipRow>
          {hovered.confidence !== null && (
            <TooltipRow label="Confianza" mono={false}>
              {CONFIDENCE_LABELS[hovered.confidence]}
            </TooltipRow>
          )}
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t pt-1.5">
            <span className="text-muted-foreground">Resultado</span>
            <ResultBadge result={hovered.result} />
          </div>
        </div>
      )}
    </div>
  );
}

function pointAria(point: StabilityPoint): string {
  const confidence = point.confidence === null ? '' : `, confianza ${CONFIDENCE_LABELS[point.confidence]}`;
  return `${point.period}, semana ${point.week}: esperado ${point.expected}, inferido ${point.inferred}${confidence}; ${RESULT_LABELS[point.result]}`;
}

/** Una fila de la ventana flotante; los niveles van en mono y la confianza, que es una palabra, en la fuente normal. */
function TooltipRow({
  label,
  swatch,
  mono = true,
  children,
}: {
  label: string;
  swatch?: ReactNode;
  mono?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 [&+&]:mt-1">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {swatch}
        {label}
      </span>
      <span className={cn('font-[510] text-foreground tabular-nums', mono && 'font-mono')}>{children}</span>
    </div>
  );
}

function AxisLabel({
  x,
  y,
  align = 'center',
  strong = false,
  background = false,
  children,
}: {
  x: number;
  y: number;
  align?: 'center' | 'end';
  strong?: boolean;
  background?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute leading-none whitespace-nowrap tabular-nums',
        align === 'end' ? '-translate-x-full -translate-y-1/2' : '-translate-x-1/2 -translate-y-1/2',
        strong ? 'text-xs font-[590] text-foreground' : 'text-[11px] text-muted-foreground',
        background && 'bg-card px-1.5',
      )}
      style={{ left: pct(x, WIDTH), top: pct(y, HEIGHT) }}
    >
      {children}
    </span>
  );
}

function StabilityTable({ points }: { points: readonly StabilityPoint[] }) {
  return (
    <div className="mt-3.5">
      <Table label="Tabla de la estabilidad">
        <TableHeader>
          <TableRow>
            <TableHead className="pr-2.5 pl-5.5">Semana</TableHead>
            <TableHead className="px-2.5 text-right">Esperado</TableHead>
            <TableHead className="px-2.5 text-right">Inferido</TableHead>
            <TableHead className="px-2.5">Confianza</TableHead>
            <TableHead className="px-2.5 text-right">Cobertura</TableHead>
            <TableHead className="pl-2.5 pr-5">Resultado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {points.map((point) => (
            <TableRow key={point.key}>
              <TableCell className="pr-2.5 pl-5.5">
                <span className="flex flex-col gap-0.5">
                  <span className="font-[510]">
                    {point.period} · S{point.week}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">{point.window}</span>
                </span>
              </TableCell>
              <TableCell className="px-2.5 text-right tabular-nums">{point.expected}</TableCell>
              <TableCell className="px-2.5 text-right">
                {typeof point.inferred === 'number' ? (
                  <span className="tabular-nums">{point.inferred}</span>
                ) : (
                  <Badge variant="unknown">desconocido</Badge>
                )}
              </TableCell>
              <TableCell className="px-2.5">
                {point.confidence === null ? (
                  <>
                    <span aria-hidden="true" className="text-muted-foreground">
                      —
                    </span>
                    <span className="sr-only">sin nivel, no hay confianza que dar</span>
                  </>
                ) : (
                  CONFIDENCE_LABELS[point.confidence]
                )}
              </TableCell>
              <TableCell className="px-2.5 text-right tabular-nums">{formatShare(point.coverage)}</TableCell>
              <TableCell className="pl-2.5 pr-5">
                <ResultBadge result={point.result} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// ── Confusión ─────────────────────────────────────────────────────────────────

/** La rampa secuencial compartida con las demás gráficas; la tinta cambia con el fondo en cada tema. */
const HEAT_CLASSES: Record<ConfusionCell['bucket'], string> = {
  0: 'bg-muted/50 text-muted-foreground',
  1: 'bg-heat-1 text-[#0b0b0b] dark:text-white',
  2: 'bg-heat-2 text-[#0b0b0b] dark:text-white',
  3: 'bg-heat-3 text-white dark:text-[#0b0b0b]',
  4: 'bg-heat-4 text-white dark:text-[#0b0b0b]',
};

function ConfusionCard({
  summary,
  rows,
  weeksCompared,
  simulated,
}: {
  summary: ComparisonResponse['real'];
  rows: Parameters<typeof confusionFootnote>[0];
  weeksCompared: number;
  simulated: boolean;
}) {
  const matrix = confusionMatrix(summary);
  return (
    <Card className="gap-0 py-0" role="region" aria-labelledby="confusion-title">
      <CardHead
        id="confusion-title"
        title="Confusión"
        meta={
          <Meta>
            todos los servicios · {matrix.total} {matrix.total === 1 ? 'comparación' : 'comparaciones'}
          </Meta>
        }
        actions={simulated ? <SimulatedBadge /> : undefined}
      />
      <div className="flex flex-1 flex-col gap-2.5 px-5.5 pt-3 pb-4">
        <table className="-mx-1 w-[calc(100%+8px)] table-fixed border-separate border-spacing-1">
          <caption className="sr-only">
            Comparaciones por nivel esperado (filas) e inferido (columnas), todos los servicios
          </caption>
          <thead className="text-xs font-[510] text-muted-foreground">
            <tr>
              {/* Estrecha, como el tablero: «esperado» desborda hacia la derecha y las celdas ganan ancho. */}
              <td aria-hidden="true" className="w-7 overflow-visible pb-0.5 align-bottom whitespace-nowrap">
                esperado
              </td>
              {/* Sin <colgroup> no vale scope="colgroup": cada nivel dice «inferido» a los lectores de pantalla. */}
              <th colSpan={matrix.levels.length} aria-hidden="true" className="pb-0.5 font-[510]">
                inferido
              </th>
              {matrix.hasUnknown && (
                <th rowSpan={2} scope="col" className="pb-0.5 align-bottom font-[510]">
                  desconocido
                </th>
              )}
            </tr>
            <tr>
              <td />
              {matrix.levels.map((level) => (
                <th key={level} scope="col" className="pb-0.5 font-[510]">
                  <span className="sr-only">inferido </span>
                  {level}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.expected}>
                <th scope="row" className="text-left text-xs font-[510] whitespace-nowrap text-muted-foreground">
                  <span className="sr-only">esperado </span>
                  {row.expected}
                </th>
                {row.cells.map((cell) => (
                  <td key={String(cell.inferred)}>
                    <div
                      className={cn(
                        'relative grid h-12 place-items-center rounded-sm text-[13px] font-[590] tabular-nums',
                        HEAT_CLASSES[cell.bucket],
                      )}
                    >
                      <span className="flex items-center gap-1">
                        {cell.count}
                        {cell.hit && <CheckIcon aria-hidden="true" className="size-3.5" />}
                        <span className="sr-only">
                          {cell.count === 1 ? ' comparación' : ' comparaciones'}
                          {cell.hit ? ', acierto' : cell.wrong ? ', nivel equivocado' : ''}
                        </span>
                      </span>
                      {cell.wrong && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.25 right-1.25 size-1.5 rounded-full bg-destructive-mark shadow-[0_0_0_1.5px_var(--card)]"
                        />
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <span className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CheckIcon aria-hidden="true" className="size-3" />
            acierto
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-destructive-mark" />
            nivel equivocado
          </span>
          <span>más intenso = más comparaciones</span>
        </span>
      </div>
      <p className="m-0 border-t px-5.5 py-2.5 text-xs text-muted-foreground">
        {confusionFootnote(rows, weeksCompared)}
      </p>
    </Card>
  );
}

// ── Cambios de nivel ──────────────────────────────────────────────────────────

const CHANGE_COLUMNS: { key: ChangeSortKey; label: string; className?: string }[] = [
  { key: 'service', label: 'Servicio', className: 'pr-3.5 pl-5.5' },
  { key: 'period', label: 'Periodo', className: 'px-3.5' },
  { key: 'change', label: 'Cambio', className: 'px-3.5' },
  { key: 'detection', label: 'Detección', className: 'px-3.5' },
  { key: 'stabilization', label: 'Estabilización', className: 'pl-3.5 pr-5.5' },
];

function ChangesCard({
  changes,
  places,
  simulated,
  emptyText,
}: {
  changes: ComparisonResponse['real']['changes'];
  places: ReadonlyMap<string, Place>;
  simulated: boolean;
  emptyText: string;
}) {
  const [sort, setSort] = useState<{ key: ChangeSortKey; direction: SortDirection }>({
    key: 'period',
    direction: 'asc',
  });
  const toggleSort = (key: ChangeSortKey) =>
    setSort((previous) => ({
      key,
      direction: previous.key === key && previous.direction === 'asc' ? 'desc' : 'asc',
    }));
  const rows = changeRows(changes, places, sort.key, sort.direction);
  return (
    <Card className="min-w-0 gap-0 py-0" role="region" aria-labelledby="changes-title">
      <CardHead
        id="changes-title"
        title="Cambios de nivel entre escenarios"
        meta={<Meta>{changesMeta(changes)}</Meta>}
        actions={simulated ? <SimulatedBadge /> : undefined}
      />
      {rows.length === 0 ? (
        <p className="m-0 px-5.5 pt-3.5 pb-5 text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="mt-3">
          <Table label="Tabla de los cambios de nivel">
            <TableHeader>
              <TableRow>
                {CHANGE_COLUMNS.map((column) => (
                  <TableHead
                    key={column.key}
                    className={column.className}
                    aria-sort={sort.key !== column.key ? 'none' : sort.direction === 'asc' ? 'ascending' : 'descending'}
                  >
                    <SortButton
                      label={column.label}
                      active={sort.key === column.key}
                      direction={sort.direction}
                      onClick={() => toggleSort(column.key)}
                    />
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  {/* El lugar se parte en líneas antes que esconder las columnas de la derecha. */}
                  <TableCell className="min-w-48 pr-3.5 pl-5.5 whitespace-normal">
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <ServiceTag size="sm">{row.serviceId}</ServiceTag>
                      <span className="text-muted-foreground">{row.unit}</span>
                    </span>
                  </TableCell>
                  <TableCell className="px-3.5">{row.period}</TableCell>
                  <TableCell className="px-3.5">
                    <span aria-hidden="true" className="inline-flex items-center gap-1.5 font-[590] tabular-nums">
                      {row.previous}
                      <ArrowRightIcon className="size-3 text-muted-foreground" />
                      {row.current}
                    </span>
                    <span className="sr-only">{row.direction}</span>
                  </TableCell>
                  <TableCell className={cn('px-3.5', row.detection === null && 'text-muted-foreground')}>
                    {row.detection ?? 'no se ve'}
                  </TableCell>
                  <TableCell className={cn('pl-3.5 pr-5.5', row.stabilization === null && 'text-muted-foreground')}>
                    {row.stabilization ?? 'no se estabiliza'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

// ── Base real: con datos simulados ────────────────────────────────────────────

function SimulatedInRealCard({ rows }: { rows: ReturnType<typeof simulatedRowsInReal> }) {
  return (
    <Card className="gap-0 py-0" role="region" aria-labelledby="simulated-in-real-title">
      <CardHead
        id="simulated-in-real-title"
        title="Con datos simulados"
        meta={<Meta>no entra en la validación real</Meta>}
        actions={<SimulatedBadge />}
      />
      <div className="mt-3">
        <Table label="Tabla de lo que usa datos simulados">
          <TableHeader>
            <TableRow>
              <TableHead className="pl-5.5">Servicio</TableHead>
              <TableHead>Dónde</TableHead>
              <TableHead className="pr-5.5 text-right">Aciertos</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                <TableCell className="pl-5.5">
                  <span className="inline-flex items-center gap-2">
                    <ServiceTag size="sm" variant="simulated">
                      {row.serviceId}
                    </ServiceTag>
                    {row.shortName}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">{row.place.label}</TableCell>
                <TableCell className="pr-5.5 text-right tabular-nums">
                  {row.hits} de {row.compared}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}

// ── Esqueleto ─────────────────────────────────────────────────────────────────

/** La forma de la sección mientras carga, igual en las dos bases: campaña, 5/7 y 4/8. Sin barras: la gráfica no tiene columnas. */
function ScenariosSkeleton() {
  return (
    <div className="@container flex flex-col gap-5">
      <div className="flex flex-col rounded-xl border bg-card pt-5">
        <Skeleton className="mx-5.5 h-4 w-[30%]" />
        <div className="mt-4 grid grid-cols-2 border-t @3xl:grid-cols-4">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex flex-col gap-2 px-5.5 pt-3.5 pb-4">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-6 w-[35%]" />
              <Skeleton className="h-2 w-[70%]" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-5 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-4.5 rounded-xl border bg-card px-5.5 py-5">
          <Skeleton className="h-4 w-[45%]" />
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-3 w-[55%]" />
              <Skeleton className="h-1.5 w-full" />
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3.5 rounded-xl border bg-card px-5.5 py-5">
          <Skeleton className="h-4 w-[30%]" />
          <Skeleton className="h-60 w-full rounded-md" />
        </div>
      </div>
      <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div className="flex flex-col gap-3.5 rounded-xl border bg-card px-5.5 py-5">
          <Skeleton className="h-4 w-[40%]" />
          <div className="grid grid-cols-4 gap-1">
            {Array.from({ length: 12 }, (_, index) => (
              <Skeleton key={index} className="h-12" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-xl border bg-card px-5.5 py-5">
          <Skeleton className="h-4 w-[35%]" />
          {[90, 70, 82, 64, 76, 58].map((width) => (
            <Skeleton key={width} className="h-3" style={{ width: `${width}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
