import type { BuildingDetail, InstallationView } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { floorGroups, missingDescription } from './building-view.ts';

const installation = (id: string, zone: string): InstallationView => ({
  id,
  type: 'environment_sensor',
  zone,
  serves: [],
  origin: 'measured',
  connected: true,
  declarative: false,
  metrics: [],
});

const detail: BuildingDetail = {
  id: 'casa',
  timezone: 'Europe/Madrid',
  zones: [
    { id: 'office', kind: 'interior', floor: 3, use: 'office' },
    { id: 'living_room', kind: 'interior', floor: 0, use: 'living' },
    { id: 'garden', kind: 'exterior', floor: null, use: null },
    { id: 'empty', kind: 'interior', floor: 0, use: 'other' },
  ],
  installations: [
    installation('living_env', 'living_room'),
    installation('living_light', 'living_room'),
    installation('office_env', 'office'),
    installation('inverter', '*'),
  ],
  domains: [],
  services: [],
  ruleServices: [],
  warnings: [],
};

describe('floorGroups', () => {
  it('agrupa por planta de abajo arriba, con lo de todo el edificio al final', () => {
    expect(floorGroups(detail).map((group) => group.label)).toEqual([
      'Planta baja',
      'Planta 3',
      'Sin planta (exterior o edificio)',
      'Todo el edificio',
    ]);
  });

  it('una fila por instalación, y una zona sin instalaciones sale una vez', () => {
    const [ground] = floorGroups(detail);
    expect(ground!.rows.map((row) => [row.zone.id, row.installation?.id])).toEqual([
      ['living_room', 'living_env'],
      ['living_room', 'living_light'],
      ['empty', undefined],
    ]);
  });
});

describe('missingDescription', () => {
  it('dice qué falta y dónde', () => {
    expect(
      missingDescription({
        unit: 'ducted_ac_f0',
        missing: [
          {
            metrics: ['temperature'],
            installationTypes: ['environment_sensor'],
            zones: ['kitchen', 'living_room'],
            count: 2,
          },
          { metrics: ['power', 'state'], installationTypes: ['ducted_ac'], zones: ['*'], count: 1 },
        ],
      }),
    ).toBe('temperature (environment_sensor) en kitchen y living_room + power o state (ducted_ac) en el edificio');
  });

  it('si basta con algunas zonas, lo dice', () => {
    expect(
      missingDescription({
        unit: 'x',
        missing: [{ metrics: ['co2'], installationTypes: ['environment_sensor'], zones: ['a', 'b', 'c'], count: 1 }],
      }),
    ).toBe('co2 (environment_sensor) en 1 de a, b, c');
  });
});
