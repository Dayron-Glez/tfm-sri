// Cliente de la API del motor. Para la web las respuestas son datos externos:
// cada una se valida con su esquema de `@sri/shared/api` (D-96). Un error de la
// API llega con su texto (`{ error }`), que se puede enseñar tal cual.
import { ApiErrorSchema, type ApiDatabase } from '@sri/shared/api';
import type { z } from 'zod';

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Los parámetros de una petición; los que no tienen valor no se envían. */
export type QueryParams = Record<string, string | undefined>;

export function apiUrl(path: string, params: QueryParams = {}): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) query.set(key, value);
  const search = query.toString();
  return `/api${path}${search ? `?${search}` : ''}`;
}

async function request<Schema extends z.ZodType>(
  method: 'GET' | 'POST',
  path: string,
  params: QueryParams,
  schema: Schema | null,
  signal?: AbortSignal,
): Promise<z.infer<Schema> | undefined> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path, params), { method, ...(signal ? { signal } : {}) });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError(0, 'No se puede conectar con la API del motor: ¿está en marcha `pnpm api`?');
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = ApiErrorSchema.safeParse(body);
    throw new ApiRequestError(response.status, parsed.success ? parsed.data.error : `Error ${response.status}`);
  }
  if (schema === null) return undefined;
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new ApiRequestError(response.status, 'La API respondió con una forma inesperada');
  return parsed.data;
}

export async function apiGet<Schema extends z.ZodType>(
  path: string,
  params: QueryParams,
  schema: Schema,
  signal?: AbortSignal,
): Promise<z.infer<Schema>> {
  return (await request('GET', path, params, schema, signal)) as z.infer<Schema>;
}

export async function apiPost(path: string): Promise<void> {
  await request('POST', path, {}, null);
}

/**
 * Lo que eligen los selectores de la cabecera: el edificio, la base y la
 * ventana de días. Sin ventana, la API usa los últimos 7 días completos.
 */
export interface Selection {
  building: string;
  database: ApiDatabase;
  /** Primer día, «AAAA-MM-DD». */
  from?: string;
  /** Día siguiente al último, «AAAA-MM-DD». */
  to?: string;
}

/** Los parámetros de una petición con ventana. */
export function windowParams(selection: Selection): QueryParams {
  return { database: selection.database, from: selection.from, to: selection.to };
}
