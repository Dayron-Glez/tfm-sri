// La evidencia de una unidad (tablero «Evidencia» del lienzo), la misma en la
// página de Servicios y en el panel del resumen: la franja con el nivel, la
// confianza y el acuerdo (o lo que falta para juzgar), una nota si faltan
// datos, por qué (las evidencias de la regla), la escalera de niveles del
// catálogo y las gráficas por días. Todo en neutros: el color queda para los
// datos y para lo simulado (D-105, D-28).
import type { ServiceEvidence } from '@sri/shared/api';
import { CalendarIcon, CheckIcon, InboxIcon } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDays, formatPercent, formatShare, shortPeriodLabel } from '@/format';
import { placeName, type Place } from '@/sections/places';
import {
  canWiden,
  ladderRungs,
  missingCount,
  missingDataNote,
  pendingJudgement,
  whyItems,
  widenedWindow,
  type PendingJudgement,
} from '@/sections/service-view';
import { unitDataOrigin } from '@/sections/summary-view';
import { cn } from 'cn';
import { InfoTip } from './info-tip';
import { DailyChart } from './charts/daily-chart';
import { dailyChartGroups } from './charts/daily-chart-view';
import { ConfidenceBars, LevelDots } from './unit-badges';

type UnitEvidenceData = ServiceEvidence['units'][number];

/** Un periodo de días: `to` es el día siguiente al último. */
export interface Period {
  from: string;
  to: string;
}

interface UnitEvidenceProps {
  evidence: ServiceEvidence;
  unitId: string;
  /** En la página, «Por qué» y la escalera lado a lado y las figuras sin card; en el panel, en una columna y como cards. */
  variant: 'page' | 'panel';
  /** Los nombres del perfil, para las series y la nota de datos. */
  places: ReadonlyMap<string, Place>;
  /** «Ampliar a 14 días»: pide esa ventana. */
  onWiden: (period: Period) => void;
}

const HEADING = 'm-0 text-sm font-[590] tracking-[-0.011em]';
const META = 'text-[13px] whitespace-nowrap text-muted-foreground';

/** La entrada en cascada de cada bloque. */
const enter = (index: number): { className: string; style: CSSProperties } => ({
  className: 'animate-row-in motion-reduce:animate-none',
  style: { animationDelay: `${index * 40}ms` },
});

export function UnitEvidence({ evidence, unitId, variant, places, onWiden }: UnitEvidenceProps) {
  const unit = evidence.units.find((item) => item.unit.id === unitId);
  const name = (installation: string) => placeName(places, installation).label;
  const groups = useMemo(() => (unit ? dailyChartGroups(unit.daily, name) : []), [unit, places]);
  if (!unit) {
    return (
      <p className="text-sm text-muted-foreground">
        Esta unidad no tiene evidencia en este periodo: la regla no la ha evaluado.
      </p>
    );
  }
  const page = variant === 'page';
  const maxLevel = Math.max(0, ...evidence.levels.map((level) => level.level));
  const level = typeof unit.level === 'number' ? unit.level : null;
  const note = missingDataNote(unit.daily, name);
  const origin = unitDataOrigin(evidence.simulation, unit.unit.origin, unit.usesSimulatedData);
  const widened = widenedWindow(evidence);

  return (
    <div className="flex flex-col gap-5">
      {level === null ? (
        <PendingBlock
          id={unitId}
          pending={pendingJudgement(unit.evidence)}
          onWiden={widened ? () => onWiden(widened) : undefined}
          {...enter(0)}
        />
      ) : (
        <StatsStrip
          unit={unit}
          level={level}
          maxLevel={maxLevel}
          highConfidence={evidence.confidenceThresholds.high}
          {...enter(0)}
        />
      )}

      {note && (
        <section className={cn('rounded-xl border px-4 py-3 text-sm', enter(1).className)} style={enter(1).style}>
          <b className="font-[510]">{note.title}</b> <span className="text-muted-foreground">{note.text}</span>
        </section>
      )}

      {/* En la página, la evidencia por días va debajo, a todo el ancho: a su lado, su tabla no cabía (D-119). */}
      <div
        className={cn(
          page ? 'grid items-start gap-6 @2xl:grid-cols-2' : 'flex flex-col gap-5',
          '[&>*]:min-w-0',
          enter(2).className,
        )}
        style={enter(2).style}
      >
        <Why unit={unit} />
        <Ladder evidence={evidence} level={level} />
      </div>

      <section
        className={cn('flex min-w-0 flex-col gap-3.5', enter(3).className)}
        style={enter(3).style}
        aria-labelledby={`daily-${unitId}`}
      >
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 id={`daily-${unitId}`} className={HEADING}>
            Evidencia por días
          </h3>
          <span className={META}>
            {shortPeriodLabel(evidence)} · {formatDays(evidence.days, evidence.simulation)}
          </span>
        </div>
        {groups.length === 0 ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            <InboxIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            Esta unidad no tiene series propias que dibujar.
          </div>
        ) : (
          <div
            className={
              page
                ? 'flex flex-col divide-y [&>*]:py-3.5 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0'
                : 'flex flex-col gap-3'
            }
          >
            {groups.map((group) => (
              <DailyChart
                key={group.key}
                group={group}
                databaseIsSimulation={evidence.simulation}
                unitOrigin={origin}
                framed={!page}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

interface StatsStripProps {
  unit: UnitEvidenceData;
  level: number;
  maxLevel: number;
  /** El acuerdo desde el que la confianza es alta (config/umbrales.yaml). */
  highConfidence: number;
  className: string;
  style: CSSProperties;
}

/** Nivel, confianza y acuerdo en una franja de tres columnas con filetes. */
function StatsStrip({ unit, level, maxLevel, highConfidence, className, style }: StatsStripProps) {
  const agreement = formatPercent(unit.agreement * 100, 1);
  const cell = 'flex min-w-0 flex-col gap-1.5 py-3.5';
  const label = 'flex items-center gap-1 text-xs font-[510] text-muted-foreground';
  const big = 'm-0 inline-flex items-center gap-2 text-xl font-[590] tracking-[-0.02em] tabular-nums';
  return (
    <dl className={cn('m-0 grid grid-cols-3 border-y', className)} style={style}>
      <div className={cn(cell, 'pr-4')}>
        <dt className={label}>Nivel inferido</dt>
        <dd className="m-0">
          <LevelDots level={level} maxLevel={maxLevel} size="lg" />
        </dd>
      </div>
      <div className={cn(cell, 'border-l px-4')}>
        <dt className={label}>Confianza</dt>
        <dd className={big}>
          <ConfidenceBars confidence={unit.confidence} />
          <span className="first-letter:uppercase">{unit.confidence}</span>
        </dd>
      </div>
      <div className={cn(cell, 'border-l pl-4')}>
        <dt className={label}>
          Acuerdo
          <InfoTip label="Qué es el acuerdo" className="grid size-5 place-items-center">
            <span>
              <b>{agreement}</b> de los remuestreos de días dan este mismo nivel. Con el {formatShare(highConfidence)} o
              más, la confianza es alta.
            </span>
          </InfoTip>
        </dt>
        <dd className={big}>{agreement}</dd>
        <div aria-hidden="true" className="relative h-1.5 w-30 max-w-full rounded-full bg-muted">
          <span
            className="absolute inset-y-0 left-0 origin-left animate-grow-x rounded-full bg-foreground motion-reduce:animate-none"
            style={{ width: `${Math.min(1, Math.max(0, unit.agreement)) * 100}%` }}
          />
          <i
            className="absolute -top-[3px] h-3 w-px bg-muted-foreground"
            style={{ left: `${highConfidence * 100}%` }}
          />
        </div>
        <span className="text-xs text-muted-foreground">
          la marca es el {formatShare(highConfidence)}: confianza alta
        </span>
      </div>
    </dl>
  );
}

interface PendingBlockProps {
  id: string;
  pending: PendingJudgement;
  /** Sin él, la ventana ya es de 14 días o más. */
  onWiden: (() => void) | undefined;
  className: string;
  style: CSSProperties;
}

/** «Aún no se puede juzgar»: lo que hay frente a lo que hace falta, o el motivo. */
function PendingBlock({ id, pending, onWiden, className, style }: PendingBlockProps) {
  const missing = missingCount(pending);
  return (
    <section
      className={cn('flex flex-col gap-2.5 rounded-xl border border-dashed px-4 py-3.5', className)}
      style={style}
      aria-labelledby={`pending-${id}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 id={`pending-${id}`} className={HEADING}>
          Aún no se puede juzgar
        </h3>
        <span className={cn(META, 'whitespace-normal')}>{pending.summary}</span>
      </div>
      {pending.need !== null && pending.need > 0 && <Meter pending={pending} need={pending.need} />}
      {pending.reason && <p className="m-0 text-sm leading-normal text-muted-foreground">{pending.reason}</p>}
      {canWiden(pending) && onWiden && (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={onWiden}>
            <CalendarIcon />
            Ampliar a 14 días
          </Button>
          {missing && <span className="text-xs text-muted-foreground">{missing}</span>}
        </div>
      )}
    </section>
  );
}

/** El medidor de lo que hay frente a lo que hace falta: por tramos si se cuenta, continuo si no. */
function Meter({ pending, need }: { pending: PendingJudgement; need: number }) {
  const share = Math.min(1, pending.have / need);
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={need}
      aria-valuenow={Math.min(pending.have, need)}
      aria-label={pending.measure}
      className="flex gap-1"
    >
      {pending.segments === null ? (
        <span className="relative h-1.5 flex-1 rounded-[3px] ring-1 ring-muted-foreground ring-inset">
          <span
            className="absolute inset-y-0 left-0 origin-left animate-grow-x rounded-[3px] bg-foreground motion-reduce:animate-none"
            style={{ width: `${share * 100}%` }}
          />
        </span>
      ) : (
        Array.from({ length: pending.segments }, (_, index) => (
          <i
            key={index}
            className={cn(
              'block h-1.5 flex-1 rounded-[3px]',
              index < pending.have
                ? 'origin-left animate-grow-x bg-foreground motion-reduce:animate-none'
                : 'ring-1 ring-muted-foreground ring-inset',
            )}
            style={index < pending.have ? { animationDelay: `${Math.min(index, 4) * 60}ms` } : undefined}
          />
        ))
      )}
    </div>
  );
}

/** Por qué: cada evidencia con su cifra en una línea y la explicación debajo. */
function Why({ unit }: { unit: UnitEvidenceData }) {
  const items = whyItems(unit.evidence);
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby={`why-${unit.unit.id}`}>
      <h3 id={`why-${unit.unit.id}`} className={HEADING}>
        Por qué
      </h3>
      {items.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">La regla no ha dejado evidencias para esta unidad.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y rounded-xl border p-0">
          {items.map((item) => (
            <li key={item.key} className="flex flex-col gap-0.5 px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-[510]">{item.label}</span>
                <b className="text-[15px] font-[590] tracking-[-0.011em] whitespace-nowrap tabular-nums">
                  {item.value}
                </b>
              </div>
              <span className="text-sm leading-normal text-muted-foreground">{item.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** La escalera de niveles del catálogo: el inferido relleno, los alcanzados con ✓. */
function Ladder({ evidence, level }: { evidence: ServiceEvidence; level: number | null }) {
  const rungs = ladderRungs(evidence.levels, level);
  return (
    <section className="flex flex-col gap-2.5" aria-labelledby={`ladder-${evidence.serviceId}`}>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h3 id={`ladder-${evidence.serviceId}`} className={HEADING}>
          Escalera de niveles
        </h3>
        <span className={META}>{level === null ? 'sin nivel inferido' : `nivel oficial de ${evidence.serviceId}`}</span>
      </div>
      <ol className="m-0 flex list-none flex-col p-0">
        {rungs.map((rung) => (
          <li
            key={rung.level}
            aria-current={rung.state === 'current' ? 'step' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-md px-2 py-2 text-sm',
              rung.state === 'current'
                ? 'bg-muted font-[510] text-foreground ring-1 ring-input ring-inset'
                : rung.state === 'met'
                  ? 'text-foreground'
                  : 'text-muted-foreground',
            )}
          >
            <span
              className={cn(
                'grid size-6 shrink-0 place-items-center rounded-full text-xs tabular-nums',
                rung.state === 'current'
                  ? 'bg-foreground font-[590] text-background'
                  : 'font-[510] ring-1 ring-muted-foreground ring-inset',
              )}
            >
              {rung.level}
            </span>
            <span className="flex-1">{rung.description}</span>
            {rung.state === 'current' && (
              <span className="text-xs font-[510] whitespace-nowrap text-muted-foreground">inferido</span>
            )}
            {rung.state === 'met' && (
              <span className="text-muted-foreground">
                <CheckIcon aria-hidden="true" className="size-3.5" />
                <span className="sr-only">alcanzado</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * La forma de la evidencia mientras carga, la misma que la cargada para que no
 * salte: la franja de cifras, «Por qué» y la escalera (lado a lado en la
 * página) y la gráfica por días a todo el ancho.
 */
export function EvidenceSkeleton({ variant }: { variant: 'page' | 'panel' }) {
  const page = variant === 'page';
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-3 border-y">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className={cn('flex flex-col gap-2 py-3.5', index > 0 && 'border-l pl-4', index < 2 && 'pr-4')}
          >
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-6 w-1/2" />
          </div>
        ))}
      </div>
      <div className={page ? 'grid items-start gap-6 @2xl:grid-cols-2' : 'flex flex-col gap-5'}>
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-16" />
          <div className="flex flex-col divide-y rounded-xl border">
            {[0, 1].map((index) => (
              <div key={index} className="flex flex-col gap-2 px-4 py-3">
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-3 w-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-4 w-36" />
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="flex items-center gap-3 px-2 py-1">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-3.5 flex-1" />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3.5">
        <Skeleton className="h-4 w-2/5" />
        <div className={cn('flex flex-col gap-3', !page && 'rounded-xl border p-4')}>
          <Skeleton className="h-3.5 w-1/3" />
          <div className="flex h-56 items-end gap-2.5 border-b">
            {[45, 70, 55, 85, 40, 60, 75].map((height) => (
              <Skeleton key={height} className="flex-1" style={{ height: `${height}%` }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
