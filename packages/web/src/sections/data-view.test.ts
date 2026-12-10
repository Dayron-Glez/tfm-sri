import type { BuildingDetail, DataStatusResponse } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  connectorSummaries,
  dataEmptyKind,
  dataKpis,
  filterRows,
  gapText,
  installationRows,
  installationStatus,
  rowFilterCounts,
  seriesStatus,
  shortPlaceLabel,
  sortRows,
  sourceAlert,
  visibleFilters,
  withoutSeriesText,
  type InstallationRow,
} from './data-view.ts';
import { placeNames } from './places.ts';

type Series = DataStatusResponse['series'][number];
type Installation = BuildingDetail['installations'][number];

// Los espacios entre cifra y unidad son duros: aquí se escriben normales.
const plain = (text: string) => text.replaceAll(' ', ' ');

const installation = (overrides: Partial<Installation> & Pick<Installation, 'id' | 'type' | 'zone'>): Installation => ({
  name: null,
  serves: [],
  origin: 'measured',
  connected: true,
  declarative: false,
  fileBackup: false,
  metrics: [],
  ...overrides,
});

// Una vivienda como la del tablero: el inversor sin red, el despacho con un hueco,
// la ventana con señal débil y una instalación virtual.
const detail: BuildingDetail = {
  id: 'house',
  timezone: 'Europe/Madrid',
  zones: [
    { id: 'office', kind: 'interior', floor: 3, use: 'office' },
    { id: 'bathroom', kind: 'interior', floor: 2, use: 'bathroom' },
    { id: 'living', kind: 'interior', floor: 0, use: 'living' },
    { id: 'outside', kind: 'exterior', floor: null, use: null },
  ],
  installations: [
    installation({ id: 'inverter', type: 'pv_inverter', zone: '*', fileBackup: true }),
    installation({ id: 'office_env', type: 'environment_sensor', zone: 'office' }),
    installation({ id: 'window', name: 'Contacto de la ventana', type: 'environment_sensor', zone: 'bathroom' }),
    installation({ id: 'living_env', type: 'environment_sensor', zone: 'living', origin: 'simulated' }),
    installation({ id: 'weather', type: 'weather_service', zone: 'outside' }),
    installation({ id: 'ac', type: 'ducted_ac', zone: 'living', origin: 'simulated', connected: false }),
    installation({ id: 'solar', type: 'dhw_heater', zone: '*', connected: false, declarative: true }),
    installation({ id: 'old_ac', type: 'ducted_ac', zone: 'office', connected: false, declarative: true }),
  ],
  domains: [],
  services: [
    {
      serviceId: 'E-4',
      name: 'E-4',
      shortName: 'Autoconsumo solar',
      domain: 'electricity',
      maxLevel: 3,
      state: 'rule',
      presenceSource: 'installations',
      declaredLevel: null,
      units: [{ id: '*', zones: [], origin: 'measured' }],
      toInstall: [],
    },
    {
      serviceId: 'L-1a',
      name: 'L-1a',
      shortName: 'Luz',
      domain: 'lighting',
      maxLevel: 3,
      state: 'rule',
      presenceSource: 'installations',
      declaredLevel: null,
      units: [{ id: 'living', zones: ['living'], origin: 'simulated' }],
      toInstall: [],
    },
  ],
  ruleServices: ['E-4', 'L-1a'],
  warnings: [],
};

const series = (overrides: Partial<Series> & Pick<Series, 'installation' | 'metric'>): Series => ({
  origin: 'measured',
  connector: 'mqtt-z2m',
  samples: 100,
  suspectSamples: 0,
  lastAt: '2026-12-05T23:00:00.000Z',
  gaps: 0,
  largestGapSeconds: null,
  externalGaps: 0,
  sourceState: null,
  ...overrides,
});

const inverterDown = { connector: 'modbus-tcp', samples: 0, lastAt: '2026-12-02T01:00:00.000Z', externalGaps: 1 };

const status = (overrides: Partial<DataStatusResponse> = {}): DataStatusResponse => ({
  building: 'house',
  database: 'sri_real',
  sourceStates: true,
  from: '2026-12-04T23:03:00.000Z',
  to: '2026-12-05T23:03:00.000Z',
  series: [
    series({ installation: 'inverter', metric: 'pv_power', ...inverterDown, sourceState: 'network-down' }),
    series({ installation: 'inverter', metric: 'energy', ...inverterDown, sourceState: 'network-down' }),
    series({ installation: 'office_env', metric: 'temperature', gaps: 1, largestGapSeconds: 6000 }),
    series({ installation: 'office_env', metric: 'humidity', gaps: 1, largestGapSeconds: 6000 }),
    series({ installation: 'window', metric: 'contact', samples: 57, suspectSamples: 3 }),
    series({ installation: 'living_env', metric: 'co2', origin: 'simulated' }),
    series({
      installation: 'living_env',
      metric: 'occupancy',
      origin: 'simulated',
      lastAt: '2026-12-05T22:00:00.000Z',
    }),
    series({ installation: 'weather', metric: 'temperature', connector: 'http-poll' }),
  ],
  ...overrides,
});

const rowsOf = (value: DataStatusResponse = status()) => installationRows(value, detail, placeNames(detail));
const rowOf = (rows: readonly InstallationRow[], id: string) => {
  const row = rows.find((item) => item.id === id);
  if (!row) throw new Error(`sin fila ${id}`);
  return row;
};

describe('instalaciones y series', () => {
  it('agrupa las series por instalación, con el nombre del perfil y la peor salud', () => {
    const rows = rowsOf();
    expect(rows.map((row) => row.id)).toEqual(['inverter', 'office_env', 'window', 'living_env', 'weather']);
    const inverter = rowOf(rows, 'inverter');
    expect(inverter.place.label).toBe('Inversor fotovoltaico · edificio');
    expect(inverter.name).toBe('Inversor fotovoltaico');
    expect(inverter.health).toBe('down');
    expect(inverter.cause).toBe('network-down');
    expect(inverter.series.map((item) => item.domId)).toEqual(['serie-inverter-0', 'serie-inverter-1']);
    expect(rowOf(rows, 'window').name).toBe('Contacto de la ventana');
    expect(rowOf(rows, 'office_env')).toMatchObject({ health: 'gaps', worstCount: 2 });
  });

  it('el último dato de la fila es el de su serie más atrasada', () => {
    const living = rowOf(rowsOf(), 'living_env');
    expect(living.lastAt).toBe('2026-12-05T22:00:00.000Z');
    expect(living.newestAt).toBe('2026-12-05T23:00:00.000Z');
    const never = rowsOf(
      status({ series: [series({ installation: 'weather', metric: 'temperature', samples: 0, lastAt: null })] }),
    );
    expect(never[0]).toMatchObject({ lastAt: null, newestAt: null });
  });

  it('lo simulado: las instalaciones virtuales en la real, todo en la de simulación', () => {
    expect(
      rowsOf()
        .filter((row) => row.simulated)
        .map((row) => row.id),
    ).toEqual(['living_env']);
    expect(rowsOf(status({ database: 'sri_sim' })).every((row) => row.simulated)).toBe(true);
  });

  it('el estado de la fila, con su causa o cuántas series, y siempre con icono y texto', () => {
    const rows = rowsOf();
    expect(installationStatus(rowOf(rows, 'inverter'))).toEqual({ tone: 'error', icon: 'wifi-off', label: 'sin red' });
    expect(installationStatus(rowOf(rows, 'office_env'))).toEqual({
      tone: 'warning',
      icon: 'triangle-alert',
      label: '2 de 2 con huecos',
    });
    expect(installationStatus(rowOf(rows, 'window'))).toEqual({
      tone: 'muted',
      icon: 'circle-check',
      label: 'sin huecos',
    });
    const device = rowsOf(
      status({ series: [series({ installation: 'inverter', metric: 'pv_power', sourceState: 'device-down' })] }),
    );
    expect(installationStatus(device[0]!)).toMatchObject({ icon: 'unplug', label: 'no responde' });
    const empty = rowsOf(
      status({
        series: [
          series({ installation: 'office_env', metric: 'temperature', samples: 0 }),
          series({ installation: 'office_env', metric: 'humidity' }),
        ],
      }),
    );
    expect(installationStatus(empty[0]!)).toMatchObject({ tone: 'error', label: '1 de 2 sin datos' });
  });

  it('el estado de una serie no repite la causa si no tiene ningún dato', () => {
    const [first] = rowOf(rowsOf(), 'inverter').series;
    expect(seriesStatus(first!)).toEqual({ tone: 'error', icon: 'circle-x', label: 'sin datos' });
    expect(seriesStatus({ health: 'down', cause: 'network-down', samples: 4 })).toMatchObject({ icon: 'wifi-off' });
    expect(seriesStatus({ health: 'external', cause: null, samples: 4 })).toMatchObject({ label: 'cortes de red' });
  });

  it('los huecos en una frase', () => {
    expect(gapText({ noData: true, gaps: 0, largestSeconds: null, external: 1 })).toBe('toda la ventana');
    expect(plain(gapText({ noData: false, gaps: 1, largestSeconds: 6000, external: 0 }))).toBe('1 · mayor 1 h 40 min');
    expect(plain(gapText({ noData: false, gaps: 2, largestSeconds: 120, external: 1 }))).toBe(
      '2 · mayor 2 min + 1 por corte de red',
    );
    expect(gapText({ noData: false, gaps: 0, largestSeconds: null, external: 2 })).toBe('2 por corte de red');
    expect(gapText({ noData: false, gaps: 0, largestSeconds: null, external: 0 })).toBe('ninguno');
  });
});

describe('cifras de la recogida', () => {
  it('el nombre corto quita la planta, no lo que haya antes de la zona', () => {
    expect(shortPlaceLabel('Sensor ambiental · Despacho, planta 3')).toBe('Sensor ambiental · Despacho');
    expect(shortPlaceLabel('Inversor fotovoltaico · edificio')).toBe('Inversor fotovoltaico · edificio');
    expect(shortPlaceLabel('Luz, pasillo · Pasillo, planta 1')).toBe('Luz, pasillo · Pasillo');
  });

  it('series con datos, con huecos, señal débil y simuladas', () => {
    const kpis = dataKpis(rowsOf(), false);
    expect(kpis.map((kpi) => [kpi.key, kpi.value, kpi.of])).toEqual([
      ['with-data', 6, 8],
      ['gaps', 2, 8],
      ['weak-signal', 3, null],
      ['simulated', 2, 8],
    ]);
    expect(kpis[0]!.foot).toBe('2 sin datos: Inversor fotovoltaico · edificio');
    expect(plain(kpis[1]!.foot)).toBe('Sensor ambiental · Despacho: 1 hueco de 1 h 40 min');
    expect(kpis[3]!.foot).toBe('de 1 instalación virtual: fuera de la validación real');
  });

  it('con huecos en más de dos instalaciones, el pie resume en vez de enumerar', () => {
    const value = status();
    const rows = rowsOf({
      ...value,
      series: value.series.map((item) =>
        item.installation === 'window'
          ? { ...item, gaps: 2, largestGapSeconds: 1200 }
          : item.installation === 'weather'
            ? { ...item, gaps: 1, largestGapSeconds: 7200 }
            : item,
      ),
    });
    expect(plain(dataKpis(rows, false)[1]!.foot)).toBe('en 3 instalaciones; el mayor, 2 h en Meteorología · Exterior');
  });

  it('en la base de simulación todo es simulado', () => {
    const kpis = dataKpis(rowsOf(status({ database: 'sri_sim' })), true);
    expect(kpis[3]).toMatchObject({ value: 8, foot: 'base de simulación: todo es simulado' });
  });

  it('la señal débil solo cuenta en Zigbee', () => {
    const rows = rowsOf(
      status({
        series: [series({ installation: 'weather', metric: 'temperature', connector: 'http-poll', suspectSamples: 5 })],
      }),
    );
    expect(dataKpis(rows, false)[2]!.value).toBe(0);
  });
});

describe('por conector', () => {
  it('en el orden de los protocolos, con el estado en icono y texto', () => {
    const connectors = connectorSummaries(rowsOf(), false, 'Europe/Madrid');
    expect(connectors.map((item) => [item.label, item.withData, item.total, item.simulated])).toEqual([
      ['Zigbee', 5, 5, 2],
      ['Modbus TCP', 0, 2, 0],
      ['HTTP', 1, 1, 0],
    ]);
    expect(connectors[0]!.status).toEqual({ tone: 'muted', icon: 'circle-check', label: 'todas con datos' });
    expect(connectors[1]!.status).toEqual({ tone: 'error', icon: 'wifi-off', label: 'sin red desde el 2 dic' });
  });

  it('sin fuente caída, cuántas series no tienen datos', () => {
    const rows = rowsOf(
      status({
        series: [series({ installation: 'weather', metric: 'temperature', connector: 'http-poll', samples: 0 })],
      }),
    );
    expect(connectorSummaries(rows, false, 'Europe/Madrid')[0]!.status).toEqual({
      tone: 'error',
      icon: 'circle-x',
      label: '1 sin datos',
    });
  });
});

describe('aviso de fuente caída', () => {
  it('una instalación: su causa, su último dato a la hora y las reglas a las que afecta', () => {
    const alert = sourceAlert(rowsOf(), detail, 'Europe/Madrid');
    expect(alert).toEqual({
      cause: 'network-down',
      title: 'Inversor fotovoltaico: sin datos desde el 2 dic',
      text: 'La red del equipo no está disponible. Es un corte ajeno al sistema: la ingesta retomará las lecturas sola cuando se recupere la red. Último dato: 2 dic, entre las 02:00 y las 03:00. Afecta a E-4, que se evalúa con menos días.',
      backup: true,
    });
  });

  it('sin registro de la fuente, cuenta sus series sin datos', () => {
    const rows = rowsOf(
      status({
        series: [
          series({ installation: 'inverter', metric: 'pv_power', ...inverterDown, externalGaps: 0 }),
          series({ installation: 'inverter', metric: 'energy', ...inverterDown, externalGaps: 0 }),
        ],
      }),
    );
    expect(sourceAlert(rows, detail, 'Europe/Madrid')).toMatchObject({
      cause: null,
      text: expect.stringMatching(/^Sus 2 series no tienen datos en las últimas 24 h\. Último dato: 2 dic/),
    });
  });

  it('solo ofrece importar exportaciones si la instalación caída tiene respaldo por fichero (D-97)', () => {
    const weatherDown = rowsOf(
      status({ series: [series({ installation: 'weather', metric: 'temperature', samples: 0, lastAt: null })] }),
    );
    expect(sourceAlert(weatherDown, detail, 'Europe/Madrid')?.backup).toBe(false);
    expect(sourceAlert(rowsOf(), detail, 'Europe/Madrid')?.backup).toBe(true);
  });

  it('varias instalaciones, en una sola línea; ninguna, sin aviso', () => {
    const rows = rowsOf(
      status({
        series: [
          series({ installation: 'inverter', metric: 'pv_power', samples: 0, lastAt: null }),
          series({ installation: 'weather', metric: 'temperature', samples: 0, lastAt: null }),
        ],
      }),
    );
    expect(sourceAlert(rows, detail, 'Europe/Madrid')).toEqual({
      cause: null,
      title: '2 instalaciones sin datos',
      text: 'Inversor fotovoltaico · edificio y Meteorología · Exterior.',
      backup: false,
    });
    expect(sourceAlert(rowsOf(status({ series: [] })), detail, 'Europe/Madrid')).toBeNull();
  });
});

describe('filtros, búsqueda y orden', () => {
  it('cuenta cada filtro y solo ofrece los que filtran algo', () => {
    const counts = rowFilterCounts(rowsOf());
    expect(counts).toEqual({ all: 5, problems: 2, simulated: 1 });
    expect(visibleFilters(counts)).toEqual(['all', 'problems', 'simulated']);
    expect(visibleFilters(rowFilterCounts(rowsOf(status({ database: 'sri_sim' }))))).toEqual(['all', 'problems']);
  });

  it('busca por nombre, id o métrica, sin tildes', () => {
    const rows = rowsOf();
    expect(filterRows(rows, 'all', 'co2').map((row) => row.id)).toEqual(['living_env']);
    expect(filterRows(rows, 'all', 'produccion').map((row) => row.id)).toEqual(['inverter']);
    expect(filterRows(rows, 'all', 'despacho').map((row) => row.id)).toEqual(['office_env']);
    expect(filterRows(rows, 'problems', '').map((row) => row.id)).toEqual(['inverter', 'office_env']);
  });

  it('ordena por estado, nombre o último dato (sin ninguno es lo más antiguo)', () => {
    const rows = rowsOf();
    expect(
      sortRows(rows, 'status', 'desc')
        .map((row) => row.id)
        .slice(0, 2),
    ).toEqual(['inverter', 'office_env']);
    expect(sortRows(rows, 'last', 'asc')[0]!.id).toBe('inverter');
    expect(sortRows(rows, 'name', 'asc')[0]!.id).toBe('window');
  });

  it('ordena los nombres con tilde según el castellano', () => {
    const [first, second] = rowsOf();
    const named = [
      { ...first!, place: { ...first!.place, label: 'Lavadora · Dormitorio' } },
      { ...second!, place: { ...second!.place, label: 'Lámpara de la mesita · Dormitorio' } },
    ];
    expect(sortRows(named, 'name', 'asc').map((row) => row.place.label)).toEqual([
      'Lámpara de la mesita · Dormitorio',
      'Lavadora · Dormitorio',
    ]);
    expect(sortRows(named, 'name', 'desc')[0]!.place.label).toBe('Lavadora · Dormitorio');
  });
});

describe('pie y vacíos', () => {
  it('las instalaciones del perfil sin series', () => {
    expect(withoutSeriesText(detail, rowsOf())).toBe('3 más sin series: 2 declarativas y 1 virtual sin adaptador');
    expect(withoutSeriesText({ ...detail, installations: detail.installations.slice(0, 1) }, rowsOf())).toBe('');
  });

  it('un edificio todo simulado no tiene datos en la base real; una casa sin datos sí se ve', () => {
    const empty = status({ series: [series({ installation: 'living_env', metric: 'co2', samples: 0, lastAt: null })] });
    const simulatedOnly = {
      ...detail,
      installations: detail.installations.filter((item) => item.origin === 'simulated'),
    };
    expect(dataEmptyKind(empty, simulatedOnly)).toBe('real-has-none');
    expect(dataEmptyKind(empty, detail)).toBeNull();
    expect(dataEmptyKind({ ...empty, database: 'sri_sim' }, detail)).toBe('outside-window');
    expect(dataEmptyKind(status({ series: [] }), detail)).toBe('no-series');
    expect(dataEmptyKind(status(), detail)).toBeNull();
  });
});
