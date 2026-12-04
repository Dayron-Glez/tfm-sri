// Carga de un recurso de la API: vuelve a pedirlo cuando cambian sus claves y
// cancela la petición anterior, para que una respuesta lenta no pise a otra
// más reciente. Sin librerías: un `useEffect` con `AbortController`.
import { useCallback, useEffect, useState } from 'react';

export type Resource<Value> =
  { status: 'loading' } | { status: 'ready'; value: Value } | { status: 'error'; message: string };

export function useResource<Value>(
  load: (signal: AbortSignal) => Promise<Value>,
  keys: readonly unknown[],
): [Resource<Value>, () => void] {
  const [resource, setResource] = useState<Resource<Value>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setResource({ status: 'loading' });
    load(controller.signal).then(
      (value) => setResource({ status: 'ready', value }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setResource({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => controller.abort();
    // `load` cambia en cada render: son las claves las que dicen cuándo hay que volver a pedir.
  }, [...keys, attempt]);

  return [resource, reload];
}
