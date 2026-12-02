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

const PositiveSchema = z.number().positive();
const NonNegativeSchema = z.number().min(0);

/** Parámetros de los eventos de los KPIs (PLAN §9.3); los umbrales de nivel llegan con las reglas. */
const KpiThresholdsSchema = z
  .object({
    /** Cuándo está en marcha un equipo de climatización. */
    equipment: z
      .object({
        /** Con `power`: por encima de estos vatios. Con `state`, 1. */
        onWatts: NonNegativeSchema,
        /** Las paradas más cortas son ciclos del termostato dentro de una misma marcha. */
        cycleOffSeconds: NonNegativeSchema,
      })
      .strict(),
    'H-1a': z
      .object({
        /** Franjas de uso, si no hay serie del equipo que diga cuándo está en marcha. */
        useBands: z.array(z.string().min(1)).min(1),
      })
      .strict(),
    'MC-3': z
      .object({
        /** Un arranque es una marcha tras al menos este reposo. */
        minOffMinutes: PositiveSchema,
        /** Los arranques hasta tantos minutos después de un corte de luz no cuentan (D-13). */
        afterPowerCutMinutes: NonNegativeSchema,
        /** Un día va «a la hora habitual» si arranca a ± estos minutos. */
        toleranceMinutes: PositiveSchema,
        /** Sin serie del equipo: subida de la temperatura interior, descontada la exterior. */
        temperatureRise: z.object({ degrees: PositiveSchema, minutes: PositiveSchema }).strict(),
      })
      .strict(),
    'DE-2': z
      .object({
        /** Una ventana abierta menos tiempo no da opción a reaccionar, salvo que el equipo pare. */
        minOpenSeconds: NonNegativeSchema,
        /** El equipo «para al abrir» si lo hace antes de estos minutos. */
        maxResponseMinutes: PositiveSchema,
      })
      .strict(),
    'L-1a': z
      .object({
        /** Con `power`: la luz está encendida por encima de estos vatios. */
        onWatts: NonNegativeSchema,
        /** Sin circuito medido: un salto de la iluminancia de al menos tantos lux enciende o apaga la luz. */
        illuminanceStepLux: PositiveSchema,
        /** Luz olvidada: sigue encendida tantos minutos después de quedarse vacía la zona. */
        leftOnMinutes: PositiveSchema,
      })
      .strict(),
    'L-2': z
      .object({
        /** Hay luz natural si el exterior pasa de esta parte de su máximo. */
        daylightShare: z.number().gt(0).lt(1),
        /** Factor de luz natural: este cuantil del cociente interior/exterior con luz natural. */
        daylightQuantile: z.number().gt(0).lt(1),
        /** Hay luz artificial si aporta al menos tantos lux. */
        artificialMinLux: PositiveSchema,
      })
      .strict(),
    'V-1a': z
      .object({
        /** Límite de CO₂, en ppm. */
        limitPpm: PositiveSchema,
        /** Ocupación prolongada: la pendiente del CO₂ solo se mide en ocupaciones de al menos estos minutos. */
        minOccupiedMinutes: PositiveSchema,
      })
      .strict(),
    /** Horas de sol de E-4 y E-3. */
    solar: z
      .object({
        /** Hay sol si la FV pasa de esta parte de su pico del día. */
        sunShare: z.number().gt(0).lt(1),
      })
      .strict(),
    'E-4': z
      .object({
        /** Una carga desplazable está en marcha por encima de estos vatios. */
        onWatts: NonNegativeSchema,
        /** Las pausas más cortas son del mismo ciclo (remojo, centrifugado). */
        cycleGapMinutes: PositiveSchema,
        /** Un día va «a la hora programada» si algún ciclo empieza a ± estos minutos de la habitual. */
        toleranceMinutes: PositiveSchema,
      })
      .strict(),
  })
  .strict();
export type KpiThresholds = z.infer<typeof KpiThresholdsSchema>;

const ShareSchema = z.number().min(0).max(1);
const CountSchema = z.number().int().positive();

/** Umbrales de nivel de cada regla (PLAN §9.3): con qué valor de sus KPIs decide cada nivel. */
const RuleThresholdsSchema = z
  .object({
    'H-1a': z
      .object({
        /** Control por estancia (2): las zonas que sirve el equipo se separan al menos tantos °C. */
        roomControlDegrees: PositiveSchema,
        /** Sin tantas horas de uso con dos zonas medidas a la vez, desconocido. */
        minUseHours: PositiveSchema,
      })
      .strict(),
    'MC-3': z
      .object({
        /** Programado (1): el arranque se aparta como mucho tantos minutos de la hora habitual. */
        maxDispersionMinutes: NonNegativeSchema,
        /** Sin arranques en tantos días, desconocido. */
        minDays: CountSchema,
      })
      .strict(),
    'DE-2': z
      .object({
        /** Combinado (1): el equipo para al abrir en al menos esta parte de las aperturas. */
        minStoppedShare: ShareSchema,
        /** Sin tantas aperturas con el equipo en marcha, desconocido. */
        minEvents: CountSchema,
      })
      .strict(),
    'L-1a': z
      .object({
        /** Automático (2): la luz se olvida encendida como mucho en esta parte de las ausencias. */
        maxLeftOnShare: ShareSchema,
        /** Sin tantas ausencias con la luz encendida, desconocido. */
        minEvents: CountSchema,
      })
      .strict(),
    'L-2': z
      .object({
        /** Regulación (3): la luz artificial baja al menos esto por cada lux natural (pendiente negativa). */
        maxRegulationSlope: z.number().max(0),
        /** Sin tantas horas con luz artificial, desconocido. */
        minLitHours: PositiveSchema,
      })
      .strict(),
    'V-1a': z
      .object({
        /** Por demanda (3): con el p95 del CO₂ bajo el límite, el CO₂ sube como mucho tantas ppm/h en las ocupaciones largas. */
        maxSlopePpmPerHour: NonNegativeSchema,
        /** Sin tantas ocupaciones largas, desconocido. */
        minPeriods: CountSchema,
      })
      .strict(),
    'E-4': z
      .object({
        /** Programado (1): al menos esta parte de los días con un ciclo empieza a la hora habitual... */
        minOnScheduleShare: ShareSchema,
        /** ...y el inicio se aparta como mucho tantos minutos de ella. */
        maxDispersionMinutes: NonNegativeSchema,
        /** Sin ciclos de las cargas desplazables en tantos días, desconocido. */
        minDays: CountSchema,
      })
      .strict(),
    'E-3': z
      .object({
        /** Con control (3): al menos esta parte de la carga sale del excedente de la FV... */
        minSurplusChargeShare: ShareSchema,
        /** ...y al menos esta parte de la descarga es sin sol. */
        minSunlessDischargeShare: ShareSchema,
        /** Con menos energía cargada (kWh), desconocido. */
        minChargedKwh: PositiveSchema,
      })
      .strict(),
  })
  .strict();
export type RuleThresholds = z.infer<typeof RuleThresholdsSchema>;

/** Confianza de cada nivel (D-14, D-85): submuestras de días sin reposición. */
const ConfidenceThresholdsSchema = z
  .object({
    /** Cuántas submuestras se sortean. */
    samples: CountSchema,
    /** Parte de los días de la ventana que entra en cada submuestra. */
    dayShare: z.number().gt(0).lt(1),
    /** Semilla del sorteo: con la misma, la misma confianza. */
    seed: z.number().int().min(0),
    /** Confianza alta: al menos esta parte de las submuestras da el mismo nivel... */
    high: ShareSchema,
    /** ...y media, al menos esta. Por debajo, baja. */
    medium: ShareSchema,
  })
  .strict()
  .refine((confidence) => confidence.medium <= confidence.high, {
    message: 'El corte de la confianza media no puede pasar del de la alta',
    path: ['medium'],
  });
export type ConfidenceThresholds = z.infer<typeof ConfidenceThresholdsSchema>;

export const ThresholdsSchema = z
  .object({
    dataset: DatasetThresholdsSchema,
    kpi: KpiThresholdsSchema,
    rules: RuleThresholdsSchema,
    confidence: ConfidenceThresholdsSchema,
  })
  .strict()
  .superRefine((thresholds, ctx) => {
    const bandIds = new Set(thresholds.dataset.bands.map((band) => band.id));
    thresholds.kpi['H-1a'].useBands.forEach((band, index) => {
      if (!bandIds.has(band)) {
        ctx.addIssue({
          code: 'custom',
          message: `Franja desconocida: ${band}`,
          path: ['kpi', 'H-1a', 'useBands', index],
        });
      }
    });
    if (thresholds.kpi['MC-3'].temperatureRise.minutes % thresholds.dataset.stepMinutes !== 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'La subida se mide en intervalos enteros del dataset',
        path: ['kpi', 'MC-3', 'temperatureRise', 'minutes'],
      });
    }
  });
export type Thresholds = z.infer<typeof ThresholdsSchema>;

export function loadThresholds(path: string = join(CONFIG_DIR, 'umbrales.yaml')): Thresholds {
  return readConfigFile(path, ThresholdsSchema);
}
