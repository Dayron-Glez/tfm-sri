// Contrato de la API del motor (PLAN §11, fase 5): lo que responde cada ruta.
// La API construye sus respuestas con estos tipos y la web las valida al
// recibirlas, porque para ella son datos externos. Solo depende de zod y del
// modelo, para que la web lo pueda importar sin nada de Node
// (`@sri/shared/api`).
import { z } from 'zod';
import { InstallationTypeSchema, MetricSchema, OriginSchema } from './model.ts';

/** Los mismos estados que `APPLICABILITY_STATES` del motor (D-74); un test comprueba que coinciden. */
export const API_APPLICABILITY_STATES = [
  'not_applicable',
  'not_present',
  'absent_scored_zero',
  'declarative',
  'rule',
  'missing_data',
  'inferable_no_rule',
  'partial',
] as const;
export const ApplicabilityStateSchema = z.enum(API_APPLICABILITY_STATES);

export const PresenceSourceSchema = z.enum(['always', 'installations', 'profile', 'no_installation']);

/** `mixed`: hacen falta a la vez series medidas y simuladas. */
export const DataOriginSchema = z.enum(['measured', 'simulated', 'mixed']);
export type DataOriginView = z.infer<typeof DataOriginSchema>;

export const BuildingListSchema = z
  .object({
    buildings: z.array(
      z
        .object({
          id: z.string(),
          /** Nombre legible; el id si el perfil no lo tiene (D-108). */
          name: z.string(),
          timezone: z.string(),
          zones: z.number().int(),
          installations: z.number().int(),
        })
        .strict(),
    ),
  })
  .strict();
export type BuildingList = z.infer<typeof BuildingListSchema>;

export const ZoneViewSchema = z
  .object({
    id: z.string(),
    kind: z.enum(['interior', 'exterior']),
    floor: z.number().int().nullable(),
    use: z.string().nullable(),
  })
  .strict();

/**
 * - `connected`: tiene adaptador y da datos; `origin` dice si son medidos o
 *   simulados (instalación virtual, D-28).
 * - `declarative`: sin datos, cuenta en el cuestionario (D-24).
 * - `metrics`: lo que mide, según sus mapas; vacío si no tiene series propias.
 * - `name`: el nombre legible del perfil («Calefactor del baño»), o null si
 *   basta el del tipo (D-108).
 * - `fileBackup`: sus huecos se pueden rellenar importando exportaciones con
 *   `pnpm import-exports` (D-97).
 */
export const InstallationViewSchema = z
  .object({
    id: z.string(),
    name: z.string().nullable(),
    type: InstallationTypeSchema,
    zone: z.string(),
    serves: z.array(z.string()),
    origin: OriginSchema,
    connected: z.boolean(),
    declarative: z.boolean(),
    fileBackup: z.boolean(),
    metrics: z.array(MetricSchema),
  })
  .strict();
export type InstallationView = z.infer<typeof InstallationViewSchema>;

export const RuleUnitViewSchema = z
  .object({
    id: z.string(),
    zones: z.array(z.string()),
    origin: DataOriginSchema,
  })
  .strict();
export type RuleUnitView = z.infer<typeof RuleUnitViewSchema>;

/** Lo que falta instalar en una unidad para evaluar la regla con datos medidos. */
export const MissingCapabilityViewSchema = z
  .object({
    metrics: z.array(MetricSchema),
    installationTypes: z.array(InstallationTypeSchema),
    /** `*`: en cualquier parte del edificio. */
    zones: z.array(z.string()),
    count: z.number().int(),
  })
  .strict();

/** El nombre corto del catálogo (`short_es`), para las listas: «Horario de la climatización» (D-108). */
const ShortNameSchema = z.string();

export const ServiceApplicabilityViewSchema = z
  .object({
    serviceId: z.string(),
    name: z.string(),
    shortName: ShortNameSchema,
    domain: z.string(),
    /** El nivel más alto del catálogo (`max_level`): el eje de las gráficas de nivel (D-110). */
    maxLevel: z.number().int(),
    state: ApplicabilityStateSchema,
    presenceSource: PresenceSourceSchema,
    /** Solo en `declarative`: el nivel declarado, o null si falta la respuesta. */
    declaredLevel: z.number().int().nullable(),
    /** Solo en `rule` y `missing_data`: dónde se puede ejecutar la regla y con qué datos. */
    units: z.array(RuleUnitViewSchema),
    /** Alternativas para evaluarla con datos medidos; vacío si ya se puede o si ninguna unidad puede. */
    toInstall: z.array(z.object({ unit: z.string(), missing: z.array(MissingCapabilityViewSchema) }).strict()),
  })
  .strict();
export type ServiceApplicabilityView = z.infer<typeof ServiceApplicabilityViewSchema>;

export const BuildingDetailSchema = z
  .object({
    id: z.string(),
    timezone: z.string(),
    zones: z.array(ZoneViewSchema),
    installations: z.array(InstallationViewSchema),
    domains: z.array(z.object({ id: z.string(), name: z.string() }).strict()),
    services: z.array(ServiceApplicabilityViewSchema),
    /** Los servicios que el motor sabe inferir con una regla, se apliquen o no en este edificio. */
    ruleServices: z.array(z.string()),
    warnings: z.array(z.string()),
  })
  .strict();
export type BuildingDetail = z.infer<typeof BuildingDetailSchema>;

// ── Resultados (estimación, servicio, escenarios y datos) ───────────────────

/** Las bases que puede leer la API: la vivienda y la simulación (D-11). */
export const API_DATABASES = ['sri_real', 'sri_sim'] as const;
export const DatabaseSchema = z.enum(API_DATABASES);
export type ApiDatabase = z.infer<typeof DatabaseSchema>;

/** Un nivel inferido o «desconocido» (la regla no llega a juzgar). */
export const RuleLevelSchema = z.union([z.number().int(), z.literal('desconocido')]);
export const ConfidenceSchema = z.enum(['alta', 'media', 'baja']);
export type Confidence = z.infer<typeof ConfidenceSchema>;

/** La ventana pedida, en días locales: `from` incluido y `to` sin incluir. */
export const WindowQuerySchema = z
  .object({
    database: DatabaseSchema.default('sri_real'),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .strict();
export type WindowQuery = z.infer<typeof WindowQuerySchema>;

export const DatabaseQuerySchema = z.object({ database: DatabaseSchema.default('sri_real') }).strict();

const WindowSchema = {
  building: z.string(),
  database: DatabaseSchema,
  /** La base es de simulación: todo lo que se ve es simulado (D-28). */
  simulation: z.boolean(),
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.number().int(),
};

export const UnitResultSchema = z
  .object({
    serviceId: z.string(),
    unit: RuleUnitViewSchema,
    level: RuleLevelSchema,
    confidence: ConfidenceSchema,
    /** Parte de las submuestras de días con el mismo nivel. */
    agreement: z.number(),
    /** Alguna de las series usadas es simulada (D-28). */
    usesSimulatedData: z.boolean(),
  })
  .strict();
export type UnitResult = z.infer<typeof UnitResultSchema>;

export const SERVICE_STATUSES = ['inferred', 'declared', 'absent_scored_zero', 'not_evaluable', 'excluded'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const EstimateResponseSchema = z
  .object({
    ...WindowSchema,
    /** Estimación del SRI en %, nunca un certificado (D-47); null si nada puntúa. */
    total: z.number().nullable(),
    sriClass: z.string().nullable(),
    /**
     * Las clases del método oficial (catálogo), de menor a mayor: la web dibuja
     * la escala sin fijar los cortes en su código.
     */
    sriClasses: z.array(z.object({ class: z.string(), min: z.number(), max: z.number() }).strict()),
    keyFunctionalities: z.record(z.string(), z.number().nullable()),
    services: z.array(
      z
        .object({
          serviceId: z.string(),
          name: z.string(),
          shortName: ShortNameSchema,
          domain: z.string(),
          status: z.enum(SERVICE_STATUSES),
          levels: z.array(z.number().int()),
          /** El nivel más alto del catálogo: la web dice «3 de 4». */
          maxLevel: z.number().int(),
          usesSimulatedData: z.boolean(),
        })
        .strict(),
    ),
    coverage: z
      .object({
        inferred: z.array(z.string()),
        declared: z.array(z.string()),
        absentScoredZero: z.array(z.string()),
        notEvaluable: z.array(z.string()),
        excluded: z.array(z.string()),
        simulated: z.array(z.string()),
      })
      .strict(),
    results: z.array(UnitResultSchema),
  })
  .strict();
export type EstimateResponse = z.infer<typeof EstimateResponseSchema>;

/**
 * Cómo resume un día cada serie: `mean`, la media; `hours_active`, las horas en que la métrica está
 * activa según `isStepActive` (valor 1, salvo `contact`: la ventana abierta, D-104); `daily_increase`,
 * lo que sube el contador.
 */
export const DAILY_AGGREGATES = ['mean', 'hours_active', 'daily_increase'] as const;
export const DailyAggregateSchema = z.enum(DAILY_AGGREGATES);
export type DailyAggregate = z.infer<typeof DailyAggregateSchema>;

/** Una serie de la evidencia, por días (D-96): nunca por horas. */
export const DailySeriesSchema = z
  .object({
    installation: z.string(),
    metric: MetricSchema,
    origin: OriginSchema,
    aggregate: DailyAggregateSchema,
    unit: z.string(),
    points: z.array(
      z
        .object({
          date: z.iso.date(),
          /** null si el día no tiene ningún dato. */
          value: z.number().nullable(),
          /**
           * Parte del día con datos (0-1). Con huecos, una suma (horas, energía)
           * sale más baja que la real: la web lo marca.
           */
          coverage: z.number().min(0).max(1),
        })
        .strict(),
    ),
  })
  .strict();
export type DailySeries = z.infer<typeof DailySeriesSchema>;

/** Cómo se lee la cifra de una evidencia: una parte (de 0 a 1, en %), un recuento o una cantidad con su unidad. */
export const EvidenceKindSchema = z.enum(['share', 'count', 'quantity']);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const ServiceEvidenceSchema = z
  .object({
    ...WindowSchema,
    serviceId: z.string(),
    name: z.string(),
    shortName: ShortNameSchema,
    domain: z.string(),
    levels: z.array(z.object({ level: z.number().int(), description: z.string() }).strict()),
    /** Desde qué acuerdo es alta la confianza (config/umbrales.yaml): la web marca el corte en el acuerdo. */
    confidenceThresholds: z.object({ high: z.number() }).strict(),
    units: z.array(
      UnitResultSchema.extend({
        evidence: z.array(
          z
            .object({
              kpi: z.string(),
              value: z.number().nullable(),
              kind: EvidenceKindSchema,
              /** La unidad de una cantidad (h, min, ppm, °C, kWh). */
              unit: z.string().optional(),
              explanation: z.string(),
              /**
               * Lo que tiene que llegar a valer el KPI para que la regla juzgue. Solo en la
               * evidencia que deja la unidad en «desconocido» por no llegar (5 días con arranques).
               */
              required: z.number().optional(),
            })
            .strict(),
        ),
        daily: z.array(DailySeriesSchema),
      }).strict(),
    ),
  })
  .strict();
export type ServiceEvidence = z.infer<typeof ServiceEvidenceSchema>;

const LevelChangeSchema = z
  .object({
    serviceId: z.string(),
    unitId: z.string(),
    previous: z.number().int(),
    current: z.number().int(),
    direction: z.enum(['up', 'down']),
    /** Nombre corto del periodo del diario («Escenario 1») y su primer día, que lo identifica. */
    period: z.string(),
    periodFrom: z.iso.date(),
    weeksCompared: z.number().int(),
    detectionWeek: z.number().int().nullable(),
    stabilizationWeek: z.number().int().nullable(),
  })
  .strict();

const ComparisonSummarySchema = z
  .object({
    services: z.array(
      z
        .object({
          serviceId: z.string(),
          compared: z.number().int(),
          hits: z.number().int(),
          accuracy: z.number(),
          confusion: z.array(
            z.object({ expected: z.number().int(), inferred: RuleLevelSchema, count: z.number().int() }).strict(),
          ),
        })
        .strict(),
    ),
    changes: z.array(LevelChangeSchema),
  })
  .strict();

/**
 * Por debajo de esta cobertura, una comparación tiene pocos datos: la frontera
 * de `sri compare` y de la web, que así no se separan (D-98, D-110).
 */
export const LOW_DATA_COVERAGE = 0.9;

/** Una semana de la campaña que aún no ha acabado en la base real (D-110). */
const PendingWeekSchema = z
  .object({
    period: z.string(),
    periodFrom: z.iso.date(),
    week: z.number().int(),
    /** Primer y último día de la semana. */
    first: z.iso.date(),
    last: z.iso.date(),
    /** El día en que se compara: el siguiente al último, cuando la semana ya ha acabado. */
    comparedOn: z.iso.date(),
  })
  .strict();
export type PendingWeek = z.infer<typeof PendingWeekSchema>;

export const ComparisonResponseSchema = z
  .object({
    building: z.string(),
    database: DatabaseSchema,
    simulation: z.boolean(),
    /** Las semanas que aún no han acabado en la base real, en orden, con la fecha en que se comparan (D-110). */
    pending: z.array(PendingWeekSchema),
    rows: z.array(
      z
        .object({
          /** «Referencia», «Escenario 1»… y su primer día, que lo identifica. */
          period: z.string(),
          periodFrom: z.iso.date(),
          week: z.number().int(),
          /** Primer día de la semana (D-110). */
          first: z.iso.date(),
          /** Primer día de la ventana acumulada y último día de la semana (D-93). */
          windowFirst: z.iso.date(),
          last: z.iso.date(),
          serviceId: z.string(),
          unitId: z.string(),
          expected: z.number().int(),
          inferred: RuleLevelSchema,
          confidence: ConfidenceSchema,
          hit: z.boolean(),
          simulated: z.boolean(),
          /** Parte de la ventana con datos en las series de la regla, de 0 a 1 (D-98, D-110). */
          dataCoverage: z.number().min(0).max(1),
        })
        .strict(),
    ),
    /** Sin ninguna unidad con datos simulados (D-28). */
    real: ComparisonSummarySchema,
    simulated: ComparisonSummarySchema,
  })
  .strict();
export type ComparisonResponse = z.infer<typeof ComparisonResponseSchema>;

export const SOURCE_STATES = ['reading', 'network-down', 'device-down', 'unknown-down'] as const;
export type SourceState = (typeof SOURCE_STATES)[number];

export const DataStatusResponseSchema = z
  .object({
    building: z.string(),
    database: DatabaseSchema,
    /** Hay registro de los cortes de red: sin él, todos los huecos salen como inesperados (D-70). */
    sourceStates: z.boolean(),
    /** Las últimas 24 h. */
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    series: z.array(
      z
        .object({
          installation: z.string(),
          metric: MetricSchema,
          origin: OriginSchema,
          connector: z.string(),
          samples: z.number().int(),
          suspectSamples: z.number().int(),
          /** El último dato, a la hora (D-96); null si no hay ninguno. */
          lastAt: z.iso.datetime().nullable(),
          gaps: z.number().int(),
          largestGapSeconds: z.number().nullable(),
          externalGaps: z.number().int(),
          sourceState: z.enum(SOURCE_STATES).nullable(),
        })
        .strict(),
    ),
  })
  .strict();
export type DataStatusResponse = z.infer<typeof DataStatusResponseSchema>;

/** Respuesta de error de cualquier ruta. */
export const ApiErrorSchema = z.object({ error: z.string() }).strict();
export type ApiError = z.infer<typeof ApiErrorSchema>;
