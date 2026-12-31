// Resumen (PLAN §11): la estimación del SRI de la ventana con su clase, las
// funcionalidades clave, la cobertura, los detalles a tener en cuenta y las
// unidades evaluadas con regla. Cada fila abre su evidencia en un panel, sin salir del
// resumen (criterio de la fase 5). Nunca se llama puntuación ni certificado
// (D-47); lo simulado lleva su etiqueta en cada vista (D-28).
import type { BuildingDetail, EstimateResponse } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRightIcon,
  CircleHelpIcon,
  ClipboardListIcon,
  FlaskConicalIcon,
  LightbulbIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { cn } from 'cn';
import { useMemo, useRef, useState } from 'react';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, estimateQuery } from '../api/queries.ts';
import { InfoTip } from '../components/sri/info-tip.tsx';
import { CoverageBar } from '../components/sri/charts/coverage-bar.tsx';
import { KeyFunctionalityBars } from '../components/sri/charts/key-functionality-bars.tsx';
import { ViewToggle, type View } from '../components/sri/charts/chart-frame.tsx';
import { SriClassTable, SriGauge } from '../components/sri/charts/sri-gauge.tsx';
import { CARD_TITLE, CardHeading } from '../components/sri/card-heading.tsx';
import { EvidenceSheet } from '../components/sri/evidence-sheet.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { useReportSectionSituation } from '../components/sri/section-situation.tsx';
import { ServiceTag } from '../components/sri/service-tag.tsx';
import { SimulatedBadge } from '../components/sri/simulated-badge.tsx';
import { StateView } from '../components/sri/state-view.tsx';
import type { Period } from '../components/sri/unit-evidence.tsx';
import { UnitsTable } from '../components/sri/units-table.tsx';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '../components/ui/alert.tsx';
import { Badge } from '../components/ui/badge.tsx';
import { Button } from '../components/ui/button.tsx';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Skeleton } from '../components/ui/skeleton.tsx';
import { formatDays, shortPeriodLabel } from '../format.ts';
import { placeNames, type Place } from './places.ts';
import {
  coverageParts,
  estimateLead,
  onlyDeclared,
  simulatedNote,
  sriClassScale,
  summaryInsights,
  unitRows,
  type Insight,
  type UnitFilter,
  type UnitRow,
} from './summary-view.ts';

interface SummarySectionProps {
  selection: Selection;
  /** El enlace a la evidencia de un servicio en una de sus unidades, en la página de Servicios. */
  serviceHref: (serviceId: string, unitId: string) => string;
  /** Vuelve a los últimos 7 días (quita la ventana elegida). */
  onResetPeriod: () => void;
  /** «Ampliar a 14 días» en el panel: la evidencia de la unidad en Servicios, con esa ventana. */
  onWiden: (row: UnitRow, period: Period) => void;
}

export function SummarySection({ selection, serviceHref, onResetPeriod, onWiden }: SummarySectionProps) {
  const estimate = useQuery(estimateQuery(selection));
  // Los nombres de lugares y dominios salen del perfil; si aún no ha llegado, se ven los ids.
  const detail = useQuery(buildingDetailQuery(selection.building));
  return (
    <QueryView query={estimate} what="la estimación del SRI" skeleton={<SummarySkeleton />}>
      {(value) => (
        <Summary
          estimate={value}
          detail={detail.data}
          selection={selection}
          serviceHref={serviceHref}
          onResetPeriod={onResetPeriod}
          onWiden={onWiden}
        />
      )}
    </QueryView>
  );
}

interface SummaryProps extends SummarySectionProps {
  estimate: EstimateResponse;
  detail: BuildingDetail | undefined;
}

function Summary({ estimate, detail, selection, serviceHref, onResetPeriod, onWiden }: SummaryProps) {
  const [filter, setFilter] = useState<UnitFilter>('all');
  const [openKey, setOpenKey] = useState<string | undefined>(undefined);
  /** Las unidades de la nota que abrió el panel, para recorrerlas desde él. */
  const [sequence, setSequence] = useState<string[] | undefined>(undefined);
  const [gaugeView, setGaugeView] = useState<View>('chart');
  /** Lo que abrió el panel, para devolverle el foco al cerrarlo. */
  const opener = useRef<HTMLElement | null>(null);
  const open = (key: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpenKey(key);
  };
  const places = useMemo(() => (detail ? placeNames(detail) : new Map<string, Place>()), [detail]);
  const rows = useMemo(
    () => unitRows(estimate, places, new Map(detail?.domains.map((domain) => [domain.id, domain.name]) ?? [])),
    [estimate, detail, places],
  );
  const steps = sriClassScale(estimate.sriClasses, estimate.total);
  const parts = coverageParts(estimate.coverage);
  const insights = summaryInsights(rows, estimate.simulation);
  const simulated = simulatedNote(estimate.coverage, estimate.simulation);
  const openRow = rows.find((row) => row.key === openKey);
  const customPeriod = selection.from !== undefined || selection.to !== undefined;
  const noMeasurements = onlyDeclared(estimate.total, rows);
  // Sin mediciones (o sin estimación) en un periodo elegido, la acción de la vista es volver a los
  // últimos 7 días: «Recalcular» deja de ser la principal (D-105).
  useReportSectionSituation(
    (noMeasurements || estimate.total === null) && customPeriod ? 'no-measurements' : undefined,
  );

  // Todas las notas abren el panel; si abarcan varias unidades, se recorren desde él.
  const runInsight = (insight: Insight) => {
    const [first] = insight.keys;
    if (first === undefined) return;
    open(first);
    setSequence(insight.keys.length > 1 ? insight.keys : undefined);
  };
  const position = sequence && openKey ? sequence.indexOf(openKey) : -1;
  const sheetSteps =
    sequence && position >= 0
      ? {
          index: position,
          total: sequence.length,
          onStep: (index: number) => setOpenKey(sequence[index]),
        }
      : undefined;

  if (estimate.total === null) {
    return (
      <div className="flex flex-col gap-5">
        <StateView
          illustration={<CircleHelpIcon className="size-16 text-muted-foreground" aria-hidden="true" />}
          title="Este periodo no tiene estimación del SRI"
          description="Ningún servicio puntúa: las unidades con regla salen «desconocido» y no hay servicios declarados. Por eso no se muestra ningún porcentaje."
          actions={
            customPeriod ? (
              <Button variant="secondary" onClick={onResetPeriod}>
                Ver los últimos 7 días
              </Button>
            ) : undefined
          }
        />
        <CoverageBar parts={parts} simulated={estimate.simulation} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {noMeasurements && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>Sin mediciones que juzguen en este periodo</AlertTitle>
          <AlertDescription>
            Ninguna unidad con regla tiene nivel: la estimación sale solo de los servicios declarados y no dice nada de
            cómo funciona el edificio.
          </AlertDescription>
          {customPeriod && (
            <AlertAction>
              <Button variant="outline" size="sm" onClick={onResetPeriod}>
                Ver los últimos 7 días
              </Button>
            </AlertAction>
          )}
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card size="sm">
          <CardHeader>
            <CardHeading
              title={
                <CardTitle className={cn('flex items-center gap-1.5', CARD_TITLE)}>
                  Estimación del SRI
                  <InfoTip label="Qué es la estimación del SRI" className="self-center" iconClassName="size-4">
                    Calculada con el método oficial del SRI a partir de los datos del edificio y de lo declarado. Es una
                    estimación: no es un certificado oficial.
                  </InfoTip>
                </CardTitle>
              }
              meta={`${shortPeriodLabel(estimate)} · ${formatDays(estimate.days, estimate.simulation)}`}
            />
            <CardAction className="flex items-center gap-1.5">
              {estimate.simulation && <SimulatedBadge title="Toda la base es de simulación (sri_sim)" />}
              {noMeasurements && (
                <Badge variant="warning">
                  <ClipboardListIcon aria-hidden="true" />
                  solo declarados
                </Badge>
              )}
              <ViewToggle title="la estimación del SRI" kind="gauge" view={gaugeView} onChange={setGaugeView} />
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col items-center justify-center gap-4.5 pt-3 pb-1.5">
            {gaugeView === 'chart' ? (
              <SriGauge total={estimate.total} steps={steps} />
            ) : (
              <SriClassTable total={estimate.total} steps={steps} />
            )}
            <p className="max-w-95 text-center text-[13px] leading-normal text-muted-foreground">
              {estimateLead(steps, { databaseIsSimulation: estimate.simulation, onlyDeclared: noMeasurements })}
            </p>
          </CardContent>
        </Card>
        <KeyFunctionalityBars values={estimate.keyFunctionalities} simulated={estimate.simulation} />
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* min-w-0: sin él, la tabla de la cobertura ensanchaba la columna y la página desbordaba en el móvil. */}
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
          <CoverageBar parts={parts} simulated={estimate.simulation} />
          {simulated && (
            <Card size="sm" role="region" aria-label="Servicios con datos simulados">
              <CardContent className="flex flex-row flex-wrap items-center justify-between gap-3">
                <span className="text-[13px] text-muted-foreground">{simulated.text}</span>
                <ul className="flex flex-wrap gap-1.5">
                  {simulated.serviceIds.map((id) => (
                    <ServiceTag key={id} variant="simulated" render={<li />}>
                      {id}
                    </ServiceTag>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
        <Card size="sm" className="lg:col-span-5">
          <CardHeader>
            <CardTitle className={CARD_TITLE}>Detalles a tener en cuenta</CardTitle>
          </CardHeader>
          <CardContent>
            {insights.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nada que destacar en este periodo.</p>
            ) : (
              <ul className="-mx-2.5 flex flex-col divide-y">
                {insights.map((insight) => (
                  <li key={insight.kind}>
                    <button
                      type="button"
                      onClick={() => runInsight(insight)}
                      className="flex w-full items-center gap-3 rounded-md px-2.5 py-3 text-left focus-visible:outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <InsightIcon kind={insight.kind} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-sm leading-[1.4] font-[510] tracking-[-0.01em]">{insight.title}</span>
                        <span className="text-[13px] leading-[1.45] text-muted-foreground">{insight.text}</span>
                      </span>
                      <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <UnitsTable
        rows={rows}
        filter={filter}
        onFilterChange={setFilter}
        selectedKey={openKey}
        onOpen={(row) => {
          setSequence(undefined);
          open(row.key);
        }}
        onResetPeriod={customPeriod ? onResetPeriod : undefined}
      />

      <EvidenceSheet
        selection={selection}
        row={openRow}
        places={places}
        onClose={() => {
          setOpenKey(undefined);
          setSequence(undefined);
        }}
        steps={sheetSteps}
        fullHref={(row: UnitRow) => serviceHref(row.serviceId, row.unitId)}
        onWiden={onWiden}
        returnFocus={opener}
      />
    </div>
  );
}

function InsightIcon({ kind }: { kind: Insight['kind'] }) {
  const { Icon, className } =
    kind === 'best'
      ? // En el teal de la marca, como la caja del icono de la página: el lima queda para la acción principal (D-118).
        { Icon: LightbulbIcon, className: 'bg-brand/10 text-brand' }
      : kind === 'unknown'
        ? { Icon: CircleHelpIcon, className: 'bg-muted text-muted-foreground' }
        : { Icon: FlaskConicalIcon, className: 'bg-simulated/10 text-simulated' };
  return (
    <span className={`grid size-7 shrink-0 place-items-center rounded-md ${className}`} aria-hidden="true">
      <Icon className="size-4" />
    </span>
  );
}

/** La forma del resumen mientras carga. */
function SummarySkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex items-center gap-5 rounded-xl border bg-card p-5">
          <Skeleton className="h-28 w-52 rounded-t-full" />
          <div className="flex flex-1 flex-col gap-2.5">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-7 w-full" />
          </div>
        </div>
        <div className="flex flex-col gap-4 rounded-xl border bg-card p-5">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="flex flex-col gap-3.5 rounded-xl border bg-card p-5 lg:col-span-7">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-5 lg:col-span-5">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-5">
        {[0, 1, 2, 3, 4].map((index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
      </div>
    </div>
  );
}
