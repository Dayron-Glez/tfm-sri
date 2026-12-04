// Lo que se ve mientras carga un recurso o si falla, igual en todas las secciones.
import type { ReactNode } from 'react';
import type { Resource } from '../api/use-resource.ts';

interface ResourceViewProps<Value> {
  resource: Resource<Value>;
  /** Qué se está cargando, para el texto de espera: «la estimación». */
  what: string;
  onRetry?: () => void;
  children: (value: Value) => ReactNode;
}

export function ResourceView<Value>({ resource, what, onRetry, children }: ResourceViewProps<Value>) {
  if (resource.status === 'loading') {
    return (
      <p className="status" role="status">
        Calculando {what}…
      </p>
    );
  }
  if (resource.status === 'error') {
    return (
      <div className="status status-error" role="alert">
        <p>
          No se puede cargar {what}: {resource.message}
        </p>
        {onRetry && (
          <button type="button" onClick={onRetry}>
            Reintentar
          </button>
        )}
      </div>
    );
  }
  return <>{children(resource.value)}</>;
}
