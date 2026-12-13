// Las consultas de la web, una por ruta de la API (D-96, D-103). TanStack Query
// guarda cada respuesta por su clave: volver a una vista ya vista es inmediato,
// y al recalcular se sigue viendo el resultado anterior mientras llega el nuevo.
//
// Todas las claves de un edificio empiezan por ['building', id]: «Recalcular»
// invalida ese prefijo y nada más.
import {
  BuildingDetailSchema,
  BuildingListSchema,
  ComparisonResponseSchema,
  DataStatusResponseSchema,
  EstimateResponseSchema,
  ServiceEvidenceSchema,
} from '@sri/shared/api';
import { QueryClient, queryOptions, useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { recalcOutcome, type RecalcOutcome } from '../components/sri/recalc-view.ts';
import { ApiUnavailableError, apiGet, apiPost, windowParams, type Selection } from './client.ts';
import { sameButWindow } from './window-queries.ts';

/** Cada cuánto se vuelve a probar una consulta que falló porque la API no estaba en marcha. */
export const API_DOWN_RETRY_MS = 10_000;

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Los resultados solo cambian al recalcular, que invalida su edificio.
        staleTime: Infinity,
        refetchOnWindowFocus: false,
        // Solo se reintenta lo que puede arreglarse solo: la API apagada, cada
        // 10 s hasta que vuelva. Mientras, la consulta sigue pendiente y
        // `failureReason` dice por qué. Un error de la API o del contrato
        // saldría igual la segunda vez: no se reintenta.
        retry: (_failures, error) => error instanceof ApiUnavailableError,
        retryDelay: API_DOWN_RETRY_MS,
      },
    },
  });
}

/**
 * Si la API no responde: alguna consulta en pantalla está reintentando porque
 * no estaba en marcha. Sale de la caché de las consultas, sin estado aparte.
 */
export function useApiDown(): boolean {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () =>
      cache.findAll({ type: 'active' }).some((query) => query.state.fetchFailureReason instanceof ApiUnavailableError),
  );
}

/**
 * «Probar ahora»: vuelve a pedir ya las consultas que esperan a la API sin
 * resultado. refetch() no sirve: mientras el reintento automático espera sus
 * 10 s, devuelve esa misma espera. Las que tienen un resultado anterior no se
 * tocan: reiniciarlas lo borraría.
 */
export function useRetryApiNow(): () => void {
  const client = useQueryClient();
  return () =>
    void client.resetQueries({
      predicate: (query) =>
        query.state.data === undefined && query.state.fetchFailureReason instanceof ApiUnavailableError,
    });
}

const buildingKey = (building: string) => ['building', building] as const;

export const buildingsQuery = () =>
  queryOptions({
    queryKey: ['building-list'],
    queryFn: ({ signal }) => apiGet('/buildings', {}, BuildingListSchema, signal),
  });

export const buildingDetailQuery = (building: string) =>
  queryOptions({
    queryKey: [...buildingKey(building), 'detail'],
    queryFn: ({ signal }) => apiGet(`/buildings/${building}`, {}, BuildingDetailSchema, signal),
  });

/**
 * Mientras se calcula otra ventana, se sigue viendo el resultado de la anterior, atenuado (D-126): solo si es
 * la misma consulta salvo la ventana. Con otro edificio o con otra base sería de otra cosa: esqueleto.
 */
const keepPreviousWindow =
  (key: QueryKey) =>
  <Data>(previous: Data | undefined, previousQuery: { queryKey: QueryKey } | undefined): Data | undefined =>
    previousQuery !== undefined && sameButWindow(previousQuery.queryKey, key) ? previous : undefined;

export const estimateQuery = (selection: Selection) => {
  const queryKey = [...buildingKey(selection.building), 'estimate', selection.database, selection.from, selection.to];
  return queryOptions({
    queryKey,
    queryFn: ({ signal }) =>
      apiGet(`/buildings/${selection.building}/estimate`, windowParams(selection), EstimateResponseSchema, signal),
    placeholderData: keepPreviousWindow(queryKey),
  });
};

export const serviceEvidenceQuery = (selection: Selection, serviceId: string) => {
  const queryKey = [
    ...buildingKey(selection.building),
    'service',
    serviceId,
    selection.database,
    selection.from,
    selection.to,
  ];
  return queryOptions({
    queryKey,
    queryFn: ({ signal }) =>
      apiGet(
        `/buildings/${selection.building}/services/${serviceId}`,
        windowParams(selection),
        ServiceEvidenceSchema,
        signal,
      ),
    placeholderData: keepPreviousWindow(queryKey),
  });
};

/** Toda la campaña: no depende de la ventana. La primera vez tarda un par de minutos. */
export const comparisonQuery = (selection: Selection) =>
  queryOptions({
    queryKey: [...buildingKey(selection.building), 'comparison', selection.database],
    queryFn: ({ signal }) =>
      apiGet(
        `/buildings/${selection.building}/comparison`,
        { database: selection.database },
        ComparisonResponseSchema,
        signal,
      ),
  });

/** Las últimas 24 h: no depende de la ventana. */
export const dataStatusQuery = (selection: Selection) =>
  queryOptions({
    queryKey: [...buildingKey(selection.building), 'data-status', selection.database],
    queryFn: ({ signal }) =>
      apiGet(
        `/buildings/${selection.building}/data-status`,
        { database: selection.database },
        DataStatusResponseSchema,
        signal,
      ),
  });

/**
 * «Recalcular»: la API vacía lo que tiene calculado del edificio (D-96) y aquí
 * se invalidan sus consultas, que vuelven a pedirse mientras se sigue viendo
 * el resultado anterior. Solo se dice «recalculada» si todas han llegado: un
 * cálculo largo cancelado vuelve a su resultado anterior sin dar error.
 */
/** `building`: su id para la API y su nombre para el aviso (D-108). */
export function useRecalculate(building: { id: string; name: string } | undefined) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<RecalcOutcome> => {
      if (building === undefined) return 'done';
      await apiPost(`/buildings/${building.id}/refresh`);
      await client.invalidateQueries({ queryKey: buildingKey(building.id) });
      const active = client.getQueryCache().findAll({ queryKey: buildingKey(building.id), type: 'active' });
      return recalcOutcome(active.map((query) => query.state));
    },
    onSuccess: (outcome) => {
      if (outcome === 'cancelled') {
        toast.info('Se dejó de esperar el recálculo', {
          description:
            'El motor termina el cálculo en segundo plano y lo guarda; mientras, se ve el resultado anterior.',
        });
      } else if (outcome === 'failed') {
        toast.error('No se ha podido recalcular', {
          description: 'Alguna consulta ha fallado: se muestra su último resultado.',
        });
      } else {
        toast.success('Estimación recalculada', {
          description: building && `Resultados de ${building.name} calculados de nuevo.`,
        });
      }
    },
    onError: (error) =>
      toast.error('No se ha podido recalcular', {
        description: error instanceof Error ? error.message : String(error),
      }),
  });
}
