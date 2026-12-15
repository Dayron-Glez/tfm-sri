import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CONFIG_DIR, ProfileSchema, loadProfile, type Reading } from '@sri/shared';
import { EstimateResponseSchema } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { loadExporterConfig, loadOwnContext } from './config.ts';
import { deviceId, deviceUpdates, estimateEntity, kpiId, staticEntities } from './entities.ts';

const profile = loadProfile('seville-house');
const context = loadOwnContext();

const reading = (overrides: Partial<Reading>): Reading => ({
  ts: '2026-12-05T10:00:00.000Z',
  building: 'seville-house',
  zone: '*',
  installation: 'inverter',
  installationType: 'pv_inverter',
  metric: 'pv_power',
  value: 1200,
  unit: 'W',
  origin: 'measured',
  quality: 'ok',
  ...overrides,
});

describe('configuración del exportador', () => {
  it('está desactivado por defecto y nunca exporta la ocupación (D-25, D-49)', () => {
    const config = loadExporterConfig();
    expect(config.enabled).toBe(false);
    expect(config.excludedMetrics).toContain('occupancy');
  });

  it('una copia sin excludedMetrics tampoco exporta la ocupación', () => {
    const directory = mkdtempSync(join(tmpdir(), 'ngsi-ld-'));
    const path = join(directory, 'exportador.yaml');
    const original = readFileSync(join(CONFIG_DIR, 'ngsi-ld', 'exportador.yaml'), 'utf8');
    writeFileSync(path, original.replace(/^excludedMetrics:.*$/m, ''));
    expect(loadExporterConfig(path).excludedMetrics).toEqual(['occupancy']);
  });
});

describe('configuración de la red de demo (#249)', () => {
  const configs = ['sim-building-2', 'sim-building-3'].map((building) => ({
    building,
    config: loadExporterConfig(join(CONFIG_DIR, 'ngsi-ld', 'red', `${building}.yaml`)),
  }));

  it('cada edificio tiene su exportador activado, de sri_sim y sin la ocupación', () => {
    for (const { building, config } of configs) {
      expect(config).toMatchObject({ enabled: true, building, database: 'sri_sim' });
      expect(config.excludedMetrics).toContain('occupancy');
      expect(() => loadProfile(config.building)).not.toThrow();
    }
  });

  it('todos publican en el mismo broker, cada uno desde su propio Mosquitto', () => {
    expect(new Set(configs.map(({ config }) => config.brokerUrl)).size).toBe(1);
    expect(new Set(configs.map(({ config }) => config.mqttUrl)).size).toBe(configs.length);
  });
});

describe('entidades NGSI-LD', () => {
  it('el edificio, sus zonas y sus instalaciones, con origin y la ubicación aproximada', () => {
    const entities = staticEntities(profile, new Map([['inverter', ['pv_power', 'grid_power']]]), context);
    const building = entities.find((entity) => entity.type === 'Building');
    expect(building).toMatchObject({
      id: 'urn:ngsi-ld:Building:seville-house',
      category: { value: ['residential'] },
      name: { value: 'Vivienda de Sevilla' },
    });
    expect(entities.filter((entity) => entity.type === 'Zone')).toHaveLength(profile.zones.length);
    const inverter = entities.find((entity) => entity.id === deviceId('seville-house', 'inverter'));
    expect(inverter).toMatchObject({
      controlledProperty: { value: ['pv_power', 'grid_power'] },
      origin: { value: 'measured' },
      controlledAsset: { type: 'Relationship', object: 'urn:ngsi-ld:Building:seville-house' },
    });
    expect(inverter).not.toHaveProperty('refZone');
    const virtualHeating = entities.find((entity) => entity.id === deviceId('seville-house', 'ducted_ac_f0'));
    expect(virtualHeating).toMatchObject({ origin: { value: 'simulated' }, servedZones: { type: 'Relationship' } });
  });

  it('en sri_sim todas las instalaciones salen simuladas, aunque el perfil diga measured (D-28)', () => {
    const entities = staticEntities(profile, new Map(), context, 'sri_sim');
    const devices = entities.filter((entity) => entity.type === 'Device');
    expect(devices).toHaveLength(profile.installations.length);
    for (const device of devices) expect(device).toMatchObject({ origin: { value: 'simulated' } });
  });

  it('la ubicación sale con dos decimales aunque el perfil sea más preciso', () => {
    const precise = ProfileSchema.parse({ ...profile, location: { lat: 37.391234, lon: -5.982117 } });
    const building = staticEntities(precise, new Map(), context).find((entity) => entity.type === 'Building');
    expect(building).toMatchObject({ location: { value: { coordinates: [-5.98, 37.39] } } });
  });

  it('el precio, sin código UN/CEFACT, lleva la unidad como texto', () => {
    const [update] = deviceUpdates(
      [
        reading({
          installation: 'tariff',
          installationType: 'grid_tariff',
          metric: 'price',
          unit: '€/kWh',
          value: 0.12,
        }),
      ],
      new Set(),
      context,
    );
    expect(update?.['price']).toMatchObject({ value: 0.12, unitText: { value: 'EUR/kWh' } });
  });

  it('el último valor de cada métrica, con su unidad UN/CEFACT, y sin la ocupación', () => {
    const updates = deviceUpdates(
      [
        reading({ value: 1000, ts: '2026-12-05T09:59:30.000Z' }),
        reading({ value: 1200 }),
        reading({ metric: 'energy', unit: 'kWh', value: 46000.5, quality: 'suspect' }),
        reading({
          installation: 'bedroom_f3_environment',
          zone: 'bedroom_f3',
          metric: 'occupancy',
          unit: '',
          value: 1,
        }),
      ],
      new Set(['occupancy']),
      context,
    );
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      pv_power: { type: 'Property', value: 1200, unitCode: 'WTT', observedAt: '2026-12-05T10:00:00.000Z' },
      energy: { value: 46000.5, unitCode: 'KWH', quality: { value: 'suspect' } },
    });
  });

  it('la estimación del SRI, sin kpiValue si nada puntúa (D-47)', () => {
    const estimate = EstimateResponseSchema.parse({
      building: 'seville-house',
      database: 'sri_real',
      simulation: false,
      from: '2026-11-28',
      to: '2026-12-05',
      days: 7,
      total: 7.1,
      sriClass: 'Lower than 20%',
      sriClasses: [{ class: 'Lower than 20%', min: 0, max: 20 }],
      keyFunctionalities: {},
      services: [
        {
          serviceId: 'MC-3',
          name: 'x',
          shortName: 'x',
          domain: 'heating',
          status: 'inferred',
          levels: [0],
          maxLevel: 3,
          usesSimulatedData: false,
        },
      ],
      coverage: {
        inferred: ['MC-3'],
        declared: [],
        absentScoredZero: [],
        notEvaluable: [],
        excluded: [],
        simulated: [],
      },
      results: [],
    });
    const entity = estimateEntity('seville-house', estimate, context);
    expect(entity).toMatchObject({
      id: kpiId('seville-house'),
      kpiValue: { value: 7.1 },
      estimateStatus: { value: 'estimate' },
      services: { value: [{ serviceId: 'MC-3', usesSimulatedData: false }] },
    });
    expect(estimateEntity('seville-house', { ...estimate, total: null }, context)).not.toHaveProperty('kpiValue');
    // La de sri_sim es otra entidad, marcada como simulación (D-28).
    const simulated = estimateEntity('seville-house', { ...estimate, database: 'sri_sim', simulation: true }, context);
    expect(simulated).toMatchObject({ id: `${kpiId('seville-house')}:sim`, simulation: { value: true } });
  });
});
