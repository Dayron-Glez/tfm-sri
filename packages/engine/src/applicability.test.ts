import { expectedSeries } from '@sri/collector';
import { ProfileSchema, loadCatalog, loadMaps, loadProfile, type Metric, type Profile } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { classifyServices, type ProducedSeries, type ServiceApplicability } from './applicability.ts';

const catalog = loadCatalog();
const maps = loadMaps();

const classifyBuilding = (building: string) => {
  const profile = loadProfile(building);
  return classifyServices(profile, catalog, expectedSeries(profile, maps));
};

const byId = (services: readonly ServiceApplicability[]) =>
  new Map(services.map((service) => [service.serviceId, service]));

describe('aplicabilidad de seville-house', () => {
  const result = classifyBuilding('seville-house');
  const service = (id: string) => byId(result.services).get(id);

  it('clasifica los 54 servicios sin avisos', () => {
    expect(result.services).toHaveLength(54);
    expect(result.warnings).toEqual([]);
  });

  it('E-3 no está presente: no hay batería y su triaje no la cuenta (D-46)', () => {
    expect(service('E-3')).toMatchObject({ state: 'not_present', presence: { source: 'no_installation' } });
  });

  it('los TABS no aplican (clase N)', () => {
    expect(service('H-1b')?.state).toBe('not_applicable');
    expect(service('C-1b')?.state).toBe('not_applicable');
  });

  it('H-1a solo se evalúa con datos simulados; en real faltan las temperaturas de las zonas de ducted_ac_f0', () => {
    expect(service('H-1a')).toMatchObject({
      state: 'rule',
      coverage: {
        units: [{ id: 'ducted_ac_f0', zones: ['living_room', 'kitchen'], origin: 'simulated' }],
        toInstall: [
          {
            unit: 'ducted_ac_f0',
            missing: [{ capability: { metric: 'temperature' }, zones: ['living_room', 'kitchen'], count: 2 }],
          },
        ],
      },
    });
  });

  it('V-1a solo se evalúa con datos simulados; en real falta el CO₂ donde ya se mide la presencia', () => {
    expect(service('V-1a')).toMatchObject({
      state: 'rule',
      coverage: {
        units: [{ id: 'living_room', origin: 'simulated' }],
        toInstall: [{ unit: 'bedroom_f3', missing: [{ capability: { metric: 'co2' }, count: 1 }] }],
      },
    });
  });

  it('L-2 necesita la iluminancia simulada; en real falta, mejor donde ya se mide la presencia', () => {
    expect(service('L-2')).toMatchObject({
      state: 'rule',
      coverage: {
        units: [{ id: 'living_room', origin: 'mixed' }],
        toInstall: [{ unit: 'bedroom_f3', missing: [{ capability: { metric: 'illuminance' }, count: 1 }] }],
      },
    });
  });

  it('L-1a, DE-2, MC-3 y E-4 ya se evalúan con datos medidos', () => {
    expect(service('L-1a')?.coverage?.units).toContainEqual({
      id: 'bedroom_f3',
      zones: ['bedroom_f3'],
      origin: 'measured',
    });
    expect(service('DE-2')?.coverage?.units).toEqual([
      { id: 'bathroom_f2_heater', zones: ['bathroom_f2'], equipment: 'bathroom_f2_heater', origin: 'measured' },
    ]);
    expect(service('MC-3')?.coverage?.units.map((unit) => [unit.id, unit.origin])).toEqual([
      ['ducted_ac_f0', 'simulated'],
      ['bathroom_f2_heater', 'measured'],
    ]);
    expect(service('E-4')?.coverage).toEqual({ units: [{ id: '*', zones: [], origin: 'measured' }], toInstall: [] });
  });

  it('lo que solo se puede declarar lleva la respuesta del perfil o null', () => {
    expect(service('DHW-1a')).toMatchObject({ state: 'declarative', declaredLevel: 1 });
    expect(service('DHW-1d')).toMatchObject({
      state: 'declarative',
      declaredLevel: 0,
      presence: { source: 'profile' },
    });
    const profile = loadProfile('seville-house');
    const unanswered = classifyServices({ ...profile, declarative: {} }, catalog, expectedSeries(profile, maps));
    expect(byId(unanswered.services).get('DHW-1d')).toMatchObject({ state: 'declarative', declaredLevel: null });
    expect(service('DE-1')).toMatchObject({ state: 'declarative', presence: { source: 'profile' } });
    expect(service('V-6')).toMatchObject({ state: 'declarative', declaredLevel: 0 });
  });

  it('sin regla: inferible o parcial según su clase', () => {
    expect(service('H-2b')?.state).toBe('inferable_no_rule');
    expect(service('H-1c')?.state).toBe('partial');
    expect(service('DHW-1b')?.state).toBe('not_present');
  });
});

describe('aplicabilidad de sim-building-2', () => {
  const services = byId(classifyBuilding('sim-building-2').services);

  it('E-3 tiene batería y se evalúa con datos simulados (D-46)', () => {
    expect(services.get('E-3')).toMatchObject({
      state: 'rule',
      coverage: { units: [{ id: '*', origin: 'simulated' }] },
    });
  });

  it('la bomba de calor por HTTP, sin nombres fijos: H-1a y MC-3 con regla sobre ella (fase 4b)', () => {
    expect(services.get('H-1a')).toMatchObject({ state: 'rule', coverage: { units: [{ equipment: 'heat_pump' }] } });
    expect(services.get('MC-3')?.state).toBe('rule');
  });
});

// Perfiles mínimos: lo general no depende de la vivienda.
describe('reglas de la clasificación', () => {
  const zones = [
    { id: 'a', kind: 'interior' },
    { id: 'b', kind: 'interior' },
  ];
  const parse = (installations: unknown[], extra: Record<string, unknown> = {}): Profile =>
    ProfileSchema.parse({
      building: 'x',
      timezone: 'Europe/Madrid',
      location: { lat: 0, lon: 0 },
      zones,
      installations,
      ...extra,
    });
  const sensor = (id: string, zone: string, origin = 'measured') => ({
    id,
    type: 'environment_sensor',
    zone,
    origin,
    connector: 'mqtt-z2m',
    source: { devices: [{ id, model: 'SNZB-02D' }] },
  });
  const seriesOf = (profile: Profile, metricsById: Record<string, Metric[]>): ProducedSeries[] =>
    profile.installations.flatMap((installation) =>
      (metricsById[installation.id] ?? []).map((metric) => ({ installation, metric })),
    );
  const classify = (profile: Profile, metricsById: Record<string, Metric[]>) =>
    byId(classifyServices(profile, catalog, seriesOf(profile, metricsById)).services);

  it('H-1a no compara zonas servidas por equipos distintos (D-02)', () => {
    const profile = parse([
      { id: 'split_a', type: 'split_ac', zone: 'a', serves: ['a'], declarative: true },
      { id: 'split_b', type: 'split_ac', zone: 'b', serves: ['b'], declarative: true },
      sensor('t_a', 'a'),
      sensor('t_b', 'b'),
    ]);
    const h1a = classify(profile, { t_a: ['temperature'], t_b: ['temperature'] }).get('H-1a');
    expect(h1a).toMatchObject({ state: 'missing_data', coverage: { units: [], toInstall: [] } });
  });

  it('H-1a con un equipo que sirve a las dos zonas y temperatura medida en ambas', () => {
    const profile = parse([
      { id: 'ducted', type: 'ducted_ac', zone: 'a', serves: ['a', 'b'], declarative: true },
      sensor('t_a', 'a'),
      sensor('t_b', 'b'),
    ]);
    expect(classify(profile, { t_a: ['temperature'], t_b: ['temperature'] }).get('H-1a')?.coverage).toEqual({
      units: [{ id: 'ducted', zones: ['a', 'b'], equipment: 'ducted', origin: 'measured' }],
      toInstall: [],
    });
  });

  it('las series de un equipo de climatización solo cuentan para él (DE-2)', () => {
    const profile = parse([
      { id: 'heater_a', type: 'heating_emitter', zone: 'a', serves: ['a'], declarative: true },
      {
        id: 'heater_b',
        type: 'heating_emitter',
        zone: 'a',
        serves: ['a'],
        connector: 'mqtt-z2m',
        source: { devices: [{ id: 'plug', model: 'S60ZBTPF' }] },
      },
      sensor('window_a', 'a'),
    ]);
    const units = classify(profile, { heater_b: ['power'], window_a: ['contact'] }).get('DE-2')?.coverage?.units;
    expect(units?.map((unit) => unit.id)).toEqual(['heater_b']);
  });

  it('presence del perfil manda sobre los tipos, salvo en los que se evalúan siempre', () => {
    const profile = parse([sensor('t_a', 'a')], { presence: { 'DE-1': true, 'V-1a': false, 'H-9': true } });
    const result = classifyServices(profile, catalog, seriesOf(profile, {}));
    const services = byId(result.services);
    expect(services.get('DE-1')).toMatchObject({
      state: 'declarative',
      presence: { present: true, source: 'profile' },
    });
    expect(services.get('V-1a')?.presence).toEqual({ present: true, source: 'always', installations: [] });
    expect(result.warnings).toEqual([expect.stringContaining('V-1a'), expect.stringContaining('H-9')]);
  });

  it('avisa de respuestas declarativas de servicios que no existen o por encima del nivel máximo', () => {
    const profile = parse([sensor('t_a', 'a')], { declarative: { 'V-6': 9, 'Z-9': 0 } });
    expect(classifyServices(profile, catalog, []).warnings).toEqual([
      expect.stringContaining('V-6'),
      expect.stringContaining('Z-9'),
    ]);
  });

  it('con datos simulados y medidos a la vez, el origen es mixto, y en real falta lo simulado', () => {
    const profile = parse([sensor('co2_a', 'a', 'simulated'), sensor('presence_a', 'a')]);
    const v1a = classify(profile, { co2_a: ['co2'], presence_a: ['occupancy'] }).get('V-1a');
    expect(v1a).toMatchObject({
      state: 'rule',
      coverage: {
        units: [{ id: 'a', origin: 'mixed' }],
        toInstall: [{ unit: 'a', missing: [{ capability: { metric: 'co2' }, zones: ['a'], count: 1 }] }],
      },
    });
  });
});
