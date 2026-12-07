// Lo que se ve de una consulta, igual en todas las secciones: esqueleto mientras
// carga, el resultado anterior atenuado mientras se recalcula, la API apagada,
// un error con su detalle, o el cálculo largo con su cronómetro y «Cancelar».
import type { UseQueryResult } from '@tanstack/react-query';
import { RefreshCwIcon, TriangleAlertIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiUnavailableError } from '@/api/client';
import { API_DOWN_RETRY_MS } from '@/api/queries';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiDownState, CancelledState, ErrorState, LongTaskState } from './state-view';

interface QueryViewProps<Value> {
  query: UseQueryResult<Value>;
  /** Qué se carga, para los lectores de pantalla y el cálculo largo: «la estimación». */
  what: string;
  /** La forma de la sección mientras carga; sin ella, unas líneas genéricas. */
  skeleton?: ReactNode;
  /**
   * Para los cálculos que tardan minutos: en lugar del esqueleto, el
   * cronómetro y «Cancelar», que deja de esperar.
   */
  onCancel?: () => void;
  children: (value: Value) => ReactNode;
}

export function QueryView<Value>({ query, what, skeleton, onCancel, children }: QueryViewProps<Value>) {
  const retry = () => void query.refetch();
  // Con la API apagada la consulta sigue pendiente y se reintenta sola (queries.ts).
  const apiDown = query.failureReason instanceof ApiUnavailableError || query.error instanceof ApiUnavailableError;

  if (query.isPending) {
    // Pendiente y sin pedir: se canceló (o la consulta está desactivada).
    if (query.fetchStatus === 'idle') return <CancelledState onRetry={retry} />;
    if (apiDown) return <ApiDownState onRetry={retry} />;
    if (onCancel) return <LongTaskState what={what} onCancel={onCancel} />;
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
  return (
    <div className="flex flex-col gap-4">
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
      <div
        aria-busy={refreshing}
        className={refreshing ? 'pointer-events-none opacity-50 transition-opacity' : 'transition-opacity'}
      >
        {children(query.data as Value)}
      </div>
    </div>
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
