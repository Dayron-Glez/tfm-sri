// Resultados de la API (D-96): estimación, evidencia de un servicio,
// comparación con el diario y estado de los datos. Se calculan al pedirlos y se
// guardan en memoria por edificio, base y ventana; `clear` los vacía. Se guarda
// la promesa, así que dos peticiones iguales a la vez calculan una sola vez.
import type { SeriesStatusQuery, SeriesStatusReport } from '@sri/collector';
import { addDays, localMidnight, localTime, type DiaryEntry, type Profile, type Timestamp } from '@sri/shared';
import type {
  ApiDatabase,
  ComparisonResponse,
  DailySeries,
  DataStatusResponse,
  EstimateResponse,
  ServiceEvidence,
  UnitResult,
  WindowQuery,
} from '@sri/shared/api';
import { compareCampaign } from '../campaign.ts';
import { periodLabel, type ComparisonSummary } from '../compare.ts';
import type { DataSource } from '../datasource/datasource.ts';
import { unitSeries } from '../datasource/load-dataset.ts';
import { inferLevels, type Inference, type RuleResult } from '../infer.ts';
import { seriesUsedBy } from '../rules/rule.ts';
import { ruleFor } from '../rules/rules.ts';
import { estimateSri, type SriEstimate } from '../scoring/estimate.ts';
import { inferenceSetup, loadWindowDataset, type InferenceSetup, type SetupConfig } from '../window.ts';
import { dailySeries } from './daily.ts';

const DEFAULT_WINDOW_DAYS = 7;
/** Más días tardan demasiado en una petición: la campaña entera son 42. */
const MAX_WINDOW_DAYS = 62;
const DATA_STATUS_HOURS = 24;
const HOUR_MS = 3_600_000;
/** Cada ventana guarda su inferencia y sus series por días: se quedan solo las últimas. */
const MAX_CACHED_WINDOWS = 20;

/** Un error de la petición (400), con un texto que se puede enseñar. */
export class ApiInputError extends Error {
  readonly statusCode = 400;
}

/** Lo que la API lee de cada base. */
export interface ResultSources {
  dataSource(database: ApiDatabase): DataSource;
  seriesStatus(database: ApiDatabase, query: SeriesStatusQuery): Promise<SeriesStatusReport>;
  /** El diario con que se compara la base (`config/diarios.yaml`, D-109). */
  diary(database: ApiDatabase): DiaryEntry[];
}

export interface ResultStoreOptions {
  setupConfig: SetupConfig;
  sources: ResultSources;
  now?: () => Timestamp;
}

interface ResolvedWindow {
  database: ApiDatabase;
  from: string;
  to: string;
  days: number;
}

interface WindowResult {
  window: ResolvedWindow;
  inference: Inference;
  estimate: SriEstimate;
  /** Las series de cada unidad, por días: «servicio|unidad». */
  daily: Map<string, DailySeries[]>;
}

const unitKey = (serviceId: string, unitId: string) => `${serviceId}|${unitId}`;

export class ResultStore {
  private readonly windows = new Map<string, Promise<WindowResult>>();
  private readonly comparisons = new Map<string, Promise<ComparisonResponse>>();
  private readonly now: () => Timestamp;
  private readonly options: ResultStoreOptions;

  constructor(options: ResultStoreOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  /** Vacía lo calculado de un edificio: la próxima petición vuelve a leer la base. */
  clear(building: string): void {
    for (const cache of [this.windows, this.comparisons] as const) {
      for (const key of cache.keys()) if (key.startsWith(`${building}|`)) cache.delete(key);
    }
  }

  async estimate(profile: Profile, query: WindowQuery): Promise<EstimateResponse> {
    const result = await this.windowResult(profile, query);
    const { estimate, inference, window } = result;
    const servicesById = new Map(this.options.setupConfig.catalog.services.map((service) => [service.id, service]));
    return {
      ...windowFields(profile, window),
      total: estimate.total,
      sriClass: estimate.sriClass,
      sriClasses: [...this.options.setupConfig.catalog.sri_classes].sort((a, b) => a.min - b.min),
      keyFunctionalities: estimate.keyFunctionalities,
      services: estimate.services.map((score) => ({
        serviceId: score.serviceId,
        name: servicesById.get(score.serviceId)?.name_es ?? score.serviceId,
        shortName: servicesById.get(score.serviceId)?.short_es ?? score.serviceId,
        domain: score.domain,
        status: score.status,
        levels: score.levels,
        maxLevel: servicesById.get(score.serviceId)?.max_level ?? Math.max(0, ...score.levels),
        usesSimulatedData: score.usesSimulatedData,
      })),
      coverage: estimate.coverage,
      results: inference.results.map(unitResult),
    };
  }

  /**
   * La evidencia de un servicio que se infiere con su regla en este edificio
   * (aplicabilidad `rule`), o undefined si no: sin regla, sin unidades o sin datos.
   */
  async serviceEvidence(profile: Profile, serviceId: string, query: WindowQuery): Promise<ServiceEvidence | undefined> {
    const service = this.options.setupConfig.catalog.services.find((item) => item.id === serviceId);
    const applicability = this.setupOf(profile, query.database).applicability.services.find(
      (item) => item.serviceId === serviceId,
    );
    if (!service || !ruleFor(serviceId) || applicability?.state !== 'rule') return undefined;
    const result = await this.windowResult(profile, query);
    return {
      ...windowFields(profile, result.window),
      serviceId,
      name: service.name_es,
      shortName: service.short_es,
      domain: service.domain,
      levels: service.levels.map((level) => ({ level: level.level, description: level.description_es })),
      confidenceThresholds: { high: this.options.setupConfig.thresholds.confidence.high },
      units: result.inference.results
        .filter((item) => item.serviceId === serviceId)
        .map((item) => ({
          ...unitResult(item),
          evidence: item.evidence,
          daily: result.daily.get(unitKey(serviceId, item.unit.id)) ?? [],
        })),
    };
  }

  comparison(profile: Profile, database: ApiDatabase): Promise<ComparisonResponse> {
    return this.cached(this.comparisons, `${profile.building}|${database}`, async () => {
      const simulation = database === 'sri_sim';
      const { comparison, pending } = await compareCampaign(
        this.options.sources.dataSource(database),
        this.setupOf(profile, database),
        { simulation, now: this.now() },
      );
      return {
        building: profile.building,
        database,
        simulation,
        pendingWeeks: pending.length,
        pending: pending.map((week) => ({
          period: periodLabel(week.period),
          periodFrom: week.period.from,
          week: week.number,
          first: week.first,
          last: week.last,
          comparedOn: week.next,
        })),
        rows: comparison.rows.map((row) => ({
          period: periodLabel(row.week.period),
          periodFrom: row.week.period.from,
          week: row.week.number,
          first: row.week.first,
          windowFirst: row.week.windowFirst,
          last: row.week.last,
          serviceId: row.serviceId,
          unitId: row.unit.id,
          expected: row.expected,
          inferred: row.inferred,
          confidence: row.confidence,
          hit: row.hit,
          simulated: row.simulated,
          dataCoverage: row.dataCoverage,
        })),
        real: summaryView(comparison.real),
        simulated: summaryView(comparison.simulated),
      };
    });
  }

  /** Siempre en vivo: es el estado de la ingesta de las últimas 24 h. */
  async dataStatus(profile: Profile, database: ApiDatabase): Promise<DataStatusResponse> {
    const to = this.now();
    const from = to - DATA_STATUS_HOURS * HOUR_MS;
    const report = await this.options.sources.seriesStatus(database, {
      profile,
      maps: this.options.setupConfig.maps,
      settings: this.options.setupConfig.ingest,
      from,
      to,
    });
    return {
      building: profile.building,
      database,
      sourceStates: report.sourceStates,
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      series: report.series.map((status) => ({
        installation: status.installation,
        metric: status.metric,
        origin: status.origin,
        connector: status.connector,
        samples: status.samples,
        suspectSamples: status.suspectSamples,
        lastAt: status.lastAt === null ? null : new Date(floorToHour(status.lastAt)).toISOString(),
        gaps: status.gaps.length,
        largestGapSeconds: status.gaps.length === 0 ? null : Math.max(...status.gaps.map((gap) => gap.seconds)),
        externalGaps: status.externalGaps.length,
        sourceState: status.sourceState,
      })),
    };
  }

  private windowResult(profile: Profile, query: WindowQuery): Promise<WindowResult> {
    const window = this.resolveWindow(profile, query);
    const key = `${profile.building}|${window.database}|${window.from}|${window.to}`;
    return this.cached(
      this.windows,
      key,
      async () => {
        const setup = this.setupOf(profile, window.database);
        const dataset = await loadWindowDataset(
          this.options.sources.dataSource(window.database),
          setup,
          localMidnight(window.from, profile.timezone),
          localMidnight(window.to, profile.timezone),
        );
        const inference = inferLevels(dataset, setup.applicability, setup.thresholds);
        const daily = new Map<string, DailySeries[]>();
        for (const result of inference.results) {
          const rule = ruleFor(result.serviceId);
          if (!rule) continue;
          // Solo las que pesan en el nivel: el relé de un enchufe no, si hay potencia (#118).
          const series = [...new Set(seriesUsedBy(rule, unitSeries(dataset, rule.requires, result.unit)))];
          daily.set(
            unitKey(result.serviceId, result.unit.id),
            series.map((item) => dailySeries(dataset, item)),
          );
        }
        return {
          window,
          inference,
          estimate: estimateSri(this.options.setupConfig.catalog, setup.applicability, inference.results),
          daily,
        };
      },
      MAX_CACHED_WINDOWS,
    );
  }

  /** La ventana pedida o, por defecto, los últimos 7 días completos. */
  private resolveWindow(profile: Profile, query: WindowQuery): ResolvedWindow {
    const today = localTime(this.now(), profile.timezone).date;
    const to = query.to ?? today;
    const from = query.from ?? addDays(to, -DEFAULT_WINDOW_DAYS);
    const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
    if (days < 1) throw new ApiInputError('La ventana tiene que tener al menos un día: «from» va antes de «to»');
    if (days > MAX_WINDOW_DAYS) throw new ApiInputError(`La ventana no puede pasar de ${MAX_WINDOW_DAYS} días`);
    // Un backfill escribe los días enteros, también los futuros; la base real aún no los tiene (D-93).
    if (query.database === 'sri_real' && localMidnight(to, profile.timezone) > this.now()) {
      throw new ApiInputError('En sri_real la ventana tiene que acabar antes de hoy: los días a medias no cuentan');
    }
    return { database: query.database, from, to, days };
  }

  /**
   * Con el perfil de esta petición: así «Recalcular» ve un perfil que ha
   * cambiado. Es barato (aplicabilidad). Cada base, con su diario (D-109).
   */
  private setupOf(profile: Profile, database: ApiDatabase): InferenceSetup {
    return inferenceSetup(profile, { ...this.options.setupConfig, diary: this.options.sources.diary(database) });
  }

  private cached<Value>(
    cache: Map<string, Promise<Value>>,
    key: string,
    compute: () => Promise<Value>,
    maxEntries = Number.POSITIVE_INFINITY,
  ): Promise<Value> {
    const existing = cache.get(key);
    if (existing) return existing;
    const promise = compute();
    cache.set(key, promise);
    // El Map guarda el orden de entrada: se van primero las más antiguas.
    while (cache.size > maxEntries) cache.delete(cache.keys().next().value!);
    // Un fallo no se guarda: la próxima petición lo vuelve a intentar. Solo se
    // borra si sigue siendo esta promesa: tras un «Recalcular» puede haber otra.
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key);
    });
    return promise;
  }
}

/**
 * El último dato, a la hora: basta para saber si un sensor está vivo, y al
 * minuto delataría cuándo hay alguien en una zona (el de un sensor de
 * presencia, una luz o una ventana). Evidencias de ocupación agregadas (D-96).
 */
function floorToHour(timestamp: Timestamp): Timestamp {
  return Math.floor(timestamp / HOUR_MS) * HOUR_MS;
}

function windowFields(profile: Profile, window: ResolvedWindow) {
  return {
    building: profile.building,
    database: window.database,
    simulation: window.database === 'sri_sim',
    from: window.from,
    to: window.to,
    days: window.days,
  };
}

function unitResult(result: RuleResult): UnitResult {
  return {
    serviceId: result.serviceId,
    unit: { id: result.unit.id, zones: result.unit.zones, origin: result.unit.origin },
    level: result.level,
    confidence: result.confidence,
    agreement: result.agreement,
    usesSimulatedData: result.usesSimulatedData,
  };
}

function summaryView(summary: ComparisonSummary): ComparisonResponse['real'] {
  return {
    services: summary.services.map((service) => ({
      serviceId: service.serviceId,
      compared: service.compared,
      hits: service.hits,
      accuracy: service.accuracy,
      confusion: service.confusion,
    })),
    changes: summary.changes.map((change) => ({
      serviceId: change.serviceId,
      unitId: change.unitId,
      previous: change.previous,
      current: change.current,
      direction: change.direction,
      period: periodLabel(change.period),
      periodFrom: change.period.from,
      weeksCompared: change.weeksCompared,
      detectionWeek: change.detectionWeek,
      stabilizationWeek: change.stabilizationWeek,
    })),
  };
}
