import type { BuildingDetail, DataStatusResponse, InstallationView, ServiceApplicabilityView } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  buildingKpis,
  classificationList,
  classificationRows,
  domainCount,
  domainDescription,
  installationMeasures,
  installationOrigin,
  installationOrigins,
  isAllSimulated,
  listPhrase,
  measureMore,
  metricsPhrase,
  originCounts,
  rulesApplying,
  shortZoneNames,
  simulatedBuildingNotice,
  staleInstallations,
  stateCounts,
  declaredLevelNote,
  tileDescription,
  tileMarks,
  zoneCards,
  zoneContents,
  zoneNames,
} from './building-view.ts';

const device = (id: string, zone: string, overrides: Partial<InstallationView> = {}): InstallationView => ({
  id,
  name: null,
  type: 'environment_sensor',
  zone,
  serves: [],
  origin: 'measured',
  connected: true,
  declarative: false,
  metrics: ['temperature', 'humidity'],
  ...overrides,
});

const service = (
  serviceId: string,
  domain: string,
  state: ServiceApplicabilityView['state'],
  overrides: Partial<ServiceApplicabilityView> = {},
): ServiceApplicabilityView => ({
  serviceId,
  name: `Servicio ${serviceId}`,
  shortName: `Corto ${serviceId}`,
  domain,
  maxLevel: 3,
  state,
  presenceSource: 'installations',
  declaredLevel: null,
  units: [],
  toInstall: [],
  ...overrides,
});

/** Una casa como la del caso de uso, con otros ids: el código no conoce ninguno. */
const house: BuildingDetail = {
  id: 'casa',
  timezone: 'Europe/Madrid',
  zones: [
    { id: 'sala', kind: 'interior', floor: 0, use: 'living' },
    { id: 'cocina', kind: 'interior', floor: 0, use: 'kitchen' },
    { id: 'dorm_a', kind: 'interior', floor: 2, use: 'bedroom' },
    { id: 'dorm_b', kind: 'interior', floor: 3, use: 'bedroom' },
    { id: 'jardin', kind: 'exterior', floor: null, use: null },
  ],
  installations: [
    device('aire', 'sala', {
      type: 'ducted_ac',
      serves: ['sala', 'cocina'],
      origin: 'simulated',
      connected: false,
      metrics: [],
    }),
    device('sala_amb', 'sala', { origin: 'simulated', metrics: ['co2', 'occupancy'] }),
    device('cocina_amb', 'cocina', { origin: 'simulated' }),
    device('aire_2', 'dorm_a', {
      type: 'ducted_ac',
      serves: ['dorm_a'],
      connected: false,
      declarative: true,
      metrics: [],
    }),
    device('dorm_b_amb', 'dorm_b'),
    device('dorm_b_luz', 'dorm_b', { type: 'lighting_circuit', metrics: ['state', 'power'] }),
    device('inversor', '*', { type: 'pv_inverter', metrics: ['pv_power', 'grid_power'] }),
    device('tiempo', 'jardin', { type: 'weather_service', metrics: ['temperature', 'solar_radiation'] }),
  ],
  domains: [
    { id: 'heating', name: 'Calefacción' },
    { id: 'lighting', name: 'Iluminación' },
    { id: 'electricity', name: 'Electricidad' },
  ],
  services: [
    service('H-2', 'heating', 'not_present'),
    service('H-1', 'heating', 'rule', {
      units: [{ id: 'aire', zones: ['sala', 'cocina'], origin: 'simulated' }],
      toInstall: [
        {
          unit: 'aire',
          missing: [
            {
              metrics: ['temperature'],
              installationTypes: ['environment_sensor'],
              zones: ['sala', 'cocina'],
              count: 2,
            },
          ],
        },
      ],
    }),
    service('H-3', 'heating', 'declarative', { declaredLevel: 0 }),
    service('L-1', 'lighting', 'rule', { units: [{ id: 'dorm_b', zones: ['dorm_b'], origin: 'measured' }] }),
    service('L-2', 'lighting', 'missing_data', {
      toInstall: [
        {
          unit: 'dorm_b',
          missing: [
            { metrics: ['illuminance'], installationTypes: ['environment_sensor'], zones: ['dorm_b'], count: 1 },
            { metrics: ['co2', 'occupancy'], installationTypes: ['environment_sensor'], zones: ['dorm_b'], count: 1 },
          ],
        },
      ],
    }),
    service('E-4', 'electricity', 'rule', { units: [{ id: '*', zones: [], origin: 'measured' }] }),
    service('E-3', 'electricity', 'not_present'),
    service('E-9', 'electricity', 'not_applicable'),
  ],
  ruleServices: ['H-1', 'L-1', 'L-2', 'E-3', 'E-4'],
  warnings: [],
};

const realOrigins = (stale: Iterable<string> = []) =>
  installationOrigins(house, { simulation: false, stale: new Set(stale) });

describe('textos', () => {
  it('une listas con comas y la última con «y» u «o»', () => {
    expect(listPhrase([])).toBe('');
    expect(listPhrase(['a'])).toBe('a');
    expect(listPhrase(['a', 'b', 'c'])).toBe('a, b y c');
    expect(listPhrase(['a', 'b'], 'o')).toBe('a o b');
    expect(listPhrase(['humedad', 'iluminancia'])).toBe('humedad e iluminancia');
    expect(listPhrase(['agua', 'hielo'])).toBe('agua y hielo');
    expect(listPhrase(['CO₂', 'ocupación'], 'o')).toBe('CO₂ u ocupación');
  });

  it('las métricas en minúscula, salvo las siglas', () => {
    expect(metricsPhrase(['co2', 'temperature', 'humidity'])).toBe('CO₂, temperatura y humedad');
    expect(metricsPhrase(['state', 'power'], 'o')).toBe('encendido o potencia');
  });

  it('qué mide una instalación, o por qué no tiene series', () => {
    expect(installationMeasures(device('x', 'sala'))).toBe('temperatura y humedad');
    expect(installationMeasures(house.installations[0]!)).toBe('sin series propias');
    expect(installationMeasures(house.installations[3]!)).toBe('sin comunicaciones');
  });
});

describe('origen de cada instalación', () => {
  it('declarativa, simulada, medida o sin datos', () => {
    const origins = realOrigins(['inversor']);
    expect(Object.fromEntries(origins)).toMatchObject({
      aire: 'simulated',
      aire_2: 'declarative',
      dorm_b_amb: 'measured',
      inversor: 'no_data',
    });
    expect(originCounts(origins)).toEqual({ measured: 3, simulated: 3, declarative: 1, no_data: 1 });
  });

  it('en la base de simulación, todo lo que da datos es simulado; lo declarativo sigue siéndolo', () => {
    const context = { simulation: true, stale: new Set(['inversor']) };
    expect(installationOrigin(house.installations[6]!, context)).toBe('simulated');
    expect(installationOrigin(house.installations[3]!, context)).toBe('declarative');
  });

  it('sin datos recientes: las medidas con todas sus series vacías en las últimas 24 h', () => {
    const series = (id: string, origin: 'measured' | 'simulated', samples: number) =>
      ({ installation: id, origin, samples }) as DataStatusResponse['series'][number];
    expect(
      staleInstallations([
        series('inversor', 'measured', 0),
        series('inversor', 'measured', 0),
        series('luz', 'measured', 0),
        series('luz', 'measured', 12),
        series('sala_amb', 'simulated', 0),
      ]),
    ).toEqual(new Set(['inversor']));
  });
});

describe('zonas', () => {
  it('por su uso y su planta; el exterior, sin planta', () => {
    const names = zoneNames(house.zones);
    expect(names.get('sala')).toEqual({ name: 'Salón', floor: 'planta baja' });
    expect(names.get('jardin')).toEqual({ name: 'Exterior', floor: undefined });
  });

  it('dos zonas iguales también en la planta llevan su id', () => {
    const names = zoneNames([
      { id: 'a', kind: 'interior', floor: 1, use: 'other' },
      { id: 'b', kind: 'interior', floor: 1, use: 'other' },
    ]);
    expect([...names.values()].map((name) => name.name)).toEqual(['Estancia (a)', 'Estancia (b)']);
  });

  it('el nombre corto lleva la planta solo si otra zona se llama igual', () => {
    const short = shortZoneNames(house.zones);
    expect(short.get('sala')).toBe('Salón');
    expect(short.get('dorm_a')).toBe('Dormitorio (planta 2)');
    expect(short.get('*')).toBe('todo el edificio');
  });

  it('una tarjeta por zona en el orden del perfil y, al final, todo el edificio a dos columnas', () => {
    const cards = zoneCards(house, realOrigins());
    expect(cards.map((card) => [card.id, card.icon, card.wide])).toEqual([
      ['sala', 'living', false],
      ['cocina', 'kitchen', false],
      ['dorm_a', 'bedroom', false],
      ['dorm_b', 'bedroom', false],
      ['jardin', 'exterior', false],
      ['*', 'building', true],
    ]);
  });

  it('quien sirve desde otra zona sale en ella con «desde»; en la suya, a quién más sirve', () => {
    const [sala, cocina] = zoneCards(house, realOrigins());
    expect(sala!.rows[0]).toMatchObject({
      label: 'Aire por conductos',
      detail: 'sin series propias · sirve también a Cocina',
      servedFrom: undefined,
    });
    expect(cocina!.rows.map((row) => [row.installation.id, row.detail, row.servedFrom])).toEqual([
      ['cocina_amb', 'temperatura y humedad', undefined],
      ['aire', 'desde Salón · sin series propias', 'Salón'],
    ]);
    expect(zoneContents(cocina!)).toBe('1 instalación y 1 que la sirve desde otra zona');
  });

  it('las reglas de cada zona salen de las unidades; sin zonas, van a todo el edificio', () => {
    const cards = zoneCards(house, realOrigins());
    expect(Object.fromEntries(cards.map((card) => [card.id, card.rules]))).toEqual({
      sala: ['H-1'],
      cocina: ['H-1'],
      dorm_a: [],
      dorm_b: ['L-1'],
      jardin: [],
      '*': ['E-4'],
    });
  });

  it('dos instalaciones del mismo tipo en una tarjeta se distinguen por su id', () => {
    const twins = { ...house, installations: [device('uno', 'sala'), device('dos', 'sala')] };
    expect(zoneCards(twins, new Map())[0]!.rows.map((row) => row.label)).toEqual([
      'Sensor ambiental (uno)',
      'Sensor ambiental (dos)',
    ]);
  });

  it('sin nada de todo el edificio, no hay tarjeta para él', () => {
    const small = { ...house, installations: [device('uno', 'sala')], services: [] };
    expect(zoneCards(small, new Map()).map((card) => card.id)).not.toContain('*');
  });
});

describe('indicadores', () => {
  it('cifras sobre el total de instalaciones y el pie de cada una', () => {
    const kpis = buildingKpis(house, realOrigins(['inversor']), { simulation: false, recentKnown: true });
    expect(kpis.map(({ key, value, of }) => [key, value, of])).toEqual([
      ['zones', 5, undefined],
      ['measured', 4, 8],
      ['simulated', 3, 8],
      ['declarative', 1, 8],
    ]);
    expect(kpis[0]!.foot).toBe('4 interiores y el exterior');
    expect(kpis[1]).toMatchObject({ foot: '1 sin datos recientes: inversor fotovoltaico', alert: true });
  });

  it('las medidas sin datos, sin repetir tipos y separando las que no tienen adaptador', () => {
    const twins: BuildingDetail = {
      ...house,
      installations: [
        device('uno', 'sala'),
        device('dos', 'cocina'),
        device('luz', 'sala', { type: 'lighting_circuit', connected: false }),
        device('tres', 'sala'),
      ],
    };
    const origins = installationOrigins(twins, { simulation: false, stale: new Set(['uno', 'dos']) });
    const [, measured] = buildingKpis(twins, origins, { simulation: false, recentKnown: true });
    expect(measured).toMatchObject({
      value: 4,
      foot: '2 sin datos recientes: sensor ambiental · 1 sin adaptador: iluminación',
      alert: true,
    });
  });

  it('mientras no se sabe qué tiene datos recientes, no lo afirma', () => {
    const [, measured] = buildingKpis(house, realOrigins(), { simulation: false, recentKnown: false });
    expect(measured).toMatchObject({ foot: 'con adaptador real', alert: false });
  });

  it('sin declarativas, el cuarto son los servicios con regla', () => {
    const withoutDeclared = { ...house, installations: house.installations.filter((item) => !item.declarative) };
    const origins = installationOrigins(withoutDeclared, { simulation: false, stale: new Set() });
    const kpis = buildingKpis(withoutDeclared, origins, { simulation: false, recentKnown: true });
    expect(kpis[3]).toMatchObject({ key: 'rules', value: 3, tags: ['H-1', 'L-1', 'E-4'] });
  });

  it('en la base de simulación lo dice en vez de contar medidas', () => {
    const origins = installationOrigins(house, { simulation: true, stale: new Set() });
    const [, measured, simulated] = buildingKpis(house, origins, { simulation: true, recentKnown: false });
    expect(measured).toMatchObject({ value: 0, foot: 'en esta base todo se simula' });
    expect(simulated).toMatchObject({ value: 7, foot: 'toda la base es de simulación' });
  });
});

describe('clasificación de los servicios', () => {
  it('una fila por dominio, con sus casillas por estado y, a igual estado, en el orden del catálogo', () => {
    const rows = classificationRows(house, realOrigins(), false);
    expect(rows.map((row) => [row.name, row.tiles.map((tile) => tile.service.serviceId)])).toEqual([
      ['Calefacción', ['H-1', 'H-3', 'H-2']],
      ['Iluminación', ['L-1', 'L-2']],
      ['Electricidad', ['E-4', 'E-3', 'E-9']],
    ]);
  });

  it('solo las casillas con regla abren su evidencia; un punto si usa datos simulados o si faltan datos', () => {
    const tiles = classificationRows(house, realOrigins(), false).flatMap((row) => row.tiles);
    const byId = (id: string) => tiles.find((tile) => tile.service.serviceId === id)!;
    expect([byId('H-1').link, byId('H-1').mark]).toEqual([true, 'simulated']);
    expect([byId('L-1').link, byId('L-1').mark]).toEqual([true, undefined]);
    expect([byId('L-2').link, byId('L-2').mark]).toEqual([false, 'missing']);
    expect([byId('H-3').link, byId('H-3').mark]).toEqual([false, undefined]);
  });

  it('una regla con alguna instalación de sus zonas o de todo el edificio sin datos recientes, sin datos', () => {
    const mark = (stale: string[], id: string) =>
      classificationRows(house, realOrigins(stale), false)
        .flatMap((row) => row.tiles)
        .find((tile) => tile.service.serviceId === id)!.mark;
    expect(mark(['inversor'], 'E-4')).toBe('missing');
    expect(mark(['inversor'], 'L-1')).toBeUndefined();
    expect(mark(['dorm_b_amb'], 'L-1')).toBe('missing');
    expect(mark(['dorm_b_amb'], 'E-4')).toBeUndefined();
  });

  it('en la base de simulación toda regla usa datos simulados', () => {
    const tiles = classificationRows(house, realOrigins(), true).flatMap((row) => row.tiles);
    expect(tiles.find((tile) => tile.service.serviceId === 'L-1')!.mark).toBe('simulated');
  });

  it('cuenta los estados presentes, de más evidencia a menos', () => {
    expect(stateCounts(house.services)).toEqual([
      ['rule', 3],
      ['missing_data', 1],
      ['declarative', 1],
      ['not_present', 2],
      ['not_applicable', 1],
    ]);
  });

  it('el recuento de cada dominio: el total o, con un estado elegido, «k / n»', () => {
    const [heating] = classificationRows(house, realOrigins(), false);
    expect(domainCount(heating!, 'all')).toBe('3');
    expect(domainCount(heating!, 'declarative')).toBe('1 / 3');
    expect(domainCount(heating!, 'partial')).toBe('0 / 3');
  });

  it('describe cada dominio y cada casilla para lectores', () => {
    const [heating, lighting] = classificationRows(house, realOrigins(), false);
    expect(domainDescription(heating!)).toBe('Calefacción, 3 servicios: 1 con regla, 1 declarativo y 1 no presente');
    expect(tileDescription(heating!.tiles[0]!)).toBe(
      'H-1, Servicio H-1: con regla, se evalúa con datos simulados. Abrir en Servicios',
    );
    // El punto rojo de «faltan datos» no repite el estado; en una regla, sí lo dice.
    expect(tileDescription(lighting!.tiles[1]!)).toBe('L-2, Servicio L-2: faltan datos');
    const [, , electricity] = classificationRows(house, realOrigins(['inversor']), false);
    expect(tileDescription(electricity!.tiles[0]!)).toBe(
      'E-4, Servicio E-4: con regla, faltan datos de alguna de sus instalaciones. Abrir en Servicios',
    );
  });

  it('el nivel declarado de los declarativos, o que falta la respuesta', () => {
    const [heating] = classificationRows(house, realOrigins(), false);
    expect(tileDescription(heating!.tiles[1]!)).toBe('H-3, Servicio H-3: declarativo, nivel 0 declarado');
    expect(declaredLevelNote(service('H-4', 'heating', 'declarative'))).toBe('falta la respuesta del cuestionario');
    expect(declaredLevelNote(house.services[0]!)).toBeUndefined();
  });

  it('la leyenda solo lleva los puntos que salen', () => {
    expect(tileMarks(classificationRows(house, realOrigins(), false))).toEqual(['simulated', 'missing']);
    const measuredOnly = { ...house, services: house.services.filter((item) => item.serviceId !== 'L-2') };
    expect(tileMarks(classificationRows(measuredOnly, realOrigins(), false))).toEqual(['simulated']);
  });

  it('la tabla va en el orden del catálogo y solo con el estado elegido', () => {
    expect(classificationList(house, 'all').map((row) => row.service.serviceId)).toEqual(
      house.services.map((item) => item.serviceId),
    );
    expect(classificationList(house, 'not_present')).toEqual([
      { service: house.services[0], domain: 'Calefacción' },
      { service: house.services[6], domain: 'Electricidad' },
    ]);
  });

  it('cuántas de las reglas del motor aplican aquí', () => {
    expect(rulesApplying(house)).toEqual({ applying: 4, total: 5 });
  });
});

describe('para medir más', () => {
  it('qué medir y dónde, y qué cambiaría; solo lo que tiene regla abre su evidencia', () => {
    expect(measureMore(house)).toEqual([
      {
        serviceId: 'H-1',
        metric: 'temperature',
        what: 'Temperatura · Salón y Cocina',
        text: 'Servicio H-1. Hoy se evalúa con datos simulados: con esto se podría evaluar con datos medidos.',
        link: true,
      },
      {
        serviceId: 'L-2',
        metric: 'illuminance',
        what: 'Iluminancia y CO₂ u ocupación · Dormitorio (planta 3)',
        text: 'Servicio L-2. Hoy faltan datos para evaluarlo: con esto se evaluaría con datos medidos.',
        link: false,
      },
    ]);
  });

  it('dónde: en cualquier parte del edificio, o en algunas de varias zonas', () => {
    const solar: BuildingDetail = {
      ...house,
      services: [
        service('E-4', 'electricity', 'missing_data', {
          toInstall: [
            {
              unit: '*',
              missing: [
                { metrics: ['pv_power'], installationTypes: ['pv_inverter'], zones: ['*'], count: 1 },
                {
                  metrics: ['contact'],
                  installationTypes: ['environment_sensor'],
                  zones: ['sala', 'cocina'],
                  count: 1,
                },
              ],
            },
          ],
        }),
      ],
    };
    expect(measureMore(solar)[0]!.what).toBe(
      'Producción fotovoltaica · en cualquier parte del edificio + Ventana · 1 de Salón o Cocina',
    );
  });

  it('un edificio con todas sus instalaciones simuladas es de prueba', () => {
    expect(isAllSimulated(house)).toBe(false);
    const simulated = house.installations.map((item) => ({ ...item, origin: 'simulated' as const }));
    expect(isAllSimulated({ ...house, installations: simulated })).toBe(true);
    expect(isAllSimulated({ ...house, installations: [] })).toBe(false);
  });
  it('el aviso del edificio de prueba nombra sus equipos, sin sensores ni repetidos', () => {
    expect(simulatedBuildingNotice(house)).toBe(
      'Todas sus instalaciones son simuladas: sirve para comprobar que el motor generaliza' +
        ' (aire por conductos, iluminación e inversor fotovoltaico) sin tocar su código.',
    );
    const sensorsOnly = { ...house, installations: house.installations.filter((item) => item.id === 'sala_amb') };
    expect(simulatedBuildingNotice(sensorsOnly)).toBe(
      'Todas sus instalaciones son simuladas: sirve para comprobar que el motor generaliza sin tocar su código.',
    );
  });
});
