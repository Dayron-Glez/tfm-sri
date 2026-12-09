// Lo que la sección Servicios y la evidencia de una unidad calculan, sin
// dibujar nada (PLAN §11): la lista agrupada por servicio, qué unidad está
// abierta, los «Por qué» con su cifra, lo que falta para juzgar, la escalera de
// niveles, la nota de los datos que faltan y la ventana ampliada. Todo sale de
// la API y del perfil: ningún nombre de zona ni de equipo fijado. Puro, con tests.
import type { DailySeries, ServiceEvidence } from '@sri/shared/api';
import { EMPTY_DAY_COVERAGE, METRIC_LABELS, addDays, formatDayShort, formatNumber, formatShare } from '../format.ts';
import type { UnitRow } from './summary-view.ts';

// ── Lista de servicios con regla ────────────────────────────────────────────

export interface ServiceListItem {
  /** «L-2|living_room», como las filas del resumen. */
  key: string;
  serviceId: string;
  unitId: string;
  row: UnitRow;
  /** A alguna de sus series le falta algún día (menos de la mitad de los datos). */
  missingData: boolean;
  /** Lo que lee un lector de pantalla: «L-2, Salón · planta baja: nivel 3 de 4, datos simulados». */
  label: string;
}

export interface ServiceListGroup {
  serviceId: string;
  /** El nombre corto del catálogo (D-108). */
  serviceShortName: string;
  items: ServiceListItem[];
  /** «L-1a, Luz según ocupación: 2 unidades». */
  label: string;
}

const units = (count: number) => `${count} ${count === 1 ? 'unidad' : 'unidades'}`;

/**
 * Las unidades con regla agrupadas por servicio, en el orden en que llegan:
 * cada servicio una vez, con sus unidades debajo. `missingData` son las claves
 * de las unidades a las que les faltan datos (ver `unitMissesData`).
 */
export function serviceListGroups(rows: readonly UnitRow[], missingData: ReadonlySet<string>): ServiceListGroup[] {
  const groups = new Map<string, ServiceListGroup>();
  for (const row of rows) {
    let group = groups.get(row.serviceId);
    if (!group) {
      group = { serviceId: row.serviceId, serviceShortName: row.serviceShortName, items: [], label: '' };
      groups.set(row.serviceId, group);
    }
    const missing = missingData.has(row.key);
    const level = row.level === null ? 'desconocido' : `nivel ${row.level} de ${row.maxLevel}`;
    group.items.push({
      key: row.key,
      serviceId: row.serviceId,
      unitId: row.unitId,
      row,
      missingData: missing,
      label: `${row.serviceId}, ${row.place.label}: ${level}${row.simulated ? ', datos simulados' : ''}${missing ? ', faltan datos' : ''}`,
    });
  }
  return [...groups.values()].map((group) => ({
    ...group,
    label: `${group.serviceId}, ${group.serviceShortName}: ${units(group.items.length)}`,
  }));
}

/** «9 unidades · 4 sin juzgar». */
export function serviceListMeta(rows: readonly Pick<UnitRow, 'level'>[]): string {
  const unknown = rows.filter((row) => row.level === null).length;
  return `${units(rows.length)} · ${unknown} sin juzgar`;
}

/**
 * La unidad abierta: la de la ruta si existe; si la ruta solo trae el
 * servicio, o una unidad que no está, su primera unidad; sin servicio en la
 * ruta, la primera de la lista. Si la ruta pide un servicio sin unidades en
 * esta ventana, ninguna: abrir la de otro servicio confundiría (la ruta sigue
 * diciendo el pedido).
 */
export function selectedUnit(
  rows: readonly UnitRow[],
  serviceId: string | undefined,
  unitId: string | undefined,
): UnitRow | undefined {
  if (serviceId === undefined) return rows[0];
  return (
    rows.find((row) => row.serviceId === serviceId && row.unitId === unitId) ??
    rows.find((row) => row.serviceId === serviceId)
  );
}

/** A alguna serie de la unidad le falta algún día: menos de la mitad de sus datos. */
export function unitMissesData(daily: readonly DailySeries[]): boolean {
  return daily.some((series) => series.points.some((point) => point.coverage < EMPTY_DAY_COVERAGE));
}

/** Las claves «servicio|unidad» de las unidades a las que les faltan datos, de las evidencias ya cargadas. */
export function unitsMissingData(evidences: readonly Pick<ServiceEvidence, 'serviceId' | 'units'>[]): Set<string> {
  return new Set(
    evidences.flatMap((evidence) =>
      evidence.units
        .filter((unit) => unitMissesData(unit.daily))
        .map((unit) => `${evidence.serviceId}|${unit.unit.id}`),
    ),
  );
}

// ── Por qué ─────────────────────────────────────────────────────────────────

type EvidenceItem = ServiceEvidence['units'][number]['evidence'][number];

export interface WhyItem {
  key: string;
  /** «Días con arranques». */
  label: string;
  /** «4 de 5», «60 %», «19 min», «—». */
  value: string;
  /** La explicación de la regla, en castellano. */
  text: string;
}

/** Las cifras con sentido para cada unidad de un KPI: 19 min, 1155 ppm, 0,2 °C. */
const KPI_DECIMALS: Record<string, number> = { min: 0, ppm: 0, 'ppm/h': 0, h: 0, '°C': 1, kWh: 1 };

/** Cómo se lee la cifra de una evidencia: lo dicen `kind` y `unit`, no el nombre del KPI. */
type EvidenceFormat = Pick<EvidenceItem, 'kind' | 'unit'>;

/** El nombre del KPI sin la unidad que el motor le pone al final entre paréntesis («… (min)»). */
function kpiName({ kpi, unit }: Pick<EvidenceItem, 'kpi' | 'unit'>): string {
  const suffix = unit === undefined ? '' : ` (${unit})`;
  return suffix !== '' && kpi.endsWith(suffix) ? kpi.slice(0, -suffix.length) : kpi;
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function kpiNumber(value: number, { kind, unit }: EvidenceFormat): string {
  const decimals = kind === 'count' ? 0 : unit === undefined ? 2 : (KPI_DECIMALS[unit] ?? 2);
  return formatNumber(value, decimals);
}

/**
 * Lo que le falta a una evidencia para que la regla juzgue; null si no le falta
 * nada (ya llega al mínimo y la regla no juzga por otro motivo, por ejemplo).
 */
function shortfall(item: Pick<EvidenceItem, 'value' | 'required'>): number | null {
  return item.required !== undefined && (item.value ?? 0) < item.required ? item.required : null;
}

/** La cifra de una evidencia: con lo que hace falta si la regla aún no juzga («4 de 5»). */
export function evidenceValue(item: EvidenceFormat & Pick<EvidenceItem, 'value' | 'required'>): string {
  if (item.value === null) return '—';
  if (item.kind === 'share') return formatShare(item.value);
  const number = kpiNumber(item.value, item);
  const suffix = item.unit === undefined ? '' : ` ${item.unit}`;
  const required = shortfall(item);
  return required === null ? `${number}${suffix}` : `${number} de ${kpiNumber(required, item)}${suffix}`;
}

export function whyItems(evidence: readonly EvidenceItem[]): WhyItem[] {
  return evidence.map((item) => ({
    key: item.kpi,
    label: capitalize(kpiName(item)),
    value: evidenceValue(item),
    text: item.explanation,
  }));
}

// ── Aún no se puede juzgar ──────────────────────────────────────────────────

export interface PendingJudgement {
  /** «4 de 5 días con arranques», «sin serie del equipo». */
  summary: string;
  /** Lo que hace falta y lo que hay; null si no falta una cantidad sino una serie. */
  need: number | null;
  have: number;
  /** Lo que se mide, para el medidor: «días con arranques». */
  measure: string;
  /** El medidor por tramos, uno por cada día o evento que hace falta; null si va continuo (horas, kWh, muchos). */
  segments: number | null;
  /** El motivo cuando no es una cantidad: la explicación de la regla. */
  reason: string | null;
}

/** Más tramos no se distinguen: el medidor pasa a ser una barra continua. */
const MAX_METER_SEGMENTS = 12;

/**
 * Por qué una unidad aún no tiene nivel, de la evidencia que la deja en
 * «desconocido»: lo que falta (con `required`) o el motivo (una serie que no
 * hay, por ejemplo). Si el KPI ya llega al mínimo, lo que falta no es una
 * cantidad: va el motivo.
 */
export function pendingJudgement(evidence: readonly EvidenceItem[]): PendingJudgement {
  const blocking = evidence.find((item) => item.required !== undefined) ?? evidence[0];
  if (!blocking) {
    return { summary: 'sin evidencias', need: null, have: 0, measure: '', segments: null, reason: null };
  }
  const name = kpiName(blocking);
  const need = shortfall(blocking);
  if (need === null) {
    return {
      summary:
        blocking.value === null
          ? `sin ${name}`
          : blocking.kind === 'count'
            ? `${kpiNumber(blocking.value, blocking)} ${name}`
            : `${evidenceValue(blocking)} · ${name}`,
      need: null,
      have: blocking.value ?? 0,
      measure: name,
      segments: null,
      reason: blocking.explanation,
    };
  }
  const have = Math.max(0, blocking.value ?? 0);
  const count = `${kpiNumber(have, blocking)} de ${kpiNumber(need, blocking)}`;
  return {
    // «4 de 5 días con arranques»; una cantidad, con su unidad: «1,5 de 5 kWh · energía cargada».
    summary:
      blocking.kind === 'count' || blocking.unit === undefined
        ? `${count} ${name}`
        : `${count} ${blocking.unit} · ${name}`,
    need,
    have,
    measure: name,
    // Tramos solo para lo que se cuenta (días, eventos): unas horas o unos kWh van en barra continua.
    segments:
      blocking.kind === 'count' && Number.isInteger(need) && need > 0 && need <= MAX_METER_SEGMENTS ? need : null,
    reason: null,
  };
}

/** Si ampliar la ventana puede servir: solo si falta una cantidad. */
export function canWiden(pending: Pick<PendingJudgement, 'need' | 'have'>): boolean {
  return pending.need !== null && pending.need > 0 && pending.have < pending.need;
}

/** «Falta 1», «Faltan 3»; nada si ya llega. */
export function missingCount(pending: Pick<PendingJudgement, 'need' | 'have'>): string {
  if (pending.need === null || pending.have >= pending.need) return '';
  const missing = pending.need - pending.have;
  return Number.isInteger(missing) && missing === 1 ? 'Falta 1' : `Faltan ${formatNumber(missing, 1)}`;
}

/** La ventana a la que se amplía para juzgar con más días. */
export const WIDE_WINDOW_DAYS = 14;

/**
 * Los 14 días que acaban donde acaba la ventana, para «Ampliar a 14 días»;
 * null si la ventana ya es así de larga.
 */
export function widenedWindow(window: { to: string; days: number }): { from: string; to: string } | null {
  return window.days >= WIDE_WINDOW_DAYS ? null : { from: addDays(window.to, -WIDE_WINDOW_DAYS), to: window.to };
}

// ── Escalera de niveles ─────────────────────────────────────────────────────

export interface LadderRung {
  level: number;
  description: string;
  /** El inferido, uno por debajo (alcanzado) o por encima. */
  state: 'current' | 'met' | 'above';
}

export function ladderRungs(levels: ServiceEvidence['levels'], level: number | null): LadderRung[] {
  return [...levels]
    .sort((a, b) => a.level - b.level)
    .map((item) => ({
      level: item.level,
      description: item.description,
      state: level === null || item.level > level ? 'above' : item.level === level ? 'current' : 'met',
    }));
}

// ── Datos que faltan ────────────────────────────────────────────────────────

export interface DataNote {
  title: string;
  text: string;
}

/**
 * Una nota si a alguna serie de la unidad le faltan días: la que más días
 * pierde, con su nombre del perfil. Si los huecos llegan hasta el final de la
 * ventana, desde cuándo no envía datos. Cuenta los días que se dibujan (al
 * menos la mitad de los datos); la regla usa también los demás intervalos.
 */
export function missingDataNote(
  daily: readonly DailySeries[],
  seriesName: (installation: string) => string,
): DataNote | null {
  const withHoles = daily
    .map((series) => ({
      series,
      covered: series.points.filter((point) => point.coverage >= EMPTY_DAY_COVERAGE).length,
    }))
    .filter(({ series, covered }) => covered < series.points.length)
    .sort((a, b) => a.covered / a.series.points.length - b.covered / b.series.points.length);
  const worst = withHoles[0];
  if (!worst) return null;
  const { series, covered } = worst;
  const name = seriesName(series.installation);
  const lastCovered = series.points.findLastIndex((point) => point.coverage >= EMPTY_DAY_COVERAGE);
  const title =
    covered === 0
      ? `${name} no tiene datos en este periodo.`
      : lastCovered < series.points.length - 1
        ? `${name} no envía datos desde el ${formatDayShort(series.points[lastCovered + 1]!.date)}.`
        : `${name} tiene días sin datos.`;
  const days = series.points.length;
  const metric = METRIC_LABELS[series.metric].toLowerCase();
  // La regla usa todos los intervalos que hay; la mitad de los datos es solo lo que hace falta para dibujar el día.
  const have = covered === 1 ? 'tiene' : 'tienen';
  return {
    title,
    text:
      days === 1
        ? `El día de ${metric} no llega a la mitad de los datos.`
        : `${covered} de los ${days} días de ${metric} ${have} al menos la mitad de los datos.`,
  };
}
