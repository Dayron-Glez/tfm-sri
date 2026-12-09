// Lo que se ve de una consulta, igual en todas las secciones: esqueleto mientras
// carga, el resultado anterior atenuado mientras se recalcula, la API apagada,
// un error con su detalle, o el cálculo largo con su cronómetro y «Cancelar».
// Un cálculo largo que se recalcula lleva encima una barra con su cronómetro y
// «Cancelar», que solo deja de esperar y devuelve el resultado anterior. Las dos
// esperan a LONG_AFTER_MS: lo que sale de la caché no enseña el cronómetro.
import type { UseQueryResult } from '@tanstack/react-query';
import { LoaderCircleIcon, RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { cn } from 'cn';
import { ApiUnavailableError } from '@/api/client';
import { API_DOWN_RETRY_MS } from '@/api/queries';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatElapsed } from '@/format';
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
  children: (value: Value) => ReactNode;
}

export function QueryView<Value>({
  query,
  what,
  skeleton,
  onCancel,
  longDescription,
  recalcWhat = what,
  children,
}: QueryViewProps<Value>) {
  const retry = () => void query.refetch();
  // Con la API apagada la consulta sigue pendiente y se reintenta sola (queries.ts).
  const apiDown = query.failureReason instanceof ApiUnavailableError || query.error instanceof ApiUnavailableError;
  const longSince = useLongWait(onCancel !== undefined && query.isFetching && !apiDown);

  if (query.isPending) {
    // Pendiente y sin pedir: se canceló (o la consulta está desactivada).
    if (query.fetchStatus === 'idle') return <CancelledState onRetry={retry} />;
    if (apiDown) return <ApiDownState onRetry={retry} />;
    if (onCancel && longSince !== undefined) {
      return <LongTaskState what={what} description={longDescription} startedAt={longSince} onCancel={onCancel} />;
    }
    return (
      <div role="status" aria-busy="true" aria-label={`Cargando ${what}`}>
        {skeleton ?? <SectionSkeleton />}
      </div>
    );
  }

  if (query.isError && query.data === undefined) {
    return <ErrorState error={query.error} retrying={query.isFetching} onRetry={retry} />;
  }

  // Con resultado. Si se está recalculando, se sigue viendo el anterior, atenuado.
  const refreshing = query.isFetching;
  const updateFailed = apiDown || (query.isError && !refreshing);
  const showRecalcBar = refreshing && onCancel !== undefined && longSince !== undefined;
  return (
    <div className={cn('flex flex-col', showRecalcBar ? 'gap-5' : 'gap-4')}>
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
      {showRecalcBar && <RecalcBar what={recalcWhat} startedAt={longSince} onCancel={onCancel} />}
      <div
        aria-busy={refreshing}
        className={refreshing ? 'pointer-events-none opacity-50 transition-opacity' : 'transition-opacity'}
      >
        {children(query.data as Value)}
      </div>
    </div>
  );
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

/** Recalculando un cálculo largo: cronómetro y «Cancelar», sin tapar el resultado anterior. */
function RecalcBar({ what, startedAt, onCancel }: { what: string; startedAt: number; onCancel: () => void }) {
  const seconds = useElapsedSeconds(startedAt);
  return (
    <Card size="sm" className="flex-row items-center gap-2.5 px-4 py-2.5 shadow-none">
      <LoaderCircleIcon aria-hidden="true" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      <span role="status" className="flex-1 text-sm">
        <span className="font-[510]">Recalculando {what}</span> {/* Sin anunciar: un número que cambia cada segundo. */}
        <span aria-hidden="true" className="text-muted-foreground tabular-nums">
          {formatElapsed(seconds)}
        </span>
      </span>
      <Button variant="secondary" size="sm" onClick={onCancel}>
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
