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
 */
export const InstallationViewSchema = z
  .object({
    id: z.string(),
    type: InstallationTypeSchema,
    zone: z.string(),
    serves: z.array(z.string()),
    origin: OriginSchema,
    connected: z.boolean(),
    declarative: z.boolean(),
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

export const ServiceApplicabilityViewSchema = z
  .object({
    serviceId: z.string(),
    name: z.string(),
    domain: z.string(),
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
    warnings: z.array(z.string()),
  })
  .strict();
export type BuildingDetail = z.infer<typeof BuildingDetailSchema>;

/** Respuesta de error de cualquier ruta. */
export const ApiErrorSchema = z.object({ error: z.string() }).strict();
export type ApiError = z.infer<typeof ApiErrorSchema>;
