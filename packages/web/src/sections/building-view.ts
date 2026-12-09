// Lo que la sección Edificio calcula del perfil (PLAN §11), sin dibujar nada:
// el origen de cada instalación, las tarjetas de zona con sus filas y sus
// reglas, los indicadores, la clasificación de los 54 servicios por dominio y lo
// que falta medir. Todo sale de la API: ninguna zona, planta ni instalación está
// fijada aquí. Puro, con tests.
import type { BuildingDetail, DataStatusResponse, InstallationView, ServiceApplicabilityView } from '@sri/shared/api';
import type { Metric, ZoneUse } from '@sri/shared';
import {
  APPLICABILITY_LABELS,
  INSTALLATION_TYPE_LABELS,
  METRIC_LABELS,
  ZONE_USE_LABELS,
  floorLabel,
} from '../format.ts';
import { WHOLE_BUILDING_ID } from './places.ts';

type Zone = BuildingDetail['zones'][number];
export type ApplicabilityState = ServiceApplicabilityView['state'];

// ── Textos ──────────────────────────────────────────────────────────────────

/** «a», «a y b», «a, b y c»; «e» ante «i» o «hi» y «u» ante «o» u «ho». */
export function listPhrase(items: readonly string[], conjunction: 'y' | 'o' = 'y'): string {
  if (items.length <= 1) return items[0] ?? '';
  const last = items.at(-1) ?? '';
  const sound = last.replace(/^h/i, '').charAt(0).toLowerCase();
  const word =
    conjunction === 'y' && (sound === 'i' || sound === 'í') && !/^hi[aeo]/i.test(last)
      ? 'e'
      : conjunction === 'o' && (sound === 'o' || sound === 'ó')
        ? 'u'
        : conjunction;
  return `${items.slice(0, -1).join(', ')} ${word} ${last}`;
}

/** Minúscula inicial, salvo en siglas como «CO₂». */
function lowerFirst(text: string): string {
  return /^\p{Lu}{2}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Las métricas en una frase: «temperatura y humedad»; con «o», alternativas. */
export function metricsPhrase(metrics: readonly Metric[], conjunction: 'y' | 'o' = 'y'): string {
  return listPhrase(
    metrics.map((metric) => lowerFirst(METRIC_LABELS[metric])),
    conjunction,
  );
}

/** Qué mide una instalación, o por qué no tiene series. */
export function installationMeasures(installation: InstallationView): string {
  if (installation.metrics.length > 0) return metricsPhrase(installation.metrics);
  return installation.declarative ? 'sin comunicaciones' : 'sin series propias';
}

// ── Origen de cada instalación ──────────────────────────────────────────────

export const INSTALLATION_ORIGINS = ['measured', 'simulated', 'declarative', 'no_data'] as const;
/** De dónde salen sus datos: `no_data`, medida pero sin datos recientes (o sin adaptador). */
export type InstallationOrigin = (typeof INSTALLATION_ORIGINS)[number];

export const INSTALLATION_ORIGIN_LABELS: Record<InstallationOrigin, string> = {
  measured: 'medida',
  simulated: 'simulada',
  declarative: 'declarativa',
  no_data: 'sin datos',
};

/**
 * Las instalaciones medidas sin ningún dato en las últimas 24 h: todas sus
 * series vacías. Lo simulado no cuenta: su ritmo lo marca el simulador.
 */
export function staleInstallations(series: DataStatusResponse['series']): Set<string> {
  const empty = new Map<string, boolean>();
  for (const item of series) {
    if (item.origin !== 'measured') continue;
    empty.set(item.installation, (empty.get(item.installation) ?? true) && item.samples === 0);
  }
  return new Set([...empty].filter(([, isEmpty]) => isEmpty).map(([id]) => id));
}

export interface OriginContext {
  /** La base es de simulación: todo lo que tiene datos es simulado (D-28). */
  simulation: boolean;
  /** Medidas sin datos recientes (`staleInstallations`). */
  stale: ReadonlySet<string>;
}

export function installationOrigin(installation: InstallationView, context: OriginContext): InstallationOrigin {
  if (installation.declarative) return 'declarative';
  if (context.simulation || installation.origin === 'simulated') return 'simulated';
  if (!installation.connected || context.stale.has(installation.id)) return 'no_data';
  return 'measured';
}

export function installationOrigins(detail: BuildingDetail, context: OriginContext): Map<string, InstallationOrigin> {
  return new Map(
    detail.installations.map((installation) => [installation.id, installationOrigin(installation, context)]),
  );
}

/** Cuántas instalaciones hay de cada origen. */
export function originCounts(origins: ReadonlyMap<string, InstallationOrigin>): Record<InstallationOrigin, number> {
  const counts: Record<InstallationOrigin, number> = { measured: 0, simulated: 0, declarative: 0, no_data: 0 };
  for (const origin of origins.values()) counts[origin] += 1;
  return counts;
}

// ── Zonas ───────────────────────────────────────────────────────────────────

export interface ZoneName {
  /** Por su uso: «Salón», «Exterior»; sin uso, su id. */
  name: string;
  /** «planta baja»; nada en el exterior o sin planta. */
  floor: string | undefined;
}

function baseZoneName(zone: Zone): ZoneName {
  const floor = zone.kind === 'exterior' || zone.floor === null ? undefined : floorLabel(zone.floor);
  if (zone.kind === 'exterior') return { name: 'Exterior', floor };
  const use = zone.use ? ZONE_USE_LABELS[zone.use as keyof typeof ZONE_USE_LABELS] : undefined;
  return { name: use ?? zone.id, floor };
}

/** El nombre de cada zona; si dos coinciden también en la planta, llevan su id. */
export function zoneNames(zones: readonly Zone[]): Map<string, ZoneName> {
  const names = zones.map((zone): [string, ZoneName] => [zone.id, baseZoneName(zone)]);
  const key = ({ name, floor }: ZoneName) => `${name}|${floor ?? ''}`;
  const repeated = new Set(
    names.map(([, name]) => key(name)).filter((value, index, keys) => keys.indexOf(value) !== index),
  );
  return new Map(
    names.map(([id, name]) => [id, repeated.has(key(name)) ? { ...name, name: `${name.name} (${id})` } : name]),
  );
}

/**
 * El nombre corto de una zona en una frase («desde Salón»): con la planta
 * entre paréntesis si otra zona se llama igual. `*` es todo el edificio.
 */
export function shortZoneNames(zones: readonly Zone[]): Map<string, string> {
  const names = zoneNames(zones);
  const counts = new Map<string, number>();
  for (const { name } of names.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  const short = new Map(
    [...names].map(([id, { name, floor }]) => [id, (counts.get(name) ?? 0) > 1 && floor ? `${name} (${floor})` : name]),
  );
  short.set(WHOLE_BUILDING_ID, 'todo el edificio');
  return short;
}

/** El icono de una tarjeta de zona: su uso, el exterior o el edificio entero. */
export type ZoneIcon = ZoneUse | 'exterior' | 'building';

/** El uso de la zona si es uno del modelo; si no, «otro». */
function zoneUse(zone: Zone): ZoneUse {
  return zone.use !== null && Object.hasOwn(ZONE_USE_LABELS, zone.use) ? (zone.use as ZoneUse) : 'other';
}

export interface InstallationRow {
  installation: InstallationView;
  /** Su tipo: «Sensor ambiental»; con su id si en la tarjeta hay dos del mismo tipo. */
  label: string;
  /** Qué mide y a quién sirve, o desde dónde: «desde Salón · sin series propias». */
  detail: string;
  origin: InstallationOrigin;
  /** Sirve a esta zona desde otra. */
  servedFrom: string | undefined;
}

export interface ZoneCard {
  /** La zona, o `*` para todo el edificio. */
  id: string;
  icon: ZoneIcon;
  name: string;
  floor: string | undefined;
  rows: InstallationRow[];
  /** Las que están en la zona; las demás la sirven desde otra. */
  located: number;
  /** Los servicios con regla que se evalúan aquí, en el orden del catálogo. */
  rules: string[];
  /** Todo el edificio: ocupa dos columnas para cerrar la rejilla. */
  wide: boolean;
}

/** Dónde se evalúa cada servicio con regla: sus zonas o, sin zonas, el edificio entero. */
function rulesByZone(services: readonly ServiceApplicabilityView[]): Map<string, string[]> {
  const byZone = new Map<string, string[]>();
  for (const service of services) {
    if (service.state !== 'rule') continue;
    const zones = new Set(service.units.flatMap((unit) => (unit.zones.length > 0 ? unit.zones : [WHOLE_BUILDING_ID])));
    for (const zone of zones) byZone.set(zone, [...(byZone.get(zone) ?? []), service.serviceId]);
  }
  return byZone;
}

/** Las tarjetas de zona en el orden del perfil y, al final, la de todo el edificio si hace falta. */
export function zoneCards(detail: BuildingDetail, origins: ReadonlyMap<string, InstallationOrigin>): ZoneCard[] {
  const names = zoneNames(detail.zones);
  const short = shortZoneNames(detail.zones);
  const rules = rulesByZone(detail.services);
  const zoneIds = new Set(detail.zones.map((zone) => zone.id));
  const nameOf = (id: string) => short.get(id) ?? id;

  const rowsFor = (zoneId: string, located: InstallationView[], servedFrom: InstallationView[]): InstallationRow[] => {
    const all = [...located, ...servedFrom];
    const repeatedTypes = new Set(
      all.map((item) => item.type).filter((type, index, types) => types.indexOf(type) !== index),
    );
    return all.map((installation) => {
      const label = INSTALLATION_TYPE_LABELS[installation.type];
      const measures = installationMeasures(installation);
      const isHere = installation.zone === zoneId;
      const others = installation.serves.filter((zone) => zone !== zoneId).map(nameOf);
      const servesHere = installation.serves.includes(zoneId);
      const detail = !isHere
        ? `desde ${nameOf(installation.zone)} · ${measures}`
        : others.length > 0
          ? `${measures} · sirve ${servesHere ? 'también ' : ''}a ${listPhrase(others)}`
          : measures;
      return {
        installation,
        label: repeatedTypes.has(installation.type) ? `${label} (${installation.id})` : label,
        detail,
        origin: origins.get(installation.id) ?? 'no_data',
        servedFrom: isHere ? undefined : nameOf(installation.zone),
      };
    });
  };

  const cards = detail.zones.map((zone): ZoneCard => {
    const located = detail.installations.filter((installation) => installation.zone === zone.id);
    const servedFrom = detail.installations.filter(
      (installation) => installation.zone !== zone.id && installation.serves.includes(zone.id),
    );
    const { name, floor } = names.get(zone.id) ?? { name: zone.id, floor: undefined };
    return {
      id: zone.id,
      icon: zone.kind === 'exterior' ? 'exterior' : zoneUse(zone),
      name,
      floor,
      rows: rowsFor(zone.id, located, servedFrom),
      located: located.length,
      rules: rules.get(zone.id) ?? [],
      wide: false,
    };
  });

  // Lo de todo el edificio («*»), como el inversor: también si solo tiene reglas.
  const buildingWide = detail.installations.filter((installation) => !zoneIds.has(installation.zone));
  const buildingRules = rules.get(WHOLE_BUILDING_ID) ?? [];
  if (buildingWide.length > 0 || buildingRules.length > 0) {
    cards.push({
      id: WHOLE_BUILDING_ID,
      icon: 'building',
      name: 'Todo el edificio',
      floor: undefined,
      rows: rowsFor(WHOLE_BUILDING_ID, buildingWide, []),
      located: buildingWide.length,
      rules: buildingRules,
      wide: true,
    });
  }
  return cards;
}

/** «2 instalaciones y 1 que la sirve desde otra zona». */
export function zoneContents(card: Pick<ZoneCard, 'rows' | 'located'>): string {
  const served = card.rows.length - card.located;
  const located = card.located === 1 ? '1 instalación' : `${card.located} instalaciones`;
  if (served === 0) return located;
  return `${located} y ${served === 1 ? '1 que la sirve' : `${served} que la sirven`} desde otra zona`;
}

// ── Indicadores ─────────────────────────────────────────────────────────────

export type KpiKey = 'zones' | 'measured' | 'simulated' | 'declarative' | 'rules';

export interface Kpi {
  key: KpiKey;
  label: string;
  value: number;
  /** El total de instalaciones, para leer «3 / 14». */
  of?: number;
  foot: string;
  /** Hay medidas sin datos recientes: el pie lleva un punto rojo. */
  alert?: boolean;
  /** Los servicios con regla, como tags. */
  tags?: string[];
}

function zonesFoot(zones: readonly Zone[]): string {
  const interior = zones.filter((zone) => zone.kind === 'interior').length;
  const exterior = zones.length - interior;
  const inside = interior === 1 ? '1 interior' : `${interior} interiores`;
  if (exterior === 0) return inside;
  return `${inside} y ${exterior === 1 ? 'el exterior' : `${exterior} exteriores`}`;
}

/**
 * Los cuatro indicadores: zonas, medidas, simuladas y, si hay declarativas,
 * cuántas; si no, los servicios con regla. `recentKnown`: ya se sabe qué
 * medidas tienen datos recientes (el estado de la ingesta ha llegado).
 */
export function buildingKpis(
  detail: BuildingDetail,
  origins: ReadonlyMap<string, InstallationOrigin>,
  { simulation, recentKnown }: { simulation: boolean; recentKnown: boolean },
): Kpi[] {
  const counts = originCounts(origins);
  const total = detail.installations.length;
  const measured = counts.measured + counts.no_data;
  const withoutData = detail.installations.filter((installation) => origins.get(installation.id) === 'no_data');
  // Sin adaptador nunca ha tenido datos; el resto, sí, pero no en las últimas 24 h.
  const unconnected = withoutData.filter((installation) => !installation.connected);
  const stale = withoutData.filter((installation) => installation.connected);
  const namesOf = (items: readonly InstallationView[]) =>
    listPhrase([...new Set(items.map((installation) => lowerFirst(INSTALLATION_TYPE_LABELS[installation.type])))]);
  const withoutDataFoot = [
    stale.length > 0 ? `${stale.length} sin datos recientes: ${namesOf(stale)}` : '',
    unconnected.length > 0 ? `${unconnected.length} sin adaptador: ${namesOf(unconnected)}` : '',
  ]
    .filter((part) => part !== '')
    .join(' · ');
  const measuredFoot = simulation
    ? 'en esta base todo se simula'
    : measured === 0
      ? 'ninguna con adaptador real'
      : withoutData.length > 0
        ? withoutDataFoot
        : recentKnown
          ? 'todas con datos en las últimas 24 h'
          : 'con adaptador real';
  const simulatedFoot = simulation
    ? 'toda la base es de simulación'
    : counts.simulated === 0
      ? 'ninguna'
      : counts.simulated === total
        ? 'todas: el simulador habla su protocolo nativo'
        : 'virtuales: sus datos los da el simulador';
  const ruleServices = detail.services
    .filter((service) => service.state === 'rule')
    .map((service) => service.serviceId);
  return [
    { key: 'zones', label: 'Zonas', value: detail.zones.length, foot: zonesFoot(detail.zones) },
    {
      key: 'measured',
      label: 'Instalaciones medidas',
      value: measured,
      of: total,
      foot: measuredFoot,
      alert: !simulation && counts.no_data > 0,
    },
    { key: 'simulated', label: 'Instalaciones simuladas', value: counts.simulated, of: total, foot: simulatedFoot },
    counts.declarative > 0
      ? {
          key: 'declarative',
          label: 'Instalaciones declarativas',
          value: counts.declarative,
          of: total,
          foot: 'sin comunicaciones: cuentan en el cuestionario',
        }
      : { key: 'rules', label: 'Servicios con regla', value: ruleServices.length, foot: '', tags: ruleServices },
  ];
}

// ── Clasificación de los 54 servicios ───────────────────────────────────────

/** De más evidencia a menos: así se ordenan las casillas de cada dominio. */
export const STATE_ORDER: readonly ApplicabilityState[] = [
  'rule',
  'missing_data',
  'declarative',
  'partial',
  'inferable_no_rule',
  'absent_scored_zero',
  'not_present',
  'not_applicable',
];

export interface ServiceTile {
  service: ServiceApplicabilityView;
  /** Un punto: la regla usa datos simulados, o faltan datos para evaluarla. */
  mark: 'simulated' | 'missing' | undefined;
  /** Solo las que tienen regla abren su evidencia en Servicios. */
  link: boolean;
}

export interface DomainRow {
  id: string;
  name: string;
  tiles: ServiceTile[];
}

/**
 * Las instalaciones de las que bebe una regla: las de las zonas de sus unidades
 * (o que las sirven), el equipo de la unidad y, en una unidad sin zonas, las de
 * todo el edificio. La API no dice qué series usa cada regla: es por dónde se ejecuta.
 */
export function ruleInstallations(service: ServiceApplicabilityView, detail: BuildingDetail): InstallationView[] {
  const zoneIds = new Set(detail.zones.map((zone) => zone.id));
  return detail.installations.filter((installation) =>
    service.units.some((unit) =>
      unit.zones.length === 0
        ? !zoneIds.has(installation.zone) || installation.id === unit.id
        : installation.id === unit.id ||
          unit.zones.includes(installation.zone) ||
          installation.serves.some((zone) => unit.zones.includes(zone)),
    ),
  );
}

function serviceMark(
  service: ServiceApplicabilityView,
  detail: BuildingDetail,
  origins: ReadonlyMap<string, InstallationOrigin>,
  simulation: boolean,
): ServiceTile['mark'] {
  if (service.state === 'missing_data') return 'missing';
  if (service.state !== 'rule') return undefined;
  // Una medida sin datos recientes (como el inversor) deja a la regla sin datos, aunque tenga unidad.
  if (ruleInstallations(service, detail).some((installation) => origins.get(installation.id) === 'no_data')) {
    return 'missing';
  }
  return simulation || service.units.some((unit) => unit.origin !== 'measured') ? 'simulated' : undefined;
}

/**
 * Una fila por dominio; dentro, por estado y, a igual estado, en el orden del
 * catálogo. `origins` dice qué instalaciones están sin datos recientes.
 */
export function classificationRows(
  detail: BuildingDetail,
  origins: ReadonlyMap<string, InstallationOrigin>,
  simulation: boolean,
): DomainRow[] {
  const rank = (state: ApplicabilityState) => STATE_ORDER.indexOf(state);
  return detail.domains.map((domain) => ({
    id: domain.id,
    name: domain.name,
    tiles: detail.services
      .filter((service) => service.domain === domain.id)
      .sort((first, second) => rank(first.state) - rank(second.state))
      .map((service) => ({
        service,
        mark: serviceMark(service, detail, origins, simulation),
        link: service.state === 'rule',
      })),
  }));
}

/** Cuántos servicios hay en cada estado, en el orden de `STATE_ORDER` y sin los que no tienen ninguno. */
export function stateCounts(services: readonly ServiceApplicabilityView[]): [ApplicabilityState, number][] {
  return STATE_ORDER.map((state): [ApplicabilityState, number] => [
    state,
    services.filter((service) => service.state === state).length,
  ]).filter(([, count]) => count > 0);
}

/** El chip elegido en la clasificación: un estado, o todos. */
export type StateFilter = ApplicabilityState | 'all';

/** El recuento de un dominio: «6» sin filtro; con él, «2 / 6». */
export function domainCount(row: Pick<DomainRow, 'tiles'>, filter: StateFilter): string {
  if (filter === 'all') return String(row.tiles.length);
  const matching = row.tiles.filter((tile) => tile.service.state === filter).length;
  return `${matching} / ${row.tiles.length}`;
}

/** Para lectores: «Calefacción, 3 servicios: 1 con regla, 1 declarativo y 1 no presente». */
export function domainDescription(row: Pick<DomainRow, 'name' | 'tiles'>): string {
  const parts = stateCounts(row.tiles.map((tile) => tile.service)).map(
    ([state, count]) => `${count} ${APPLICABILITY_LABELS[state]}`,
  );
  const services = row.tiles.length === 1 ? '1 servicio' : `${row.tiles.length} servicios`;
  return `${row.name}, ${services}: ${listPhrase(parts)}`;
}

/** Cada punto en la leyenda del mosaico: «faltan datos», como el estado. */
export const TILE_MARK_LEGEND: Record<NonNullable<ServiceTile['mark']>, string> = {
  simulated: 'regla con datos simulados',
  missing: 'faltan datos',
};

/** Lo que dice el punto de una casilla, para el tooltip y los lectores; empieza como su leyenda. */
export const TILE_MARK_LABELS: Record<NonNullable<ServiceTile['mark']>, string> = {
  simulated: 'se evalúa con datos simulados',
  missing: 'faltan datos de alguna de sus instalaciones',
};

/** Lo que se declaró en el cuestionario: «nivel 2 declarado» o que falta la respuesta; nada si no es declarativo. */
export function declaredLevelNote(service: ServiceApplicabilityView): string | undefined {
  if (service.state !== 'declarative') return undefined;
  return service.declaredLevel === null
    ? 'falta la respuesta del cuestionario'
    : `nivel ${service.declaredLevel} declarado`;
}

/** Lo que se dice de una casilla además de su estado: el nivel declarado y su punto, si no lo repite. */
export function tileNotes(tile: ServiceTile): string[] {
  const mark = tile.mark && tile.service.state !== 'missing_data' ? TILE_MARK_LABELS[tile.mark] : undefined;
  return [declaredLevelNote(tile.service), mark].filter((note): note is string => note !== undefined);
}

/** «H-1a, Control de la emisión: con regla, se evalúa con datos simulados. Abrir en Servicios». */
export function tileDescription(tile: ServiceTile): string {
  const { serviceId, name, state } = tile.service;
  const notes = tileNotes(tile)
    .map((note) => `, ${note}`)
    .join('');
  return `${serviceId}, ${name}: ${APPLICABILITY_LABELS[state]}${notes}${tile.link ? '. Abrir en Servicios' : ''}`;
}

/** Qué puntos hay en el mosaico, para no poner en la leyenda los que no salen. */
export function tileMarks(rows: readonly DomainRow[]): NonNullable<ServiceTile['mark']>[] {
  const marks = new Set(rows.flatMap((row) => row.tiles.map((tile) => tile.mark)));
  return (['simulated', 'missing'] as const).filter((mark) => marks.has(mark));
}

export interface ServiceListRow {
  service: ServiceApplicabilityView;
  domain: string;
}

/** La vista Tabla: en el orden del catálogo y solo el estado elegido. */
export function classificationList(detail: BuildingDetail, filter: StateFilter): ServiceListRow[] {
  const domainNames = new Map(detail.domains.map((domain) => [domain.id, domain.name]));
  return detail.services
    .filter((service) => filter === 'all' || service.state === filter)
    .map((service) => ({ service, domain: domainNames.get(service.domain) ?? service.domain }));
}

/** «5 de 8 reglas aplican aquí»: con regla o con su regla a falta de datos. */
export function rulesApplying(detail: BuildingDetail): { applying: number; total: number } {
  const ruleServices = new Set(detail.ruleServices);
  return {
    applying: detail.services.filter(
      (service) =>
        ruleServices.has(service.serviceId) && (service.state === 'rule' || service.state === 'missing_data'),
    ).length,
    total: ruleServices.size,
  };
}

// ── Para medir más ──────────────────────────────────────────────────────────

/** Todas las instalaciones son simuladas: un edificio de prueba, sin nada que comprar. */
export function isAllSimulated(detail: BuildingDetail): boolean {
  return (
    detail.installations.length > 0 && detail.installations.every((installation) => installation.origin === 'simulated')
  );
}

/** Sensores y servicios externos: no son los equipos con los que se prueba que el motor generaliza. */
const AUXILIARY_TYPES: ReadonlySet<InstallationView['type']> = new Set([
  'environment_sensor',
  'weather_service',
  'grid_tariff',
]);

/** El aviso de un edificio de prueba, con sus equipos: «(bomba de calor, cargador de VE y batería)». */
export function simulatedBuildingNotice(detail: BuildingDetail): string {
  const equipment = [
    ...new Set(
      detail.installations
        .filter((installation) => !AUXILIARY_TYPES.has(installation.type))
        .map((installation) => lowerFirst(INSTALLATION_TYPE_LABELS[installation.type])),
    ),
  ];
  const which = equipment.length > 0 ? ` (${listPhrase(equipment)})` : '';
  return `Todas sus instalaciones son simuladas: sirve para comprobar que el motor generaliza${which} sin tocar su código.`;
}

export interface MeasureItem {
  serviceId: string;
  /** La primera métrica que falta, para el icono. */
  metric: Metric;
  /** Qué medir y dónde: «Temperatura · Salón y Cocina». */
  what: string;
  /** Qué cambiaría. */
  text: string;
  /** Solo los servicios con regla tienen evidencia que abrir. */
  link: boolean;
}

type Missing = ServiceApplicabilityView['toInstall'][number]['missing'][number];

function wherePhrase(missing: Missing, short: ReadonlyMap<string, string>): string {
  if (missing.zones.includes(WHOLE_BUILDING_ID)) return 'en cualquier parte del edificio';
  const names = missing.zones.map((zone) => short.get(zone) ?? zone);
  return missing.count >= names.length ? listPhrase(names) : `${missing.count} de ${listPhrase(names, 'o')}`;
}

/**
 * Lo que falta instalar para evaluar cada servicio con datos medidos: la
 * primera de las alternativas que da el motor (las de menos que instalar).
 * Lo que va al mismo sitio, junto: «CO₂ y ocupación · Salón».
 */
export function measureMore(detail: BuildingDetail): MeasureItem[] {
  const short = shortZoneNames(detail.zones);
  return detail.services.flatMap((service): MeasureItem[] => {
    const option = service.toInstall[0];
    const first = option?.missing[0]?.metrics[0];
    if (!option || first === undefined) return [];
    const byPlace = new Map<string, string[]>();
    for (const missing of option.missing) {
      const where = wherePhrase(missing, short);
      byPlace.set(where, [...(byPlace.get(where) ?? []), metricsPhrase(missing.metrics, 'o')]);
    }
    const what = [...byPlace].map(([where, metrics]) => `${upperFirst(listPhrase(metrics))} · ${where}`).join(' + ');
    const text =
      service.state === 'rule'
        ? `${service.name}. Hoy se evalúa con datos simulados: con esto se podría evaluar con datos medidos.`
        : `${service.name}. Hoy faltan datos para evaluarlo: con esto se evaluaría con datos medidos.`;
    return [{ serviceId: service.serviceId, metric: first, what, text, link: service.state === 'rule' }];
  });
}
