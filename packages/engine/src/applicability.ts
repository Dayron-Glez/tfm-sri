// Aplicabilidad (PLAN §9.1, D-74): con el perfil, el catálogo y las series que
// producen sus instalaciones, un estado por cada servicio. Función pura: las
// series salen de los mapas (`expectedSeries`), no de la base de datos.
import {
  ALWAYS_PRESENT,
  WHOLE_BUILDING,
  isConnected,
  isHvac,
  type Catalog,
  type Installation,
  type Metric,
  type Origin,
  type Profile,
  type Service,
} from '@sri/shared';
import { asList, ruleCapabilities, type Capability } from './capabilities.ts';

export const APPLICABILITY_STATES = [
  'not_applicable',
  'not_present',
  'absent_scored_zero',
  'declarative',
  'rule',
  'missing_data',
  'inferable_no_rule',
  'partial',
] as const;
export type ApplicabilityState = (typeof APPLICABILITY_STATES)[number];

export interface ProducedSeries {
  installation: Installation;
  metric: Metric;
}

/**
 * - `always`: «Always to be assessed» en la hoja.
 * - `installations`: el perfil tiene instalaciones de los tipos de `present_with`.
 * - `profile`: lo dice `presence` en el perfil (D-73).
 * - `no_installation`: no hay instalaciones de esos tipos.
 */
export type PresenceSource = 'always' | 'installations' | 'profile' | 'no_installation';

export interface Presence {
  present: boolean;
  source: PresenceSource;
  /** Instalaciones del perfil de los tipos de `present_with`. */
  installations: string[];
}

/** `mixed`: hacen falta a la vez series medidas y simuladas. */
export type DataOrigin = Origin | 'mixed';

export interface RuleUnit {
  /** `*` (el edificio), una zona o un equipo de climatización. */
  id: string;
  zones: string[];
  /** Con ámbito `served_zones`: el equipo, cuyas series solo cuentan para él (D-02). */
  equipment?: string;
  origin: DataOrigin;
}

export interface MissingCapability {
  capability: Capability;
  /** Dónde puede ir (`*`: en cualquier parte del edificio). */
  zones: string[];
  /** En cuántas de esas zonas hace falta. */
  count: number;
}

/** Una forma de poder ejecutar la regla solo con datos medidos. */
export interface InstallOption {
  unit: string;
  missing: MissingCapability[];
}

export interface RuleCoverage {
  /** Dónde se puede ejecutar ya la regla, con cualquier origen de datos. */
  units: RuleUnit[];
  /**
   * Lo que falta instalar para ejecutarla solo con datos medidos («en real»):
   * las alternativas con menos que instalar. Vacío si ya se puede, o si ninguna
   * zona ni equipo del perfil puede tener las capacidades (H-1a sin un equipo que
   * sirva a 2 zonas).
   */
  toInstall: InstallOption[];
}

export interface ServiceApplicability {
  serviceId: string;
  state: ApplicabilityState;
  presence: Presence;
  /** Solo en `declarative`: el nivel de `declarative:` en el perfil, o null si falta. */
  declaredLevel?: number | null;
  /** Solo en `rule` y `missing_data`. */
  coverage?: RuleCoverage;
}

export interface Applicability {
  building: string;
  services: ServiceApplicability[];
  /** Incoherencias entre el perfil y el catálogo, que no impiden clasificar. */
  warnings: string[];
}

export function classifyServices(profile: Profile, catalog: Catalog, series: readonly ProducedSeries[]): Applicability {
  return {
    building: profile.building,
    services: catalog.services.map((service) => classifyService(service, profile, series)),
    warnings: profileWarnings(profile, catalog),
  };
}

function classifyService(service: Service, profile: Profile, series: readonly ProducedSeries[]): ServiceApplicability {
  const presence = presenceOf(service, profile);
  const result = { serviceId: service.id, presence };
  if (service.tfm.class === 'N') return { ...result, state: 'not_applicable' };
  // Triaje de la hoja: un servicio ausente cuenta con 0 en el máximo o no cuenta (D-46).
  if (!presence.present) return { ...result, state: service.counts_when_absent ? 'absent_scored_zero' : 'not_present' };
  const capabilities = ruleCapabilities(service.id);
  if (capabilities) {
    const coverage = ruleCoverage(capabilities, profile, series);
    return { ...result, state: coverage.units.length > 0 ? 'rule' : 'missing_data', coverage };
  }
  if (service.tfm.class === 'D' || !hasDataInstallation(presence, profile)) {
    return { ...result, state: 'declarative', declaredLevel: profile.declarative[service.id] ?? null };
  }
  return { ...result, state: service.tfm.class === 'I' ? 'inferable_no_rule' : 'partial' };
}

function presenceOf(service: Service, profile: Profile): Presence {
  const presentWith = service.tfm.present_with;
  if (presentWith === ALWAYS_PRESENT) return { present: true, source: 'always', installations: [] };
  const installations = profile.installations
    .filter((installation) => presentWith.includes(installation.type))
    .map((installation) => installation.id);
  const declared = profile.presence[service.id];
  if (declared !== undefined) return { present: declared, source: 'profile', installations };
  const present = installations.length > 0;
  return { present, source: present ? 'installations' : 'no_installation', installations };
}

/** Sin una instalación con datos (medidos o simulados), el servicio solo se puede declarar. */
function hasDataInstallation(presence: Presence, profile: Profile): boolean {
  if (presence.source === 'always') return true;
  return profile.installations.some(
    (installation) =>
      presence.installations.includes(installation.id) && (isConnected(installation) || !installation.declarative),
  );
}

/** Dónde se evalúa una regla: el edificio, cada zona interior o cada equipo de climatización. */
interface Unit {
  id: string;
  zones: string[];
  equipment?: string;
}

const needed = (capability: Capability) => (capability.scope === 'served_zones' ? (capability.minZones ?? 1) : 1);

function candidateUnits(capabilities: readonly Capability[], profile: Profile): Unit[] {
  if (capabilities.some((capability) => capability.scope === 'served_zones')) {
    const minZones = Math.max(...capabilities.map(needed));
    return profile.installations
      .filter((installation) => isHvac(installation.type) && (installation.serves ?? []).length >= minZones)
      .map((installation) => ({ id: installation.id, zones: installation.serves ?? [], equipment: installation.id }));
  }
  if (capabilities.some((capability) => capability.scope === 'zone')) {
    return profile.zones.filter((zone) => zone.kind === 'interior').map((zone) => ({ id: zone.id, zones: [zone.id] }));
  }
  return [{ id: WHOLE_BUILDING, zones: [] }];
}

/** Un equipo de climatización está en las zonas que sirve; para un equipo, solo cuentan sus propias series. */
function locatedIn(installation: Installation, zone: string, unit: Unit): boolean {
  if (isHvac(installation.type)) {
    return unit.equipment === undefined
      ? (installation.serves ?? []).includes(zone)
      : installation.id === unit.equipment;
  }
  return installation.zone === zone;
}

/** Zonas de la unidad en que hay una serie de la capacidad con alguno de esos orígenes (`*` si es del edificio). */
function coveredZones(
  capability: Capability,
  unit: Unit,
  series: readonly ProducedSeries[],
  origins: readonly Origin[],
): string[] {
  const types = asList(capability.installationType);
  const metrics = asList(capability.metric);
  const found = series.filter(
    (item) =>
      types.includes(item.installation.type) &&
      metrics.includes(item.metric) &&
      origins.includes(item.installation.origin),
  );
  if (capability.scope === 'building') return found.length > 0 ? [WHOLE_BUILDING] : [];
  return unit.zones.filter((zone) => found.some((item) => locatedIn(item.installation, zone, unit)));
}

function unitOrigin(
  unit: Unit,
  required: readonly Capability[],
  series: readonly ProducedSeries[],
): DataOrigin | undefined {
  const coveredWith = (origins: readonly Origin[]) =>
    required.every((capability) => coveredZones(capability, unit, series, origins).length >= needed(capability));
  if (coveredWith(['measured'])) return 'measured';
  if (coveredWith(['simulated'])) return 'simulated';
  if (coveredWith(['measured', 'simulated'])) return 'mixed';
  return undefined;
}

function ruleCoverage(
  capabilities: readonly Capability[],
  profile: Profile,
  series: readonly ProducedSeries[],
): RuleCoverage {
  const required = capabilities.filter((capability) => !capability.optional);
  const units = candidateUnits(required, profile);
  const covered = units.flatMap((unit): RuleUnit[] => {
    const origin = unitOrigin(unit, required, series);
    return origin ? [{ ...unit, origin }] : [];
  });
  const measured = covered.some((unit) => unit.origin === 'measured');
  return { units: covered, toInstall: measured ? [] : installOptions(units, capabilities, series) };
}

/**
 * Las unidades a las que les falta menos que instalar para tener todas las
 * capacidades con datos medidos; si empatan, las que ya tienen medidas más
 * capacidades opcionales.
 */
function installOptions(
  units: readonly Unit[],
  capabilities: readonly Capability[],
  series: readonly ProducedSeries[],
): InstallOption[] {
  const measured: readonly Origin[] = ['measured'];
  const options = units.map((unit) => {
    const missing = capabilities
      .filter((capability) => !capability.optional)
      .flatMap((capability): MissingCapability[] => {
        const covered = coveredZones(capability, unit, series, measured);
        const count = needed(capability) - covered.length;
        if (count <= 0) return [];
        const zones =
          capability.scope === 'building' ? [WHOLE_BUILDING] : unit.zones.filter((zone) => !covered.includes(zone));
        return [{ capability, zones, count }];
      });
    const optionalCovered = capabilities.filter(
      (capability) => capability.optional && coveredZones(capability, unit, series, measured).length > 0,
    ).length;
    return {
      unit: unit.id,
      missing,
      toInstall: missing.reduce((total, item) => total + item.count, 0),
      optionalCovered,
    };
  });
  const fewest = Math.min(...options.map((option) => option.toInstall));
  const closest = options.filter((option) => option.toInstall === fewest);
  const mostOptional = Math.max(...closest.map((option) => option.optionalCovered));
  return closest
    .filter((option) => option.optionalCovered === mostOptional)
    .map((option) => ({ unit: option.unit, missing: option.missing }));
}

function profileWarnings(profile: Profile, catalog: Catalog): string[] {
  const servicesById = new Map(catalog.services.map((service) => [service.id, service]));
  const warnings: string[] = [];
  for (const [id, present] of Object.entries(profile.presence)) {
    const service = servicesById.get(id);
    if (!service) warnings.push(`presence: ${id} no es un servicio del catálogo`);
    else if (!present && service.tfm.present_with === ALWAYS_PRESENT) {
      warnings.push(`presence: ${id} se evalúa siempre («Always to be assessed»); se ignora «${id}: false»`);
    }
  }
  for (const [id, level] of Object.entries(profile.declarative)) {
    const service = servicesById.get(id);
    if (!service) warnings.push(`declarative: ${id} no es un servicio del catálogo`);
    else if (level > service.max_level)
      warnings.push(`declarative: ${id} tiene nivel ${level}, y el máximo es ${service.max_level}`);
  }
  return warnings;
}
