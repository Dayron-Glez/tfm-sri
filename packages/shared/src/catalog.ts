// Catálogo SRI del método B y tipos de instalación: datos en `config/`. Los
// impactos, las ponderaciones y las clases vienen de la hoja oficial (D-69).
import { join } from 'node:path';
import { z } from 'zod';
import { CONFIG_DIR, readConfigFile } from './load.ts';
import { INSTALLATION_TYPES, InstallationTypeSchema, MetricSchema } from './model.ts';

export const CRITERIA = [
  'energy_efficiency',
  'maintenance_fault_prediction',
  'comfort',
  'convenience',
  'health_wellbeing_accessibility',
  'information_to_occupants',
  'energy_flexibility_storage',
] as const;
export const CriterionSchema = z.enum(CRITERIA);
export type Criterion = z.infer<typeof CriterionSchema>;

export const DOMAINS = [
  'heating',
  'dhw',
  'cooling',
  'ventilation',
  'lighting',
  'dynamic_envelope',
  'electricity',
  'ev_charging',
  'monitoring_control',
] as const;
export const DomainSchema = z.enum(DOMAINS);
export type Domain = z.infer<typeof DomainSchema>;

export const KEY_FUNCTIONALITIES = [
  'energy_performance_operation',
  'response_to_user_needs',
  'energy_flexibility',
] as const;

export const METHOD_B_SERVICE_COUNT = 54;

/** Código oficial de la hoja del SRI, p. ej. H-1a, DHW-2b o MC-13. */
export const ServiceIdSchema = z.string().regex(/^(H|DHW|C|V|L|DE|E|EV|MC)-\d+[a-z]?$/, 'Código de servicio oficial');

/** I inferible, P parcial, D declarativo, N no aplica en general (aportación del TFM). */
export const MEASURABILITY_CLASSES = ['I', 'P', 'D', 'N'] as const;
export const NOT_APPLICABLE_REASONS = ['constructivo', 'instalacion_atipica'] as const;

const LevelSchema = z
  .object({
    level: z.number().int().min(0),
    description_en: z.string().min(1),
    description_es: z.string().min(1),
    impacts: z.record(CriterionSchema, z.number()),
  })
  .strict();

/** Precondición «Always to be assessed» de la hoja: el servicio está presente en cualquier edificio. */
export const ALWAYS_PRESENT = 'always';

/**
 * De qué instalaciones trata el servicio (D-73). Con una lista, está presente si
 * el edificio tiene una instalación de alguno de esos tipos, también declarativa.
 * `[]`: ningún tipo del modelo cumple la precondición, así que está ausente salvo
 * que el perfil diga lo contrario (`presence`).
 */
const PresentWithSchema = z.union([
  z.literal(ALWAYS_PRESENT),
  z
    .array(InstallationTypeSchema)
    .refine((types) => new Set(types).size === types.length, { message: 'Tipo de instalación repetido' }),
]);
export type PresentWith = z.infer<typeof PresentWithSchema>;

const TfmAssessmentSchema = z
  .object({
    class: z.enum(MEASURABILITY_CLASSES),
    n_reason: z.enum(NOT_APPLICABLE_REASONS).optional(),
    max_detectable_level: z.number().int().min(0).nullable(),
    reason: z.string().min(1),
    present_with: PresentWithSchema,
    /** Qué no distingue el tipo de instalación y cuándo corregirlo en el perfil. */
    presence_note: z.string().min(1).optional(),
    reviewed: z.boolean(),
  })
  .strict()
  .refine((assessment) => (assessment.class === 'N') === (assessment.n_reason !== undefined), {
    message: 'n_reason es obligatorio en la clase N y solo en ella',
  })
  // En D y N ningún nivel se distingue con mediciones, así que no hay nivel máximo detectable (D-72).
  .refine(
    (assessment) =>
      (assessment.max_detectable_level !== null) === (assessment.class === 'I' || assessment.class === 'P'),
    { message: 'max_detectable_level es obligatorio en I y P y debe ser null en D y N' },
  )
  // Sin tipo que lo represente, solo el perfil puede decir que está: la nota explica cuándo.
  .refine(
    (assessment) =>
      !(Array.isArray(assessment.present_with) && assessment.present_with.length === 0) ||
      assessment.presence_note !== undefined,
    { message: 'Con present_with: [] hace falta presence_note' },
  );

const ServiceSchema = z
  .object({
    id: ServiceIdSchema,
    domain: DomainSchema,
    name_en: z.string().min(1),
    name_es: z.string().min(1),
    /** Nombre corto propio para la web, de 2 a 5 palabras («Horario de la climatización», D-108). */
    short_es: z.string().min(1),
    max_level: z.number().int().min(0),
    /** Triaje de la hoja: si cuenta en el máximo aunque el edificio no tenga el servicio. */
    counts_when_absent: z.boolean(),
    levels: z.array(LevelSchema).min(1),
    source: z.string().min(1),
    notes: z.string(),
    tfm: TfmAssessmentSchema,
  })
  .strict()
  .superRefine((service, ctx) => {
    service.levels.forEach((level, index) => {
      if (level.level !== index) {
        ctx.addIssue({
          code: 'custom',
          message: `${service.id}: los niveles deben ir de 0 en adelante sin huecos`,
          path: ['levels', index],
        });
      }
    });
    if (service.levels.length !== service.max_level + 1) {
      ctx.addIssue({
        code: 'custom',
        message: `${service.id}: max_level = ${service.max_level} pero hay ${service.levels.length} niveles`,
      });
    }
    const maxDetectable = service.tfm.max_detectable_level;
    if (maxDetectable !== null && maxDetectable > service.max_level) {
      ctx.addIssue({ code: 'custom', message: `${service.id}: max_detectable_level supera max_level`, path: ['tfm'] });
    }
  });
export type Service = z.infer<typeof ServiceSchema>;

const WeightSchema = z.number().min(0).max(1);
const DomainWeightsSchema = z.record(CriterionSchema, z.record(DomainSchema, WeightSchema));

const SriClassSchema = z
  .object({ class: z.string().min(1), min: z.number().min(0), max: z.number().max(100) })
  .strict()
  .refine((sriClass) => sriClass.min < sriClass.max, { message: 'min debe ser menor que max' });

export const CatalogSchema = z
  .object({
    source: z
      .object({ documents: z.array(z.string().min(1)).min(1), version: z.string().min(1), notes: z.array(z.string()) })
      .strict(),
    criteria: z
      .array(
        z
          .object({
            id: CriterionSchema,
            name_en: z.string(),
            name_es: z.string(),
            key_functionality: z.enum(KEY_FUNCTIONALITIES),
          })
          .strict(),
      )
      .length(CRITERIA.length),
    domains: z
      .array(z.object({ id: DomainSchema, name_en: z.string(), name_es: z.string() }).strict())
      .length(DOMAINS.length),
    services: z.array(ServiceSchema).max(METHOD_B_SERVICE_COUNT),
    weightings: z
      .object({
        climate_zone: z.literal('south_europe'),
        building_type: z.literal('residential'),
        domain_weights: DomainWeightsSchema,
        criterion_weights: z.record(CriterionSchema, WeightSchema),
        source: z.string().min(1),
      })
      .strict(),
    sri_classes: z.array(SriClassSchema).min(1),
    calculation: z
      .object({
        steps: z.array(z.string().min(1)).min(1),
        triage: z.array(z.string().min(1)).min(1),
        source: z.string().min(1),
      })
      .strict(),
  })
  .strict()
  .superRefine((catalog, ctx) => {
    const serviceIds = catalog.services.map((service) => service.id);
    serviceIds.forEach((id, index) => {
      if (serviceIds.indexOf(id) !== index) {
        ctx.addIssue({ code: 'custom', message: `Servicio repetido: ${id}`, path: ['services', index] });
      }
    });
    // La web enseña el nombre corto sin el código: dos servicios con el mismo no se distinguirían.
    const shortNames = catalog.services.map((service) => service.short_es);
    shortNames.forEach((name, index) => {
      if (shortNames.indexOf(name) !== index) {
        ctx.addIssue({
          code: 'custom',
          message: `Nombre corto repetido: ${name}`,
          path: ['services', index, 'short_es'],
        });
      }
    });
    for (const ids of [catalog.criteria.map((criterion) => criterion.id), catalog.domains.map((domain) => domain.id)]) {
      if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Criterio o dominio repetido' });
    }
  });
export type Catalog = z.infer<typeof CatalogSchema>;

export function loadCatalog(path: string = join(CONFIG_DIR, 'catalogo.json')): Catalog {
  return readConfigFile(path, CatalogSchema);
}

export const InstallationCatalogSchema = z
  .object({
    types: z.array(
      z
        .object({
          type: InstallationTypeSchema,
          name_es: z.string().min(1),
          metrics: z.array(MetricSchema).min(1),
          domains: z.array(DomainSchema).min(1),
        })
        .strict(),
    ),
  })
  .strict()
  .superRefine((catalog, ctx) => {
    const declaredTypes = catalog.types.map((entry) => entry.type);
    for (const type of INSTALLATION_TYPES) {
      const count = declaredTypes.filter((declared) => declared === type).length;
      if (count !== 1)
        ctx.addIssue({ code: 'custom', message: `El tipo ${type} aparece ${count} veces (debe aparecer una)` });
    }
  });
export type InstallationCatalog = z.infer<typeof InstallationCatalogSchema>;

export function loadInstallationCatalog(path: string = join(CONFIG_DIR, 'instalaciones.json')): InstallationCatalog {
  return readConfigFile(path, InstallationCatalogSchema);
}
