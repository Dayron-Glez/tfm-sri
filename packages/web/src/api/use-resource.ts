// Carga de un recurso de la API: vuelve a pedirlo cuando cambian sus claves y
// cancela la petición anterior, para que una respuesta lenta no pise a otra
// más reciente. Sin librerías: un `useEffect` con `AbortController`.
import { useCallback, useEffect, useState } from 'react';

export type Resource<Value> =
  { status: 'loading' } | { status: 'ready'; value: Value } | { status: 'error'; message: string };

interface Loaded<Value> {
  /** Las claves con que se pidió: si ya no son las actuales, el valor es de otra selección. */
  keys: string;
  resource: Resource<Value>;
}

export function useResource<Value>(
  load: (signal: AbortSignal) => Promise<Value>,
  keys: readonly unknown[],
): [Resource<Value>, () => void] {
  const currentKeys = JSON.stringify(keys);
  const [loaded, setLoaded] = useState<Loaded<Value> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoaded({ keys: currentKeys, resource: { status: 'loading' } });
    load(controller.signal).then(
      (value) => setLoaded({ keys: currentKeys, resource: { status: 'ready', value } }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : String(error);
        setLoaded({ keys: currentKeys, resource: { status: 'error', message } });
      },
    );
    return () => controller.abort();
    // `load` cambia en cada render: son las claves las que dicen cuándo hay que volver a pedir.
  }, [currentKeys, attempt]);

  // El efecto corre después de pintar: hasta entonces, lo cargado es de las claves anteriores.
  const resource: Resource<Value> = loaded && loaded.keys === currentKeys ? loaded.resource : { status: 'loading' };
  return [resource, reload];
}
