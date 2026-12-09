// Los estados comunes de una sección (tablero «Estado» del lienzo), sobre Empty
// de shadcn: API apagada, error, cálculo largo y cálculo cancelado. Los vacíos
// propios de cada sección (sin mediciones, sin diario…) usan StateView con su
// ilustración y su texto.
import { CheckIcon, ChevronRightIcon, CircleStopIcon, CopyIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { ApiResponseError, ContractError } from '@/api/client';
import { API_DOWN_RETRY_MS } from '@/api/queries';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Spinner } from '@/components/ui/spinner';
import { formatElapsed } from '@/format';
import type { SectionSituation } from './recalc-view';
import { useReportSectionSituation } from './section-situation';
import {
  ApiDownIllustration,
  CancelledIllustration,
  ErrorIllustration,
  LongTaskIllustration,
} from './state-illustrations';

interface StateViewProps {
  illustration: ReactNode;
  title: string;
  description: ReactNode;
  /** Lo que va entre el texto y los botones: un comando, un cronómetro, el detalle técnico… */
  children?: ReactNode;
  actions?: ReactNode;
  /** Un fallo se anuncia en el acto; lo demás, cuando el lector de pantalla acabe. */
  urgent?: boolean;
  /**
   * Si el estado lleva la acción principal de la vista (un botón default), cuál
   * es: «Recalcular» la cede mientras se vea (recalc-view.ts).
   */
  situation?: SectionSituation;
}

export function StateView({
  illustration,
  title,
  description,
  children,
  actions,
  urgent = false,
  situation,
}: StateViewProps) {
  useReportSectionSituation(situation);
  return (
    <Empty
      role={urgent ? 'alert' : 'status'}
      aria-live={urgent ? 'assertive' : 'polite'}
      className="rounded-xl border border-solid bg-card px-6 py-10"
    >
      <EmptyHeader className="max-w-md">
        <EmptyMedia>{illustration}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {(children !== undefined || actions !== undefined) && (
        <EmptyContent className="max-w-md">
          {children}
          {actions !== undefined && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
        </EmptyContent>
      )}
    </Empty>
  );
}

/** «Reintentar» con su spinner mientras se vuelve a pedir. */
function RetryButton({
  retrying,
  onRetry,
  label = 'Reintentar',
}: {
  retrying: boolean;
  onRetry: () => void;
  label?: string;
}) {
  return (
    <Button onClick={onRetry} disabled={retrying} aria-busy={retrying}>
      {retrying ? <Spinner /> : <RefreshCwIcon />}
      {retrying ? 'Comprobando…' : label}
    </Button>
  );
}

const START_COMMAND = 'pnpm api';

export function ApiDownState({ onRetry }: { onRetry: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(START_COMMAND).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <StateView
      urgent
      situation="api-down"
      illustration={<ApiDownIllustration />}
      title="El motor no está en marcha"
      description={`La web no recibe respuesta de la API del motor. Arráncala en una terminal desde la raíz del repositorio: la web vuelve a probar sola cada ${API_DOWN_RETRY_MS / 1000} s.`}
      // La consulta ya está reintentando sola: el botón solo adelanta el siguiente intento.
      actions={<RetryButton retrying={false} onRetry={onRetry} label="Probar ahora" />}
    >
      <div className="flex w-full max-w-xs items-center gap-2 rounded-lg border bg-muted px-3 py-1.5 font-mono text-sm">
        <span className="text-muted-foreground select-none" aria-hidden="true">
          $
        </span>
        <code className="flex-1 text-left">{START_COMMAND}</code>
        <Button variant="ghost" size="icon-sm" aria-label="Copiar el comando" onClick={() => void copy()}>
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </div>
    </StateView>
  );
}

/** Lo que ayuda a localizar el fallo: el código de la API o dónde no cumple el contrato. */
function technicalDetail(error: Error): string {
  if (error instanceof ApiResponseError) return `${error.name} ${error.status}\n${error.message}`;
  if (error instanceof ContractError) {
    const shown = error.issues.slice(0, MAX_CONTRACT_ISSUES);
    const more = error.issues.length - shown.length;
    return [`${error.name}: ${error.message}`, ...shown, ...(more > 0 ? [`… y ${more} más`] : [])].join('\n');
  }
  return `${error.name}: ${error.message}`;
}

/** Cuántos fallos del contrato se enseñan: el mismo campo que falta en 54 servicios no dice más que en 8. */
const MAX_CONTRACT_ISSUES = 8;

export function ErrorState({ error, retrying, onRetry }: { error: Error; retrying: boolean; onRetry: () => void }) {
  return (
    <StateView
      urgent
      situation="error"
      illustration={<ErrorIllustration />}
      title="No se pudo cargar esta sección"
      description="El resto de la web sigue funcionando. Vuelve a intentarlo; si se repite, el detalle técnico ayuda a localizar el fallo."
      actions={<RetryButton retrying={retrying} onRetry={onRetry} />}
    >
      <Collapsible className="w-full text-left">
        <CollapsibleTrigger className="group/detail flex items-center gap-1 rounded-sm text-sm font-medium text-muted-foreground focus-visible:outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronRightIcon className="size-4 transition-transform group-aria-expanded/detail:rotate-90" />
          Detalle técnico
        </CollapsibleTrigger>
        <CollapsibleContent>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted px-3 py-2 font-mono text-xs whitespace-pre-wrap text-foreground">
            {technicalDetail(error)}
          </pre>
        </CollapsibleContent>
      </Collapsible>
    </StateView>
  );
}

/** Segundos desde `startedAt` (cuando empezó el cálculo); sin él, desde que se montó. */
export function useElapsedSeconds(startedAt?: number): number {
  const [mountedAt] = useState(() => Date.now());
  const since = startedAt ?? mountedAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return Math.max(0, now - since) / 1000;
}

interface LongTaskStateProps {
  /** Qué se calcula: «la comparación de la campaña». */
  what: string;
  /** Qué hace el motor mientras tanto; sin él, que se puede seguir usando la web. */
  description?: string | undefined;
  /** Cuándo empezó la consulta: el cronómetro cuenta desde ahí, no desde que aparece. */
  startedAt?: number | undefined;
  onCancel: () => void;
}

export function LongTaskState({ what, description, startedAt, onCancel }: LongTaskStateProps) {
  const seconds = useElapsedSeconds(startedAt);
  return (
    <StateView
      situation="long-task"
      illustration={<LongTaskIllustration />}
      title={`Calculando ${what}`}
      description={description ?? 'Puedes seguir usando las demás secciones mientras tanto.'}
      actions={
        <Button variant="secondary" onClick={onCancel}>
          <CircleStopIcon />
          Cancelar
        </Button>
      }
    >
      <div className="flex w-full flex-col gap-2.5">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Tiempo transcurrido</span>
          {/* Oculto: dentro de la región viva, un número que cambia cada segundo se anunciaría sin parar. */}
          <span aria-hidden="true" className="text-[28px] font-[590] tracking-[-0.022em] tabular-nums">
            {formatElapsed(seconds)}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`Calculando ${what}`}
          className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <span className="absolute inset-y-0 left-0 w-2/5 rounded-full bg-primary dark:bg-muted-foreground motion-safe:animate-indeterminate motion-reduce:w-full motion-reduce:opacity-40" />
        </div>
        <span className="text-left text-xs text-muted-foreground">
          La primera vez puede tardar unos minutos; después sale de la caché al instante.
        </span>
      </div>
    </StateView>
  );
}

export function CancelledState({ onRetry }: { onRetry: () => void }) {
  return (
    <StateView
      situation="cancelled"
      illustration={<CancelledIllustration />}
      title="Cálculo cancelado"
      description="La web ha dejado de esperar. El motor termina el cálculo en segundo plano y lo guarda en su caché: si lo vuelves a pedir, saldrá antes."
      actions={
        <Button onClick={onRetry}>
          <RefreshCwIcon />
          Calcular de nuevo
        </Button>
      }
    />
  );
}
