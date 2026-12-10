// Vistas del edificio para la API (PLAN §11, sección «Edificio»): el perfil y
// la aplicabilidad, con la forma del contrato de `@sri/shared/api`. Puras.
import type { BuildingDetail, BuildingList, ServiceApplicabilityView } from '@sri/shared/api';
import { isConnected, type Catalog, type Profile } from '@sri/shared';
import type { Applicability, ProducedSeries, ServiceApplicability } from '../applicability.ts';
import { RULE_CAPABILITIES, asList } from '../capabilities.ts';

export function buildingSummary(profile: Profile): BuildingList['buildings'][number] {
  return {
    id: profile.building,
    name: profile.name ?? profile.building,
    timezone: profile.timezone,
    zones: profile.zones.length,
    installations: profile.installations.length,
  };
}

/** `series`: las que produce el perfil según sus mapas; de ellas sale lo que mide cada instalación. */
export function buildingDetail(
  profile: Profile,
  catalog: Catalog,
  applicability: Applicability,
  series: readonly ProducedSeries[],
): BuildingDetail {
  const servicesById = new Map(catalog.services.map((service) => [service.id, service]));
  return {
    id: profile.building,
    timezone: profile.timezone,
    zones: profile.zones.map((zone) => ({
      id: zone.id,
      kind: zone.kind,
      floor: zone.floor ?? null,
      use: zone.use ?? null,
    })),
    installations: profile.installations.map((installation) => ({
      id: installation.id,
      name: installation.name ?? null,
      type: installation.type,
      zone: installation.zone,
      serves: installation.serves ?? [],
      origin: installation.origin,
      connected: isConnected(installation),
      declarative: !isConnected(installation) && installation.declarative,
      fileBackup: isConnected(installation) && installation.fileBackup !== undefined,
      metrics: [
        ...new Set(series.filter((item) => item.installation.id === installation.id).map((item) => item.metric)),
      ],
    })),
    domains: catalog.domains.map((domain) => ({ id: domain.id, name: domain.name_es })),
    services: applicability.services.map((item) => {
      // La aplicabilidad sale del mismo catálogo: si falta un servicio, el error está antes de la API.
      const service = servicesById.get(item.serviceId);
      if (!service) throw new Error(`El catálogo no tiene ${item.serviceId}`);
      return serviceView(item, service);
    }),
    ruleServices: Object.keys(RULE_CAPABILITIES),
    warnings: applicability.warnings,
  };
}

function serviceView(item: ServiceApplicability, service: Catalog['services'][number]): ServiceApplicabilityView {
  return {
    serviceId: item.serviceId,
    name: service.name_es,
    shortName: service.short_es,
    domain: service.domain,
    maxLevel: service.max_level,
    state: item.state,
    presenceSource: item.presence.source,
    declaredLevel: item.declaredLevel ?? null,
    units: (item.coverage?.units ?? []).map((unit) => ({ id: unit.id, zones: unit.zones, origin: unit.origin })),
    toInstall: (item.coverage?.toInstall ?? []).map((option) => ({
      unit: option.unit,
      missing: option.missing.map((missing) => ({
        metrics: [...asList(missing.capability.metric)],
        installationTypes: [...asList(missing.capability.installationType)],
        zones: missing.zones,
        count: missing.count,
      })),
    })),
  };
}
