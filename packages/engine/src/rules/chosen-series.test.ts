import { describe, expect, it } from 'vitest';
import type { DatasetSeries } from '../dataset/dataset.ts';
import { dataset, every, type SeriesSpec } from '../kpi/test-series.ts';
import { daylightLightingRule } from './daylight-lighting.ts';
import { heatingEmissionRule } from './heating-emission.ts';
import { heatingScheduleRule } from './heating-schedule.ts';
import { occupancyLightingRule } from './occupancy-lighting.ts';
import { seriesUsedBy } from './rule.ts';
import { selfConsumptionRule } from './self-consumption.ts';
import { storageRule } from './storage.ts';
import { ventilationRule } from './ventilation.ts';
import { windowHeatingRule } from './window-heating.ts';

const flat = (zone: string, installation: string, metric: SeriesSpec['metric'], extra: Partial<SeriesSpec> = {}) => ({
  installation,
  zone,
  metric,
  samples: every(5, 0, 60, () => 1),
  ...extra,
});
const heaterPower = flat('bathroom', 'heater', 'power', { installationType: 'heating_emitter' });
const heaterRelay = flat('bathroom', 'heater', 'state', { installationType: 'heating_emitter' });
const bathroomTemperature = flat('bathroom', 'bathroom_environment', 'temperature');

const series = (specs: readonly SeriesSpec[]) => dataset(specs).series;
const names = (list: readonly DatasetSeries[]) => list.map((item) => `${item.point.installation}/${item.point.metric}`);

describe('las series que usa cada regla (#118)', () => {
  it('MC-3 dibuja la potencia del equipo, no su relé ni la temperatura de la zona', () => {
    const inputs = [series([heaterRelay, heaterPower, bathroomTemperature])];
    expect(names(seriesUsedBy(heatingScheduleRule, inputs))).toEqual(['heater/power']);
  });

  it('MC-3 sin potencia usa el relé, y sin equipo no dibuja nada', () => {
    expect(names(seriesUsedBy(heatingScheduleRule, [series([heaterRelay, bathroomTemperature])]))).toEqual([
      'heater/state',
    ]);
    expect(seriesUsedBy(heatingScheduleRule, [series([bathroomTemperature])])).toEqual([]);
  });

  it('DE-2: las ventanas y solo la potencia del equipo', () => {
    const windowContact = flat('bathroom', 'bathroom_window', 'contact');
    const inputs = [series([windowContact]), series([heaterRelay, heaterPower])];
    expect(names(seriesUsedBy(windowHeatingRule, inputs))).toEqual(['bathroom_window/contact', 'heater/power']);
  });

  it('L-1a: la ocupación y la serie de luz que manda', () => {
    const light = series([
      flat('kitchen', 'kitchen_environment', 'illuminance'),
      flat('kitchen', 'kitchen_light', 'state', { installationType: 'lighting_circuit' }),
    ]);
    const inputs = [series([flat('kitchen', 'kitchen_environment', 'occupancy')]), light];
    expect(names(seriesUsedBy(occupancyLightingRule, inputs))).toEqual([
      'kitchen_environment/occupancy',
      'kitchen_light/state',
    ]);
  });

  it('L-2: la radiación antes que la producción FV', () => {
    const inputs = [
      series([flat('kitchen', 'kitchen_environment', 'illuminance')]),
      series([
        flat('*', 'inverter', 'pv_power', { installationType: 'pv_inverter' }),
        flat('*', 'weather', 'solar_radiation', { installationType: 'weather_service' }),
      ]),
      [],
    ];
    expect(names(seriesUsedBy(daylightLightingRule, inputs))).toEqual([
      'kitchen_environment/illuminance',
      'weather/solar_radiation',
    ]);
  });

  it('E-4: la producción, la red y las cargas desplazables, sin load_power', () => {
    const inverter = (metric: SeriesSpec['metric']) =>
      flat('*', 'inverter', metric, { installationType: 'pv_inverter' });
    const inputs = [
      series([inverter('pv_power')]),
      series([inverter('grid_power')]),
      series([inverter('load_power')]),
      series([flat('*', 'washer', 'power', { installationType: 'circuit_meter' })]),
    ];
    expect(names(seriesUsedBy(selfConsumptionRule, inputs))).toEqual([
      'inverter/pv_power',
      'inverter/grid_power',
      'washer/power',
    ]);
  });

  it('V-1a: solo el primer sensor de CO2 y de ocupación, que son los que lee', () => {
    const inputs = [
      series([flat('living', 'living_environment', 'co2')]),
      series([flat('living', 'living_environment', 'occupancy'), flat('living', 'living_presence', 'occupancy')]),
    ];
    expect(names(seriesUsedBy(ventilationRule, inputs))).toEqual([
      'living_environment/co2',
      'living_environment/occupancy',
    ]);
  });

  it('E-3: la potencia de la batería, la FV y la red, sin el estado de carga', () => {
    const battery = (metric: SeriesSpec['metric']) => flat('*', 'battery', metric, { installationType: 'battery' });
    const inputs = [
      series([battery('battery_soc')]),
      series([battery('battery_power')]),
      series([
        flat('*', 'inverter', 'grid_power', { installationType: 'pv_inverter' }),
        flat('*', 'inverter', 'pv_power', { installationType: 'pv_inverter' }),
      ]),
    ];
    expect(names(seriesUsedBy(storageRule, inputs))).toEqual([
      'battery/battery_power',
      'inverter/pv_power',
      'inverter/grid_power',
    ]);
  });

  it('una regla sin alternativas usa todas sus series', () => {
    const inputs = [series([bathroomTemperature, flat('bedroom', 'bedroom_environment', 'temperature')])];
    expect(seriesUsedBy(heatingEmissionRule, inputs)).toHaveLength(2);
  });
});
