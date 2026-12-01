import type { InstallationType, Metric } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { RULE_CAPABILITIES } from '../capabilities.ts';
import type { SeriesPoint } from '../dataset/gaps.ts';
import { pointInScope } from './datasource.ts';

const point = (
  installation: string,
  installationType: InstallationType,
  zone: string,
  metric: Metric,
): SeriesPoint => ({ installation, installationType, zone, metric, origin: 'measured' });

describe('pointInScope', () => {
  const [temperature] = RULE_CAPABILITIES['H-1a'];
  const [contact, equipmentState] = RULE_CAPABILITIES['DE-2'];
  const [co2] = RULE_CAPABILITIES['V-1a'];
  const [pv] = RULE_CAPABILITIES['E-4'];
  const [start] = RULE_CAPABILITIES['MC-3'];
  const servedByAc = { zones: ['living_room', 'kitchen'], equipment: 'living_room_ac' };

  it('con served_zones, los sensores de las zonas que sirve el equipo', () => {
    expect(
      pointInScope(point('kitchen_env', 'environment_sensor', 'kitchen', 'temperature'), temperature, servedByAc),
    ).toBe(true);
    expect(
      pointInScope(point('bedroom_env', 'environment_sensor', 'bedroom', 'temperature'), temperature, servedByAc),
    ).toBe(false);
    expect(pointInScope(point('kitchen_window', 'environment_sensor', 'kitchen', 'contact'), contact, servedByAc)).toBe(
      true,
    );
  });

  it('las series de un equipo solo cuentan para él, aunque otro esté en una zona servida', () => {
    expect(pointInScope(point('living_room_ac', 'ducted_ac', 'living_room', 'power'), equipmentState, servedByAc)).toBe(
      true,
    );
    expect(
      pointInScope(point('kitchen_heater', 'heating_emitter', 'kitchen', 'power'), equipmentState, servedByAc),
    ).toBe(false);
  });

  it('con zone, solo la zona de la unidad', () => {
    expect(pointInScope(point('office_env', 'environment_sensor', 'office', 'co2'), co2, { zones: ['office'] })).toBe(
      true,
    );
    expect(pointInScope(point('kitchen_env', 'environment_sensor', 'kitchen', 'co2'), co2, { zones: ['office'] })).toBe(
      false,
    );
  });

  it('con building, o sin ámbito, cualquier zona del edificio', () => {
    expect(pointInScope(point('inverter', 'pv_inverter', 'garage', 'pv_power'), pv, { zones: ['office'] })).toBe(true);
    expect(pointInScope(point('kitchen_env', 'environment_sensor', 'kitchen', 'co2'), co2)).toBe(true);
  });

  it('acepta las alternativas de tipo y de métrica, y nada más', () => {
    expect(pointInScope(point('living_room_ac', 'ducted_ac', 'living_room', 'state'), start, servedByAc)).toBe(true);
    expect(pointInScope(point('kitchen_env', 'environment_sensor', 'kitchen', 'temperature'), start, servedByAc)).toBe(
      true,
    );
    expect(pointInScope(point('kitchen_env', 'environment_sensor', 'kitchen', 'humidity'), start, servedByAc)).toBe(
      false,
    );
    expect(pointInScope(point('kitchen_plug', 'circuit_meter', 'kitchen', 'power'), start, servedByAc)).toBe(false);
  });
});
