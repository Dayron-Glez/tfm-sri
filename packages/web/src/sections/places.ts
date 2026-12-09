// El nombre de un lugar del edificio (una zona, una instalación o el edificio
// entero) a partir del perfil, nunca fijado en el código: «Salón · planta
// baja», «Calefactor del baño · Baño, planta 2». Una instalación se llama por
// su nombre del perfil o, si no tiene, por su tipo (D-108). Si dos lugares se
// llamarían igual, se les añade su id para distinguirlos. Puro, con tests.
import type { InstallationType, ZoneUse } from '@sri/shared';
import type { BuildingDetail } from '@sri/shared/api';
import { INSTALLATION_TYPE_LABELS, ZONE_USE_LABELS, floorLabel } from '../format.ts';

/** `*` es el edificio entero (una unidad de E-4, por ejemplo). */
export const WHOLE_BUILDING_ID = '*';

/**
 * El icono de un lugar: el uso de la zona, el tipo de la instalación, o
 * genéricos para el edificio, el exterior, una estancia sin uso y lo que el
 * perfil no tiene. Los componentes lo traducen a un dibujo.
 */
export type PlaceIcon = ZoneUse | InstallationType | 'building' | 'exterior' | 'room' | 'unknown';

export interface Place {
  /** Lo que se lee: «Salón · planta baja». */
  label: string;
  kind: 'building' | 'zone' | 'installation' | 'unknown';
  icon: PlaceIcon;
}

type Zone = BuildingDetail['zones'][number];

const isZoneUse = (use: string): use is ZoneUse => use in ZONE_USE_LABELS;

function zoneLabel(zone: Zone): string {
  if (zone.kind === 'exterior') return 'Exterior';
  const use = zone.use && isZoneUse(zone.use) ? ZONE_USE_LABELS[zone.use] : undefined;
  const name = use ?? zone.id;
  return zone.floor === null ? name : `${name} · ${floorLabel(zone.floor)}`;
}

function zoneIcon(zone: Zone): PlaceIcon {
  if (zone.kind === 'exterior') return 'exterior';
  return zone.use && isZoneUse(zone.use) ? zone.use : 'room';
}

/** Los nombres de todos los lugares del edificio, ya sin repetidos. */
export function placeNames(detail: Pick<BuildingDetail, 'zones' | 'installations'>): Map<string, Place> {
  const zones = new Map(detail.zones.map((zone) => [zone.id, zone]));
  const candidates: [string, Place][] = [
    [WHOLE_BUILDING_ID, { label: 'Todo el edificio', kind: 'building', icon: 'building' }],
    ...detail.zones.map((zone): [string, Place] => [
      zone.id,
      { label: zoneLabel(zone), kind: 'zone', icon: zoneIcon(zone) },
    ]),
    ...detail.installations.map((installation): [string, Place] => {
      const zone = zones.get(installation.zone);
      const where =
        installation.zone === WHOLE_BUILDING_ID
          ? 'edificio'
          : zone
            ? zoneLabel(zone).replace(' · ', ', ')
            : installation.zone;
      return [
        installation.id,
        {
          label: `${installation.name ?? INSTALLATION_TYPE_LABELS[installation.type]} · ${where}`,
          kind: 'installation',
          icon: installation.type,
        },
      ];
    }),
  ];
  const repeated = new Set(
    candidates.map(([, place]) => place.label).filter((label, index, labels) => labels.indexOf(label) !== index),
  );
  return new Map(
    candidates.map(([id, place]) => [
      id,
      repeated.has(place.label) ? { ...place, label: `${place.label} (${id})` } : place,
    ]),
  );
}

/** El nombre de un lugar; si el perfil no lo tiene, su id tal cual. */
export function placeName(places: ReadonlyMap<string, Place>, id: string): Place {
  return places.get(id) ?? { label: id, kind: 'unknown', icon: 'unknown' };
}
