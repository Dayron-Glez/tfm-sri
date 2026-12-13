// Lo que se ve de una consulta, igual en todas las secciones: esqueleto mientras
// carga, el resultado anterior atenuado mientras se recalcula, la API apagada,
// un error con su detalle, o el cálculo largo con su cronómetro y «Cancelar».
// Un cálculo largo que se recalcula lleva encima una barra con su cronómetro y
// «Cancelar», que solo deja de esperar y devuelve el resultado anterior. Las dos
// esperan a LONG_AFTER_MS: lo que sale de la caché no enseña el cronómetro.
import type { UseQueryResult } from '@tanstack/react-query';
import { LoaderCircleIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cn } from 'cn';
import { ApiUnavailableError } from '@/api/client';
import { API_DOWN_RETRY_MS, useRetryApiNow } from '@/api/queries';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatElapsed } from '@/format';
import { FOCUS_TARGET, focusWasLost } from '@/lib/focus';
import { useAnnounce } from './live-region';
import { ApiDownState, CancelledState, ErrorState, LongTaskState, useElapsedSeconds } from './state-view';

interface QueryViewProps<Value> {
  query: UseQueryResult<Value>;
  /** Qué se carga, para los lectores de pantalla y el cálculo largo: «la estimación». */
  what: string;
  /** La forma de la sección mientras carga; sin ella, unas líneas genéricas. */
  skeleton?: ReactNode;
  /**
   * Para los cálculos que tardan minutos: si la espera pasa de LONG_AFTER_MS,
   * el cronómetro y «Cancelar», que deja de esperar, en lugar del esqueleto.
   */
  onCancel?: () => void;
  /** El texto del cálculo largo: qué hace el motor y qué pasa si se cancela. */
  longDescription?: string;
  /** Lo que dice la barra del recálculo, más corto que `what` porque va en una línea: «la comparación». */
  recalcWhat?: string;
  /**
   * La ventana que se calcula, si la consulta depende de ella: mientras llega, se ve el resultado de la
   * anterior y la barra dice cuál se calcula (D-126).
   */
  windowLabel?: string | undefined;
  children: (value: Value) => ReactNode;
}

export function QueryView<Value>({
  query,
  what,
  skeleton,
  onCancel,
  longDescription,
  recalcWhat = what,
  windowLabel,
  children,
}: QueryViewProps<Value>) {
  const retry = () => void query.refetch();
  const [checking, startCheck] = useManualCheck(query);
  const retryApiNow = useRetryApiNow();
  // Con la API apagada la consulta sigue pendiente y se reintenta sola (queries.ts).
  const apiDown =
    checking || query.failureReason instanceof ApiUnavailableError || query.error instanceof ApiUnavailableError;
  const longSince = useLongWait(onCancel !== undefined && query.isFetching && !apiDown);
  const refreshing = query.isFetching;
  const showRecalcBar = refreshing && onCancel !== undefined && longSince !== undefined;
  const kind = viewKind(query, apiDown, onCancel !== undefined && longSince !== undefined, showRecalcBar);
  // Con el resultado de otra ventana a la vista no se recalcula: se calcula la nueva.
  const otherWindow = query.isPlaceholderData;
  const recalcMessage = otherWindow
    ? `Calculando ${recalcWhat}${windowLabel === undefined ? '' : ` de ${windowLabel}`}`
    : `Recalculando ${recalcWhat}`;
  // Uno de los dos está montado: el título del estado o el contenido (esqueleto o resultado).
  const stateTitle = useRef<HTMLHeadingElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useStateChange(kind, what, recalcMessage, stateTitle, content);
  // Si el foco está dentro del resultado al recalcular, sigue usable: inert lo echaría al body.
  const [focusWithin, setFocusWithin] = useState(false);
  // Al desmontarse el resultado no llega el blur: se olvida aquí.
  if (focusWithin && kind !== 'result' && kind !== 'recalculating') setFocusWithin(false);

  if (kind === 'cancelled') return <CancelledState onRetry={retry} titleRef={stateTitle} />;
  if (kind === 'api-down') {
    return (
      <ApiDownState
        checking={checking}
        onRetry={() => {
          startCheck();
          retryApiNow();
        }}
        titleRef={stateTitle}
      />
    );
  }
  if (kind === 'long-task' && onCancel) {
    return (
      <LongTaskState
        what={what}
        description={longDescription}
        startedAt={longSince}
        onCancel={onCancel}
        titleRef={stateTitle}
      />
    );
  }
  if (kind === 'loading') {
    return (
      <div ref={content} tabIndex={-1} aria-busy="true" className={FOCUS_TARGET}>
        <span className="sr-only">Cargando {what}…</span>
        {skeleton ?? <SectionSkeleton />}
      </div>
    );
  }
  if (kind === 'error' && query.error) {
    return <ErrorState error={query.error} retrying={query.isFetching} onRetry={retry} titleRef={stateTitle} />;
  }

  // Con resultado. Si se está recalculando, se sigue viendo el anterior, atenuado e inerte para
  // el ratón y el teclado por igual. Las dos cajas crecen para que un estado de una consulta anidada
  // (un vacío de la sección, el cálculo largo de Escenarios) llegue hasta abajo; el esqueleto no.
  const updateFailed = apiDown || (query.isError && !refreshing);
  return (
    <div className={cn('flex flex-1 flex-col', showRecalcBar ? 'gap-5' : 'gap-4')}>
      {updateFailed && (
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>No se ha podido actualizar {what}</AlertTitle>
          <AlertDescription>
            Se muestra el último resultado.{' '}
            {apiDown
              ? `La API del motor no responde: se vuelve a probar cada ${API_DOWN_RETRY_MS / 1000} s.`
              : query.error?.message}
          </AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={retry}>
              <RefreshCwIcon />
              Reintentar
            </Button>
          </AlertAction>
        </Alert>
      )}
      {showRecalcBar && (
        <RecalcBar
          what={recalcWhat}
          windowLabel={otherWindow ? windowLabel : undefined}
          otherWindow={otherWindow}
          startedAt={longSince}
          onCancel={onCancel}
        />
      )}
      <div
        ref={content}
        tabIndex={-1}
        aria-busy={refreshing}
        inert={refreshing && !focusWithin}
        onFocus={() => setFocusWithin(true)}
        onBlur={(event) => setFocusWithin(event.currentTarget.contains(event.relatedTarget))}
        className={cn(FOCUS_TARGET, 'flex flex-1 flex-col transition-opacity', refreshing && 'opacity-50')}
      >
        {children(query.data as Value)}
      </div>
    </div>
  );
}

/** Lo que enseña la consulta: uno de los estados comunes, o el resultado (recalculándose o no). */
type ViewKind = 'cancelled' | 'api-down' | 'long-task' | 'loading' | 'error' | 'recalculating' | 'result';

function viewKind(
  query: UseQueryResult<unknown>,
  apiDown: boolean,
  longWait: boolean,
  showRecalcBar: boolean,
): ViewKind {
  if (query.isPending) {
    // Pendiente y sin pedir: se canceló (o la consulta está desactivada).
    if (query.fetchStatus === 'idle') return 'cancelled';
    if (apiDown) return 'api-down';
    return longWait ? 'long-task' : 'loading';
  }
  if (query.isError && query.data === undefined) return 'error';
  return showRecalcBar ? 'recalculating' : 'result';
}

/**
 * Al pasar de un estado a otro. Si el botón pulsado («Cancelar», «Calcular de
 * nuevo», «Reintentar»…) se ha desmontado con el estado anterior, el foco iría
 * al body: va al título del nuevo, que el lector lee. Si no, el cambio se
 * anuncia sin mover el foco. La API apagada la anuncia el estado del motor
 * (App), una vez para toda la web; cargar y el resultado se ven sin aviso.
 */
function useStateChange(
  kind: ViewKind,
  what: string,
  recalcMessage: string,
  stateTitle: RefObject<HTMLHeadingElement | null>,
  content: RefObject<HTMLDivElement | null>,
) {
  const announce = useAnnounce();
  const shown = useRef(kind);
  // Se lee al pintar el cambio, cuando el botón pulsado aún está en la página; en el efecto ya no.
  const focusedBefore = document.activeElement;
  useEffect(() => {
    if (shown.current === kind) return;
    shown.current = kind;
    const target = stateTitle.current ?? content.current;
    if (target && focusWasLost(focusedBefore)) {
      target.focus({ preventScroll: true });
      return;
    }
    const messages: Partial<Record<ViewKind, string>> = {
      cancelled: 'Cálculo cancelado',
      'long-task': `Calculando ${what}`,
      error: `No se pudo cargar ${what}`,
      recalculating: recalcMessage,
    };
    const message = messages[kind];
    if (message !== undefined) announce(message);
  }, [kind, what, recalcMessage, announce, stateTitle, content, focusedBefore]);
}

/**
 * «Probar ahora» con la API apagada. El intento a mano empieza de cero y
 * TanStack borra el motivo del fallo: sin esto, la vista pasaría a «cargando»
 * y volvería. Dura hasta que el intento falla (llega otro motivo) o la consulta
 * deja de pedir. isFetching no sirve: con los reintentos automáticos está
 * siempre a true.
 */
function useManualCheck(query: UseQueryResult<unknown>): [checking: boolean, start: () => void] {
  const [check, setCheck] = useState<{ failedWith: unknown } | null>(null);
  const checking =
    check !== null && query.isFetching && (query.failureReason === null || query.failureReason === check.failedWith);
  if (check !== null && !checking) setCheck(null);
  return [checking, () => setCheck({ failedWith: query.failureReason })];
}

/** Lo que espera una consulta antes de pasar de «cargando» a cálculo largo (tablero «Estado»). */
const LONG_AFTER_MS = 800;

/**
 * Desde cuándo se espera, pero solo si ya pasa de LONG_AFTER_MS; antes,
 * undefined. Así el cronómetro cuenta desde el principio de la consulta.
 */
function useLongWait(waiting: boolean): number | undefined {
  const [since, setSince] = useState<number | undefined>(() => (waiting ? Date.now() : undefined));
  const [long, setLong] = useState(false);
  // Se ajusta al pintar, no en un efecto: un fotograma con el estado anterior enseñaría el cronómetro de otra espera.
  if (waiting !== (since !== undefined)) {
    setSince(waiting ? Date.now() : undefined);
    setLong(false);
  }
  useEffect(() => {
    if (since === undefined) return;
    const timer = setTimeout(() => setLong(true), since + LONG_AFTER_MS - Date.now());
    return () => clearTimeout(timer);
  }, [since]);
  return long ? since : undefined;
}

/** A partir de aquí, la barra de una ventana nueva explica por qué tarda. */
const SLOW_HINT_SECONDS = 5;

/**
 * Un cálculo largo: cronómetro y «Cancelar», sin tapar el resultado anterior. Con el de otra ventana a la
 * vista, dice cuál se calcula y que lo que se ve es el anterior (D-126).
 */
function RecalcBar({
  what,
  windowLabel,
  otherWindow,
  startedAt,
  onCancel,
}: {
  what: string;
  windowLabel: string | undefined;
  otherWindow: boolean;
  startedAt: number;
  onCancel: () => void;
}) {
  const seconds = useElapsedSeconds(startedAt);
  return (
    <Card size="sm" className="flex-row items-center gap-2.5 px-4 py-2.5 shadow-none">
      <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <span>
          <span className="font-[510]">
            {otherWindow ? 'Calculando' : 'Recalculando'} {what}
          </span>
          {windowLabel !== undefined && <span className="tabular-nums"> · {windowLabel}</span>}{' '}
          {/* Sin anunciar: un número que cambia cada segundo. */}
          <span aria-hidden="true" className="text-muted-foreground tabular-nums">
            {formatElapsed(seconds)}
          </span>
        </span>
        {otherWindow && (
          <span className="text-xs text-muted-foreground">
            Mientras tanto se ve el resultado anterior.
            {seconds >= SLOW_HINT_SECONDS &&
              ' Una ventana nueva puede tardar hasta un minuto la primera vez; después queda guardada.'}
          </span>
        )}
      </span>
      <Button variant="secondary" size="sm" className="shrink-0" onClick={onCancel}>
        Cancelar
      </Button>
    </Card>
  );
}

/** Esqueleto genérico: una tarjeta con un título y unas líneas. */
export function SectionSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-6">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-10 w-1/4" />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
      </div>
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
