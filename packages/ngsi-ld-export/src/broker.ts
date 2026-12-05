// Envío al context broker: alta o actualización por lotes (upsert). Con
// `options=update`, una entidad que ya existe conserva los atributos que no
// llegan en este envío (el último valor de las demás métricas).
import { z } from 'zod';
import type { Entity } from './entities.ts';

/** La respuesta de un upsert con errores parciales (207 Multi-Status). */
const UpsertResultSchema = z.object({
  errors: z
    .array(
      z.object({
        entityId: z.string(),
        error: z.object({ title: z.string(), detail: z.string().optional() }),
      }),
    )
    .default([]),
});

/** Orion-LD admite lotes de hasta unas cien entidades. */
const BATCH_SIZE = 100;

export async function upsertEntities(
  brokerUrl: string,
  entities: readonly Entity[],
  timeoutMilliseconds = 30_000,
): Promise<void> {
  for (let start = 0; start < entities.length; start += BATCH_SIZE) {
    const batch = entities.slice(start, start + BATCH_SIZE);
    const response = await fetch(new URL('/ngsi-ld/v1/entityOperations/upsert?options=update', brokerUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/ld+json' },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(timeoutMilliseconds),
    });
    if (!response.ok) {
      throw new Error(`El broker rechazó el envío (${response.status}): ${(await response.text()).slice(0, 300)}`);
    }
    // 207: unas entidades entran y otras no. Es un error aunque la respuesta sea «ok».
    if (response.status === 207) {
      const result = UpsertResultSchema.parse(await response.json());
      if (result.errors.length > 0) {
        const [first] = result.errors;
        throw new Error(
          `El broker rechazó ${result.errors.length} de ${batch.length} entidades; la primera, ${first?.entityId}: ${first?.error.title} (${first?.error.detail ?? ''})`,
        );
      }
    }
  }
}

/** Si el broker responde: las pruebas de integración se saltan sin él. */
export async function brokerAvailable(brokerUrl: string): Promise<boolean> {
  try {
    const response = await fetch(new URL('/version', brokerUrl), { signal: AbortSignal.timeout(1500) });
    return response.ok;
  } catch {
    return false;
  }
}
