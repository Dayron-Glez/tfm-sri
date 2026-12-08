// El nombre de un lugar del edificio (una zona, una instalación o el edificio
// entero) a partir del perfil, nunca fijado en el código: «Salón · planta
// baja», «Emisor de calor · Baño, planta 2». Si dos lugares se llamarían igual,
// se les añade su id para distinguirlos. Puro, con tests.
import type { BuildingDetail } from '@sri/shared/api';
import { INSTALLATION_TYPE_LABELS, ZONE_USE_LABELS, floorLabel } from '../format.ts';

/** `*` es el edificio entero (una unidad de E-4, por ejemplo). */
export const WHOLE_BUILDING_ID = '*';

export interface Place {
  /** Lo que se lee: «Salón · planta baja». */
  label: string;
  kind: 'building' | 'zone' | 'installation' | 'unknown';
}

type Zone = BuildingDetail['zones'][number];

function zoneLabel(zone: Zone): string {
  if (zone.kind === 'exterior') return 'Exterior';
  const use = zone.use ? ZONE_USE_LABELS[zone.use as keyof typeof ZONE_USE_LABELS] : undefined;
  const name = use ?? zone.id;
  return zone.floor === null ? name : `${name} · ${floorLabel(zone.floor)}`;
}

/** Los nombres de todos los lugares del edificio, ya sin repetidos. */
export function placeNames(detail: Pick<BuildingDetail, 'zones' | 'installations'>): Map<string, Place> {
  const zones = new Map(detail.zones.map((zone) => [zone.id, zone]));
  const candidates: [string, Place][] = [
    [WHOLE_BUILDING_ID, { label: 'Todo el edificio', kind: 'building' }],
    ...detail.zones.map((zone): [string, Place] => [zone.id, { label: zoneLabel(zone), kind: 'zone' }]),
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
        { label: `${INSTALLATION_TYPE_LABELS[installation.type]} · ${where}`, kind: 'installation' },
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
  return places.get(id) ?? { label: id, kind: 'unknown' };
}
