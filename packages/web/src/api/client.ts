// Cliente de la API del motor. Para la web las respuestas son datos externos:
// cada una se valida con su esquema de `@sri/shared/api` (D-96). Cada fallo
// tiene su tipo, porque la web enseña cosas distintas para cada uno:
//
// - ApiUnavailableError: la API no está en marcha (fallo de red o el 502 con
//   que responde el proxy de Vite). Se reintenta sola.
// - ApiResponseError: la API respondió con un error (`{ error }`), que se
//   puede enseñar tal cual.
// - ContractError: la respuesta no tiene la forma del contrato.
import { ApiErrorSchema, type ApiDatabase } from '@sri/shared/api';
import type { z } from 'zod';

export class ApiUnavailableError extends Error {
  constructor() {
    super('No se puede conectar con la API del motor: ¿está en marcha `pnpm api`?');
    this.name = 'ApiUnavailableError';
  }
}

export class ApiResponseError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiResponseError';
    this.status = status;
  }
}

export class ContractError extends Error {
  /** Dónde no coincide, para el detalle técnico: «buildings.0.zones: …». */
  readonly issues: string[];

  constructor(path: string, issues: string[]) {
    super(`La API respondió a ${path} con una forma inesperada`);
    this.name = 'ContractError';
    this.issues = issues;
  }
}

/** El proxy de Vite responde 502 cuando no llega a la API. */
const PROXY_UNREACHABLE = 502;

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
    throw new ApiUnavailableError();
  }
  if (response.status === PROXY_UNREACHABLE) throw new ApiUnavailableError();
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const parsed = ApiErrorSchema.safeParse(body);
    throw new ApiResponseError(response.status, parsed.success ? parsed.data.error : `Error ${response.status}`);
  }
  if (schema === null) return undefined;
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ContractError(
      `${method} ${path}`,
      parsed.error.issues.map((issue) => `${issue.path.join('.') || '(raíz)'}: ${issue.message}`),
    );
  }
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
