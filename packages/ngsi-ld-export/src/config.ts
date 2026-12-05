// Configuración del exportador (config/ngsi-ld/exportador.yaml), validada con zod.
import { join } from 'node:path';
import { CONFIG_DIR, MetricSchema, readConfigFile, type Metric } from '@sri/shared';
import { z } from 'zod';

const ExporterConfigSchema = z
  .object({
    /** Desactivado por defecto: FIWARE es opcional (D-49). */
    enabled: z.boolean(),
    building: z.string().min(1),
    database: z.enum(['sri_real', 'sri_sim']),
    brokerUrl: z.url(),
    mqttUrl: z.string().startsWith('mqtt://'),
    apiUrl: z.url(),
    flushSeconds: z.number().positive(),
    estimateEverySeconds: z.number().positive(),
    /** Métricas que nunca salen (privacidad, D-25). La ocupación, siempre, la diga o no la configuración. */
    excludedMetrics: z
      .array(MetricSchema)
      .default([])
      .transform((metrics) => [...new Set<Metric>(['occupancy', ...metrics])]),
  })
  .strict();
export type ExporterConfig = z.infer<typeof ExporterConfigSchema>;

export function loadExporterConfig(path?: string): ExporterConfig {
  return readConfigFile(path ?? join(CONFIG_DIR, 'ngsi-ld', 'exportador.yaml'), ExporterConfigSchema);
}

/** El `@context` propio (config/ngsi-ld/context.jsonld), que va dentro de cada entidad. */
const OwnContextSchema = z.object({ '@context': z.record(z.string(), z.unknown()) });

export function loadOwnContext(path: string = join(CONFIG_DIR, 'ngsi-ld', 'context.jsonld')): Record<string, unknown> {
  return readConfigFile(path, OwnContextSchema)['@context'];
}
