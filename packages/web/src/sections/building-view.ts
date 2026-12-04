// Cómo se agrupa el edificio para verlo: zonas por planta, cada una con sus
// instalaciones, y el texto de lo que falta instalar. Puro, con tests.
import type { BuildingDetail, InstallationView, ServiceApplicabilityView } from '@sri/shared/api';

type Zone = BuildingDetail['zones'][number];

export interface FloorGroup {
  label: string;
  /** Una fila por instalación de la zona; una zona sin instalaciones sale una vez. */
  rows: { zone: Zone; installation: InstallationView | undefined }[];
}

function floorLabel(floor: number | null): string {
  if (floor === null) return 'Sin planta (exterior o edificio)';
  return floor === 0 ? 'Planta baja' : `Planta ${floor}`;
}

/** Plantas de abajo arriba; las zonas sin planta (exteriores) al final. */
export function floorGroups(detail: BuildingDetail): FloorGroup[] {
  const floors = [...new Set(detail.zones.map((zone) => zone.floor))].sort(
    (first, second) => (first ?? Number.POSITIVE_INFINITY) - (second ?? Number.POSITIVE_INFINITY),
  );
  const zoneIds = new Set(detail.zones.map((zone) => zone.id));
  const groups = floors.map((floor): FloorGroup => ({
    label: floorLabel(floor),
    rows: detail.zones
      .filter((zone) => zone.floor === floor)
      .flatMap((zone): FloorGroup['rows'] => {
        const installations = detail.installations.filter((installation) => installation.zone === zone.id);
        return installations.length > 0
          ? installations.map((installation) => ({ zone, installation }))
          : [{ zone, installation: undefined }];
      }),
  }));
  // Instalaciones de todo el edificio («*»), como el inversor o el tiempo exterior.
  const buildingWide = detail.installations.filter((installation) => !zoneIds.has(installation.zone));
  if (buildingWide.length > 0) {
    const zone: Zone = { id: 'edificio', kind: 'interior', floor: null, use: null };
    groups.push({ label: 'Todo el edificio', rows: buildingWide.map((installation) => ({ zone, installation })) });
  }
  return groups;
}

/** «temperature (environment_sensor) en kitchen y living_room». */
export function missingDescription(option: ServiceApplicabilityView['toInstall'][number]): string {
  return option.missing
    .map((missing) => {
      const what = `${missing.metrics.join(' o ')} (${missing.installationTypes.join(' o ')})`;
      if (missing.zones.includes('*')) return `${what} en el edificio`;
      const where =
        missing.count >= missing.zones.length
          ? missing.zones.join(' y ')
          : `${missing.count} de ${missing.zones.join(', ')}`;
      return `${what} en ${where}`;
    })
    .join(' + ');
}
