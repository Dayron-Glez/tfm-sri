import type { StateChange } from '@sri/collector';
import { loadIngestSettings, loadMaps, loadProfile, loadThresholds, type Timestamp } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { RuleUnit } from '../applicability.ts';
import { RULE_CAPABILITIES, type Capability } from '../capabilities.ts';
import type { SeriesPoint } from '../dataset/gaps.ts';
import type { Sample } from '../dataset/resample.ts';
import { pointInScope, type DataSource, type PointScope, type StoredPoint, type StoredSeries } from './datasource.ts';
import { loadDataset, seriesIntervals, unitSeries } from './load-dataset.ts';

const HOUR = 3_600_000;
const FROM = Date.parse('2026-11-30T23:00:00Z');
const TO = FROM + 24 * HOUR;

/** Un `DataSource` en memoria, con una muestra por hora en cada punto. */
class MemorySource implements DataSource {
  readonly requested: number[] = [];
  private readonly points: StoredPoint[];

  constructor(points: readonly SeriesPoint[]) {
    this.points = points.map((point, index) => ({ ...point, id: index + 1, unit: '' }));
  }

  async findPoints(building: string, capability: Capability, scope?: PointScope): Promise<StoredPoint[]> {
    return building === 'house' ? this.points.filter((point) => pointInScope(point, capability, scope)) : [];
  }

  async getSeries(point: StoredPoint, from: Timestamp, to: Timestamp): Promise<StoredSeries> {
    this.requested.push(point.id);
    const samples: Sample[] = [];
    for (let ts = from - HOUR; ts < to; ts += HOUR) samples.push({ ts, value: point.id, quality: 'ok' });
    return { point, samples };
  }

  async getSourceStates(): Promise<Map<string, StateChange[]>> {
    return new Map();
  }
}

const point = (
  installation: string,
  installationType: SeriesPoint['installationType'],
  zone: string,
  metric: SeriesPoint['metric'],
  origin: SeriesPoint['origin'] = 'measured',
): SeriesPoint => ({ installation, installationType, zone, metric, origin });

const POINTS = [
  point('living_env', 'environment_sensor', 'living_room', 'temperature'),
  point('kitchen_env', 'environment_sensor', 'kitchen', 'temperature'),
  point('bedroom_env', 'environment_sensor', 'bedroom', 'temperature'),
  point('living_env', 'environment_sensor', 'living_room', 'co2'),
  point('living_env', 'environment_sensor', 'living_room', 'occupancy'),
  point('living_virtual', 'environment_sensor', 'living_room', 'occupancy', 'simulated'),
  point('ac', 'ducted_ac', 'living_room', 'power'),
  point('inverter', 'pv_inverter', '*', 'load_power'),
  // Ya no está en el perfil: no tiene intervalo esperado.
  point('old_env', 'environment_sensor', 'kitchen', 'temperature'),
];
const intervals = new Map(
  POINTS.filter((item) => item.installation !== 'old_env').map((item) => [`${item.installation}/${item.metric}`, 3600]),
);
const thresholds = loadThresholds().dataset;
const ingest = loadIngestSettings();

async function load(capabilities: readonly Capability[]) {
  const source = new MemorySource(POINTS);
  const dataset = await loadDataset(source, {
    building: 'house',
    timeZone: 'Europe/Madrid',
    from: FROM,
    to: TO,
    capabilities,
    maxIntervalSeconds: intervals,
    thresholds,
    ingest,
  });
  return { source, dataset };
}

const names = (series: readonly { point: SeriesPoint }[]) =>
  series.map((item) => `${item.point.installation}/${item.point.metric}`);

describe('loadDataset', () => {
  it('lee cada punto de las capacidades una sola vez, y siempre load_power para los cortes de luz', async () => {
    const { source, dataset } = await load([...RULE_CAPABILITIES['H-1a'], ...RULE_CAPABILITIES['MC-3']]);
    expect(names(dataset.series).sort()).toEqual([
      'ac/power',
      'bedroom_env/temperature',
      'inverter/load_power',
      'kitchen_env/temperature',
      'living_env/temperature',
    ]);
    expect(new Set(source.requested).size).toBe(source.requested.length);
  });

  it('deja fuera los puntos sin intervalo esperado y construye la rejilla de la ventana', async () => {
    const { dataset } = await load(RULE_CAPABILITIES['H-1a']);
    expect(names(dataset.series)).not.toContain('old_env/temperature');
    expect(dataset.calendar.length).toBe((24 * 60) / dataset.stepMinutes);
    expect(dataset.series.every((series) => series.gaps.length === 0)).toBe(true);
  });
});

describe('unitSeries', () => {
  it('con served_zones, las zonas que sirve el equipo y sus propias series', async () => {
    const capabilities = RULE_CAPABILITIES['MC-3'];
    const { dataset } = await load(capabilities);
    const unit: RuleUnit = { id: 'ac', zones: ['living_room', 'kitchen'], equipment: 'ac', origin: 'measured' };
    const [series = []] = unitSeries(dataset, capabilities, unit);
    expect(names(series).sort()).toEqual(['ac/power', 'kitchen_env/temperature', 'living_env/temperature']);
  });

  it('una unidad medida no usa las series simuladas de su zona; una mixta, sí', async () => {
    const capabilities = RULE_CAPABILITIES['V-1a'];
    const { dataset } = await load(capabilities);
    const measured: RuleUnit = { id: 'living_room', zones: ['living_room'], origin: 'measured' };
    expect(unitSeries(dataset, capabilities, measured).map(names)).toEqual([
      ['living_env/co2'],
      ['living_env/occupancy'],
    ]);
    const [, occupancy = []] = unitSeries(dataset, capabilities, { ...measured, origin: 'mixed' });
    expect(names(occupancy)).toEqual(['living_env/occupancy', 'living_virtual/occupancy']);
  });

  it('una unidad de todo el edificio busca en cualquier zona', async () => {
    const capabilities: Capability[] = [{ installationType: 'pv_inverter', metric: 'load_power', scope: 'building' }];
    const { dataset } = await load(capabilities);
    const building: RuleUnit = { id: '*', zones: [], origin: 'measured' };
    expect(unitSeries(dataset, capabilities, building).map(names)).toEqual([['inverter/load_power']]);
  });
});

describe('seriesIntervals', () => {
  const house = loadProfile('seville-house');

  it('da el intervalo esperado de cada serie de seville-house; el inversor, con el respaldo de FusionSolar, a 5 min (D-97)', () => {
    const intervalsOfHouse = seriesIntervals(house, loadMaps());
    expect(intervalsOfHouse.get('inverter/pv_power')).toBe(300);
    expect(intervalsOfHouse.get('inverter/grid_import_energy')).toBe(300);
    expect(intervalsOfHouse.size).toBeGreaterThan(10);
  });

  it('sin respaldo por ficheros, el del sondeo de Modbus, y las demás series no cambian', () => {
    const withoutBackup = {
      ...house,
      installations: house.installations.map((installation) =>
        installation.id === 'inverter' ? { ...installation, fileBackup: undefined } : installation,
      ),
    };
    const intervals = seriesIntervals(withoutBackup, loadMaps());
    expect(intervals.get('inverter/pv_power')).toBe(30);
    expect(intervals.get('office_environment/temperature')).toBe(
      seriesIntervals(house, loadMaps()).get('office_environment/temperature'),
    );
  });
});
