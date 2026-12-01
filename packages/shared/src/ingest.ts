// Ajustes de la ingesta (adaptadores y collector): umbrales y tiempos como
// datos en `config/ingesta.yaml`, no en el código.
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

export const IngestSettingsSchema = z
  .object({
    /** Zigbee2MQTT: por debajo de este `linkquality`, la lectura es `suspect` (D-13). */
    linkqualitySuspectBelow: z.number().int().min(0).max(255),
    /** El collector escribe en la base de datos por lotes, cada tantos segundos. */
    flushSeconds: z.number().positive(),
    /** Cada cuánto se registra el estado de los adaptadores. */
    healthLogSeconds: z.number().positive(),
    modbusTimeoutSeconds: z.number().positive(),
    /** Veces que se repite en la misma conexión una petición Modbus sin respuesta a tiempo (D-71). */
    modbusRetries: z.number().int().min(0),
    httpTimeoutSeconds: z.number().positive(),
    /** Tras una consulta HTTP fallida, se repite cada tantos segundos hasta que sale bien (D-81). */
    httpRetrySeconds: z.number().positive(),
    /** Un hueco es inesperado si supera el intervalo máximo esperado del punto × esta tolerancia. */
    gapTolerance: z.number().min(1),
    /**
     * Un hueco con la red del equipo caída es ajeno al sistema si el resto del
     * hueco (detectar el corte y volver a leer) no pasa de tantos segundos (D-70).
     */
    maxRecoverySeconds: z.number().positive(),
  })
  .strict();
export type IngestSettings = z.infer<typeof IngestSettingsSchema>;

export function loadIngestSettings(path: string = join(CONFIG_DIR, 'ingesta.yaml')): IngestSettings {
  return readConfigFile(path, IngestSettingsSchema);
}
