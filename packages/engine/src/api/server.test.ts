import { expectedSeries, runBackfill, type SeriesStatus } from '@sri/collector';
import { SOURCE_STATES as CONNECTOR_SOURCE_STATES } from '@sri/connectors';
import { loadIngestSettings, loadMaps, loadProfile, loadScenario, parseScenarioDiary, type Reading } from '@sri/shared';
import {
  API_APPLICABILITY_STATES,
  ApiErrorSchema,
  BuildingDetailSchema,
  BuildingListSchema,
  ComparisonResponseSchema,
  ConfidenceSchema,
  DataStatusResponseSchema,
  EstimateResponseSchema,
  SERVICE_STATUSES as API_SERVICE_STATUSES,
  SOURCE_STATES,
  ServiceEvidenceSchema,
} from '@sri/shared/api';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { APPLICABILITY_STATES } from '../applicability.ts';
import { CONFIDENCE_LEVELS } from '../confidence/confidence.ts';
import { ReadingsSource } from '../datasource/readings-source.ts';
import { SERVICE_STATUSES } from '../scoring/estimate.ts';
import { loadSetupConfig, type SetupConfig } from '../window.ts';
import { createApiServer, type ApiContext } from './server.ts';

// Una semana de seville-house con basic_house, simulada en memoria con el
// backfill: la API se prueba con datos de verdad del simulador, sin base de datos.
// Cada inferencia con confianza tarda unos segundos, y en la CI más: de ahí el margen.
vi.setConfig({ testTimeout: 60_000 });

const BUILDING = 'seville-house';
const profile = loadProfile(BUILDING);
const maps = loadMaps();
const FROM = '2026-12-07';
const TO = '2026-12-14';
const NOW = Date.parse('2026-12-15T12:00:00Z');
// Un diario de juguete: esa semana es la referencia, con MC-3 en 0 en el calefactor del baño.
const DIARY = parseScenarioDiary(
  [
    'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion',
    `${FROM};2026-12-13;${BUILDING};*;*;base;Referencia: la semana simulada`,
    `${FROM};2026-12-13;${BUILDING};bathroom_f2;MC-3;0;Referencia: el calefactor a mano`,
  ].join('\n'),
  'diario de prueba',
);
// El de la vivienda dice otro nivel y sigue con un escenario que aún no ha acabado: cada base, con el suyo (D-109).
const REAL_DIARY = parseScenarioDiary(
  [
    'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion',
    `${FROM};2026-12-13;${BUILDING};*;*;base;Referencia: la semana simulada`,
    `${FROM};2026-12-13;${BUILDING};bathroom_f2;MC-3;1;Referencia: el calefactor con programador`,
    `2026-12-14;2026-12-27;${BUILDING};*;*;base;Escenario 1: aún sin acabar`,
    `2026-12-14;2026-12-27;${BUILDING};bathroom_f2;MC-3;0;Escenario 1: el calefactor a mano`,
  ].join('\n'),
  'diario de prueba de la vivienda',
);
const config: SetupConfig = { ...loadSetupConfig(), diary: DIARY };

const STATUS: SeriesStatus = {
  installation: 'inverter',
  metric: 'pv_power',
  origin: 'measured',
  connector: 'modbus-tcp',
  maxIntervalSeconds: 30,
  limitSeconds: 60,
  samples: 0,
  suspectSamples: 0,
  lastAt: Date.parse('2026-12-02T01:44:00Z'),
  gaps: [{ from: NOW - 86_400_000, to: NOW, seconds: 86_400 }],
  externalGaps: [],
  sourceState: 'unknown-down',
};

let source: ReadingsSource;
const context = (): ApiContext => ({
  buildingIds: () => [BUILDING],
  loadProfile,
  config,
  sources: {
    dataSource: () => source,
    seriesStatus: async () => ({ series: [STATUS], sourceStates: true }),
    diary: (database) => (database === 'sri_sim' ? DIARY : REAL_DIARY),
  },
  now: () => NOW,
});
let server: ReturnType<typeof createApiServer>;

beforeAll(async () => {
  const readings: Reading[] = [];
  await runBackfill(
    {
      profile,
      scenario: loadScenario('basic_house'),
      maps,
      settings: loadIngestSettings(),
      from: new Date('2026-12-06T23:00:00Z'),
      to: new Date('2026-12-13T23:00:00Z'),
      stepSeconds: Math.min(...expectedSeries(profile, maps).map((item) => item.maxIntervalSeconds)),
      seed: 42,
    },
    { reading: (reading) => readings.push(reading), raw: () => {}, sourceState: () => {}, flush: async () => {} },
  );
  source = new ReadingsSource(BUILDING, readings);
  server = createApiServer(context());
}, 120_000);
afterAll(() => server.close());

const get = (url: string) => server.inject({ method: 'GET', url });
const windowQuery = `database=sri_sim&from=${FROM}&to=${TO}`;

describe('el contrato repite los enumerados del motor', () => {
  it('estados de aplicabilidad, de puntuación, confianza y estado de las fuentes', () => {
    expect([...API_APPLICABILITY_STATES]).toEqual([...APPLICABILITY_STATES]);
    expect([...API_SERVICE_STATUSES]).toEqual([...SERVICE_STATUSES]);
    expect([...ConfidenceSchema.options]).toEqual([...CONFIDENCE_LEVELS]);
    expect([...SOURCE_STATES]).toEqual([...CONNECTOR_SOURCE_STATES]);
  });
});

describe('API: edificios', () => {
  it('GET /api/buildings da los edificios con su tamaño', async () => {
    const response = await get('/api/buildings');
    expect(response.statusCode).toBe(200);
    const { buildings } = BuildingListSchema.parse(response.json());
    expect(buildings).toEqual([
      expect.objectContaining({ id: BUILDING, name: 'Vivienda de Sevilla', timezone: 'Europe/Madrid' }),
    ]);
  });

  it('GET /api/buildings/:id da zonas, instalaciones con su origen y los 54 servicios', async () => {
    const detail = BuildingDetailSchema.parse((await get(`/api/buildings/${BUILDING}`)).json());
    expect(detail.services).toHaveLength(54);
    expect(detail.domains).toHaveLength(9);
    // Las reglas del motor, también las que no se aplican aquí (E-3 sin batería).
    expect(detail.ruleServices).toHaveLength(8);
    expect(detail.ruleServices).toContain('E-3');
    expect(detail.installations.find((item) => item.id === 'living_room_light')).toMatchObject({
      name: null,
      origin: 'simulated',
      connected: true,
    });
    // El nombre legible, del perfil (D-108).
    expect(detail.installations.find((item) => item.id === 'bathroom_f2_heater')?.name).toBe('Calefactor del baño');
    // Solo el inversor tiene respaldo por fichero (D-97).
    expect(detail.installations.filter((item) => item.fileBackup).map((item) => item.id)).toEqual(['inverter']);
    // Lo que mide cada instalación sale de sus mapas; un equipo virtual sin adaptador no mide nada.
    expect(detail.installations.find((item) => item.id === 'office_environment')?.metrics).toEqual([
      'temperature',
      'humidity',
    ]);
    expect(detail.installations.find((item) => item.id === 'ducted_ac_f0')?.metrics).toEqual([]);
    const heating = detail.services.find((item) => item.serviceId === 'MC-3');
    expect(heating?.state).toBe('rule');
    // El nombre corto viene del catálogo, no de la web (D-108).
    expect(heating?.shortName).toBe('Horario de la climatización');
    // El eje de las gráficas de nivel: max_level del catálogo, sin calcular ninguna ventana (D-110).
    expect(heating?.maxLevel).toBe(3);
    expect(heating?.units).toContainEqual(expect.objectContaining({ id: 'bathroom_f2_heater', origin: 'measured' }));
    const ventilation = detail.services.find((item) => item.serviceId === 'V-1a');
    expect(ventilation?.toInstall.length).toBeGreaterThan(0);
  });
});

describe('API: estimación', () => {
  it('da la estimación del SRI, su cobertura y los niveles con su confianza', async () => {
    const response = await get(`/api/buildings/${BUILDING}/estimate?${windowQuery}`);
    expect(response.statusCode).toBe(200);
    const estimate = EstimateResponseSchema.parse(response.json());
    expect(estimate).toMatchObject({ database: 'sri_sim', simulation: true, from: FROM, to: TO, days: 7 });
    expect(estimate.services).toHaveLength(54);
    // El nivel máximo del catálogo, para «3 de 4».
    expect(estimate.services.find((service) => service.serviceId === 'L-2')).toMatchObject({
      maxLevel: 4,
      shortName: 'Luz según la luz natural',
    });
    // Las clases del catálogo, de menor a mayor, para la escala de la web.
    expect(estimate.sriClasses.map((sriClass) => [sriClass.min, sriClass.max])).toEqual([
      [0, 20],
      [20, 35],
      [35, 50],
      [50, 65],
      [65, 80],
      [80, 90],
      [90, 100],
    ]);
    expect(
      estimate.results.find((item) => item.serviceId === 'MC-3' && item.unit.id === 'bathroom_f2_heater'),
    ).toMatchObject({ level: 0 });
    // Las unidades virtuales de la planta baja usan datos simulados (D-28).
    expect(estimate.results.find((item) => item.serviceId === 'V-1a')?.usesSimulatedData).toBe(true);
  });

  it('por defecto, los últimos 7 días completos', async () => {
    const estimate = EstimateResponseSchema.parse(
      (await get(`/api/buildings/${BUILDING}/estimate?database=sri_sim`)).json(),
    );
    expect(estimate).toMatchObject({ from: '2026-12-08', to: '2026-12-15', days: 7 });
  });

  it('guarda el resultado: la misma ventana no vuelve a leer las series, y «refresh» la vacía', async () => {
    const url = `/api/buildings/${BUILDING}/estimate?${windowQuery}`;
    await get(url);
    const before = source.seriesRequests;
    await get(url);
    await get(`/api/buildings/${BUILDING}/services/MC-3?${windowQuery}`);
    expect(source.seriesRequests).toBe(before);
    expect((await server.inject({ method: 'POST', url: `/api/buildings/${BUILDING}/refresh` })).statusCode).toBe(204);
    await get(url);
    expect(source.seriesRequests).toBeGreaterThan(before);
  });

  it.each([
    ['una ventana al revés', `database=sri_sim&from=${TO}&to=${FROM}`],
    ['una ventana de más de 62 días', 'database=sri_sim&from=2026-09-01&to=2026-12-01'],
    ['días que aún no han acabado en sri_real', 'database=sri_real&from=2026-12-10&to=2026-12-16'],
    ['una base que no existe', 'database=otra'],
    ['un parámetro de más', `${windowQuery}&extra=1`],
  ])('rechaza %s con un 400', async (_case, query) => {
    const response = await get(`/api/buildings/${BUILDING}/estimate?${query}`);
    expect(response.statusCode).toBe(400);
    expect(() => ApiErrorSchema.parse(response.json())).not.toThrow();
  });
});

describe('API: evidencia de un servicio', () => {
  it('da por unidad el nivel, las evidencias y las series por días', async () => {
    const response = await get(`/api/buildings/${BUILDING}/services/MC-3?${windowQuery}`);
    expect(response.statusCode).toBe(200);
    const evidence = ServiceEvidenceSchema.parse(response.json());
    expect(evidence.levels.map((level) => level.level)).toContain(1);
    expect(evidence.shortName).toBe('Horario de la climatización');
    // El corte de la confianza alta, de config/umbrales.yaml: la web lo marca en el acuerdo.
    expect(evidence.confidenceThresholds).toEqual({ high: 0.9 });
    const heater = evidence.units.find((unit) => unit.unit.id === 'bathroom_f2_heater');
    expect(heater?.evidence.length).toBeGreaterThan(0);
    // El enchufe da potencia y relé: solo se dibuja la potencia, que es la que decide (#118).
    expect(heater?.daily.map((series) => series.metric)).toEqual(['power']);
    for (const series of heater!.daily) {
      expect(series.points.map((point) => point.date)).toEqual([
        '2026-12-07',
        '2026-12-08',
        '2026-12-09',
        '2026-12-10',
        '2026-12-11',
        '2026-12-12',
        '2026-12-13',
      ]);
    }
  });

  it.each([
    ['sin regla', 'DHW-1a'],
    ['con regla pero que no está en el edificio (sin batería)', 'E-3'],
  ])('un servicio %s da 404', async (_case, serviceId) => {
    const response = await get(`/api/buildings/${BUILDING}/services/${serviceId}?${windowQuery}`);
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).error).toMatch(/regla/);
  });
});

describe('API: comparación con el diario', () => {
  it('compara cada semana del diario; en sri_sim todo es simulación', async () => {
    const response = await get(`/api/buildings/${BUILDING}/comparison?database=sri_sim`);
    expect(response.statusCode).toBe(200);
    const comparison = ComparisonResponseSchema.parse(response.json());
    expect(comparison).toMatchObject({ simulation: true, pending: [] });
    expect(comparison.rows).toEqual([
      expect.objectContaining({
        period: 'Referencia',
        week: 1,
        first: FROM,
        last: '2026-12-13',
        serviceId: 'MC-3',
        unitId: 'bathroom_f2_heater',
        expected: 0,
      }),
    ]);
    // El backfill no deja huecos (D-98).
    expect(comparison.rows[0]!.dataCoverage).toBeGreaterThan(0.9);
    expect(comparison.real.services).toEqual([]);
  });

  it('cada base se compara con su diario (D-109)', async () => {
    const comparison = ComparisonResponseSchema.parse(
      (await get(`/api/buildings/${BUILDING}/comparison?database=sri_real`)).json(),
    );
    expect(comparison.simulation).toBe(false);
    expect(comparison.rows).toEqual([
      expect.objectContaining({ period: 'Referencia', serviceId: 'MC-3', expected: 1 }),
    ]);
  });

  it('en la base real, las semanas sin acabar van en pending con el día en que se comparan (D-110)', async () => {
    const comparison = ComparisonResponseSchema.parse(
      (await get(`/api/buildings/${BUILDING}/comparison?database=sri_real`)).json(),
    );
    expect(comparison.pending).toEqual([
      {
        period: 'Escenario 1',
        periodFrom: '2026-12-14',
        week: 1,
        first: '2026-12-14',
        last: '2026-12-20',
        comparedOn: '2026-12-21',
      },
      {
        period: 'Escenario 1',
        periodFrom: '2026-12-14',
        week: 2,
        first: '2026-12-21',
        last: '2026-12-27',
        comparedOn: '2026-12-28',
      },
    ]);
  });
});

describe('API: estado de los datos', () => {
  it('da por serie el último dato, los huecos y el estado de la fuente', async () => {
    const response = await get(`/api/buildings/${BUILDING}/data-status`);
    expect(response.statusCode).toBe(200);
    const status = DataStatusResponseSchema.parse(response.json());
    expect(status.sourceStates).toBe(true);
    expect(status.series).toEqual([
      expect.objectContaining({
        installation: 'inverter',
        // A la hora: al minuto delataría cuándo hay alguien en una zona (D-96).
        lastAt: '2026-12-02T01:00:00.000Z',
        gaps: 1,
        largestGapSeconds: 86_400,
        sourceState: 'unknown-down',
      }),
    ]);
  });
});

describe('API: errores con la forma del contrato', () => {
  it('un edificio desconocido o vacío da 404', async () => {
    for (const url of ['/api/buildings/no-existe', '/api/buildings/', '/api/buildings/no-existe/estimate']) {
      const response = await get(url);
      expect(response.statusCode, url).toBe(404);
      expect(ApiErrorSchema.parse(response.json()).error, url).toMatch(/edificio/);
    }
  });

  it('una ruta que no existe da 404', async () => {
    const response = await get('/api/nada');
    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'No existe esa ruta' });
  });

  it('una URL mal formada da 400 con su error', async () => {
    const response = await get('/api/buildings/%E0%A4%A');
    expect(response.statusCode).toBe(400);
    expect(() => ApiErrorSchema.parse(response.json())).not.toThrow();
  });

  it('un cálculo que falla no se guarda: la petición siguiente lo vuelve a intentar', async () => {
    let failures = 1;
    const flaky = createApiServer({
      ...context(),
      sources: {
        ...context().sources,
        dataSource: () => {
          if (failures-- > 0) throw new Error('la base no responde');
          return source;
        },
      },
    });
    const url = `/api/buildings/${BUILDING}/estimate?${windowQuery}`;
    expect((await flaky.inject({ method: 'GET', url })).statusCode).toBe(500);
    expect((await flaky.inject({ method: 'GET', url })).statusCode).toBe(200);
    await flaky.close();
  });

  it('un fallo interno da 500 sin enseñar sus detalles', async () => {
    const broken = createApiServer({
      ...context(),
      buildingIds: () => ['roto'],
      loadProfile: () => {
        throw new Error('No se puede leer D:\\ruta\\secreta.yaml');
      },
    });
    const response = await broken.inject({ method: 'GET', url: '/api/buildings/roto' });
    await broken.close();
    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json())).toEqual({ error: 'Error interno de la API' });
  });
});
