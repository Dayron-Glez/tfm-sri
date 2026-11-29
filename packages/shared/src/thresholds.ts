// Umbrales del motor (PLAN §9.3) como datos en `config/umbrales.yaml`. Se
// ajustan con la semana de calibración y se congelan con el tag `reglas-v1` (D-21).
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';

const MINUTES_PER_DAY = 24 * 60;

/** «HH:MM» → minutos desde medianoche; «24:00» cierra el día. */
const ClockTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-4]):[0-5]\d$/, 'Hora como «HH:MM»')
  .transform((text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3)))
  .refine((minutes) => minutes <= MINUTES_PER_DAY, { message: 'Como mucho, «24:00»' });

const BandSchema = z.object({ id: z.string().min(1), from: ClockTimeSchema, to: ClockTimeSchema }).strict();
export type TimeBand = z.infer<typeof BandSchema>;

const DatasetThresholdsSchema = z
  .object({
    /** Paso del remuestreo; divide la hora en partes iguales. */
    stepMinutes: z
      .number()
      .int()
      .positive()
      .refine((minutes) => 60 % minutes === 0, { message: 'Debe dividir la hora (1, 2, 3, 5, 10, 15, 20, 30 o 60)' }),
    /** Corte de luz: `load_power` por debajo de este valor... (D-13) */
    powerCutBelowWatts: z.number().min(0),
    /** ...durante al menos tantos segundos. */
    powerCutMinSeconds: z.number().positive(),
    /** Franjas del día en hora local, seguidas de 00:00 a 24:00. */
    bands: z.array(BandSchema).min(1),
  })
  .strict()
  .superRefine((dataset, ctx) => {
    let expectedFrom = 0;
    dataset.bands.forEach((band, index) => {
      if (band.from !== expectedFrom || band.to <= band.from) {
        ctx.addIssue({
          code: 'custom',
          message: 'Las franjas van seguidas, sin huecos ni solapes',
          path: ['bands', index],
        });
      }
      expectedFrom = band.to;
    });
    if (expectedFrom !== MINUTES_PER_DAY) {
      ctx.addIssue({ code: 'custom', message: 'Las franjas tienen que llegar a 24:00', path: ['bands'] });
    }
  });
export type DatasetThresholds = z.infer<typeof DatasetThresholdsSchema>;

export const ThresholdsSchema = z.object({ dataset: DatasetThresholdsSchema }).strict();
export type Thresholds = z.infer<typeof ThresholdsSchema>;

export function loadThresholds(path: string = join(CONFIG_DIR, 'umbrales.yaml')): Thresholds {
  return readConfigFile(path, ThresholdsSchema);
}
