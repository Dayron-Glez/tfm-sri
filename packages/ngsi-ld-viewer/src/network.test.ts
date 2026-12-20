import { describe, expect, it } from 'vitest';
import { historiesOf, networkView, shortName } from './network.ts';
import { buildings, devices, indicators, temporalDevices } from './test-entities.ts';

describe('networkView', () => {
  const network = networkView(buildings, devices, indicators);
  const flat = network.buildings.find((building) => building.id === 'urn:ngsi-ld:Building:piso');
  const house = network.buildings.find((building) => building.id === 'urn:ngsi-ld:Building:casa');

  it('cada edificio, con su nombre o, sin él, el último tramo de su id', () => {
    expect(network.buildings.map((building) => building.name)).toEqual(['casa', 'Piso de <Madrid>']);
    expect(flat?.location).toEqual({ lat: 40.42, lon: -3.7 });
  });

  it('sus equipos por controlledAsset, con la estancia y los atributos propios por su nombre corto', () => {
    expect(flat?.devices.map((device) => device.installation)).toEqual(['weather', 'living_room_environment']);
    expect(flat?.devices[1]).toEqual({
      id: 'urn:ngsi-ld:Device:piso:living_room_environment',
      installation: 'living_room_environment',
      installationType: 'environment_sensor',
      zone: 'living_room',
      simulated: true,
      measurements: [
        { name: 'contact', value: 0, observedAt: '2026-12-15T10:00:05.000Z' },
        { name: 'temperature', value: 21.34, unitCode: 'CEL', observedAt: '2026-12-15T10:00:00.000Z' },
      ],
    });
    expect(flat?.devices[0]?.measurements).toEqual([]);
  });

  it('el indicador por refBuilding; el de simulación solo si no hay otro', () => {
    expect(flat?.estimate).toEqual({ value: 16.08, period: { from: '2026-12-08', to: '2026-12-15' }, simulated: true });
    expect(house?.estimate).toEqual({
      value: null,
      period: { from: '2026-12-08', to: '2026-12-15' },
      simulated: false,
    });
  });

  it('un edificio es simulado si lo es su indicador o alguno de sus equipos', () => {
    expect(flat?.simulated).toBe(true);
    expect(house?.simulated).toBe(false);
  });
});

describe('historiesOf', () => {
  const histories = historiesOf(temporalDevices);

  it('cada métrica numérica de cada equipo, ordenada en el tiempo, con su nombre corto', () => {
    expect(histories.get('urn:ngsi-ld:Device:piso:living_room_environment')?.get('temperature')).toEqual([
      { at: '2026-12-15T09:40:00.000Z', value: 20.5 },
      { at: '2026-12-15T09:50:00.000Z', value: 21 },
      { at: '2026-12-15T10:00:00.000Z', value: 21.34 },
    ]);
  });

  it('una sola instancia compactada a objeto cuenta, y un booleano vale 0 o 1; un texto no', () => {
    expect(histories.get('urn:ngsi-ld:Device:piso:living_room_environment')?.get('contact')).toEqual([
      { at: '2026-12-15T10:00:05.000Z', value: 0 },
    ]);
    expect(histories.get('urn:ngsi-ld:Device:casa:inverter')?.has('grid_export_energy')).toBe(false);
  });

  it('la medida lleva su evolución solo si tiene al menos dos valores', () => {
    const network = networkView(buildings, devices, indicators, histories);
    const measurements = network.buildings
      .flatMap((building) => building.devices)
      .flatMap((device) => device.measurements);
    const byName = new Map(measurements.map((measurement) => [measurement.name, measurement]));
    expect(byName.get('temperature')?.history).toHaveLength(3);
    expect(byName.get('pv_power')?.history).toHaveLength(2);
    expect(byName.get('contact')?.history).toBeUndefined();
  });
});

describe('shortName', () => {
  it('se queda con lo que va tras # o /, o con el nombre tal cual', () => {
    expect(shortName('https://example.org/vocabulario#origin')).toBe('origin');
    expect(shortName('https://smartdatamodels.org/name')).toBe('name');
    expect(shortName('kpiValue')).toBe('kpiValue');
  });
});
