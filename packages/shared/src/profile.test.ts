import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadMaps } from './maps.ts';
import {
  ProfileSchema,
  checkProfileMaps,
  durationToMilliseconds,
  isConnected,
  listProfileIds,
  loadProfile,
} from './profile.ts';

describe('listProfileIds', () => {
  it('da los perfiles de config/edificios, y cada uno se puede cargar', () => {
    const ids = listProfileIds();
    expect(ids).toContain('seville-house');
    for (const id of ids) expect(loadProfile(id).building).toBe(id);
  });

  it('solo cuenta los .yaml, que son los que loadProfile encuentra por id', () => {
    const directory = mkdtempSync(join(tmpdir(), 'perfiles-'));
    for (const name of ['b.yaml', 'a.yaml', 'c.yml', 'D.YAML', 'notas.txt']) writeFileSync(join(directory, name), '');
    expect(listProfileIds(directory)).toEqual(['a', 'b']);
  });
});

const base = {
  building: 'b',
  timezone: 'Europe/Madrid',
  location: { lat: 37, lon: -6 },
  zones: [
    { id: 'a', kind: 'interior' },
    { id: 'b', kind: 'interior' },
    { id: 'fuera', kind: 'exterior' },
  ],
};

const errors = (installations: unknown[]): string[] => {
  const result = ProfileSchema.safeParse({ ...base, installations });
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
};

describe('perfil: validación cruzada', () => {
  it('un equipo de climatización sin serves no valida (D-02)', () => {
    expect(errors([{ id: 'split', type: 'split_ac', zone: 'a', declarative: true }])).toEqual([
      expect.stringContaining('serves'),
    ]);
  });

  it('serves debe apuntar a zonas interiores que existen', () => {
    expect(errors([{ id: 'ac', type: 'ducted_ac', zone: 'a', serves: ['a', 'fuera', 'nada'] }])).toHaveLength(2);
  });

  it('la zona de la instalación debe existir (o ser «*»)', () => {
    expect(errors([{ id: 'x', type: 'circuit_meter', zone: 'nada', declarative: true }])).toHaveLength(1);
    expect(errors([{ id: 'x', type: 'circuit_meter', zone: '*', declarative: true }])).toEqual([]);
  });

  it('un dispositivo Zigbee2MQTT no puede estar en dos instalaciones', () => {
    const sameDevice = { connector: 'mqtt-z2m', source: { devices: [{ id: 'd1', model: 'SNZB-02D' }] } };
    const messages = errors([
      { id: 'x', type: 'environment_sensor', zone: 'a', ...sameDevice },
      { id: 'y', type: 'environment_sensor', zone: 'b', ...sameDevice },
    ]);
    expect(messages).toEqual([expect.stringContaining('d1')]);
  });

  it('presence corrige la presencia por código de servicio oficial, y vale {} por defecto (D-73)', () => {
    const installations = [{ id: 'x', type: 'circuit_meter', zone: 'a', declarative: true }];
    expect(ProfileSchema.parse({ ...base, installations }).presence).toEqual({});
    expect(ProfileSchema.parse({ ...base, installations, presence: { 'DE-1': true } }).presence).toEqual({
      'DE-1': true,
    });
    expect(ProfileSchema.safeParse({ ...base, installations, presence: { persianas: true } }).success).toBe(false);
  });

  it('fileBackup necesita un mapa de ficheros que exista (D-97)', () => {
    const inverter = {
      id: 'fv',
      type: 'pv_inverter',
      zone: '*',
      connector: 'modbus-tcp',
      source: { host: '127.0.0.1', port: 6607, unitId: 0, map: 'huawei-sun2000-l1', every: '30s' },
    };
    const withBackup = (map: string) =>
      ProfileSchema.parse({ ...base, installations: [{ ...inverter, fileBackup: { map } }] });
    expect(checkProfileMaps(withBackup('fusionsolar'), loadMaps())).toEqual([]);
    expect(checkProfileMaps(withBackup('no-existe'), loadMaps())).toEqual([
      expect.stringContaining('no hay mapa de ficheros «no-existe»'),
    ]);
  });

  it('name es opcional y no puede estar vacío (D-108)', () => {
    const parse = (name?: string) =>
      ProfileSchema.safeParse({
        ...base,
        installations: [{ id: 'x', type: 'circuit_meter', zone: 'a', declarative: true, name }],
      });
    expect(parse().success).toBe(true);
    expect(parse('Lavadora').data?.installations[0]?.name).toBe('Lavadora');
    expect(parse('').success).toBe(false);
    expect(parse('  ').success).toBe(false);
  });

  it('el nombre del edificio es opcional y no puede estar vacío (D-108)', () => {
    const installations = [{ id: 'x', type: 'circuit_meter', zone: 'a', declarative: true }];
    const parse = (name?: string) => ProfileSchema.safeParse({ ...base, name, installations });
    expect(parse().success).toBe(true);
    expect(parse('Vivienda de prueba').data?.name).toBe('Vivienda de prueba');
    expect(parse('').success).toBe(false);
    expect(parse('  ').success).toBe(false);
  });

  it('origin vale measured por defecto', () => {
    const profile = ProfileSchema.parse({
      ...base,
      installations: [{ id: 'x', type: 'circuit_meter', zone: 'a', declarative: true }],
    });
    expect(profile.installations[0]?.origin).toBe('measured');
  });
});

describe('config/edificios/seville-house.yaml', () => {
  const profile = loadProfile('seville-house');
  const find = (id: string) => profile.installations.find((installation) => installation.id === id);

  it('declara la presencia de lo que el tipo de instalación no distingue (D-73)', () => {
    expect(profile.presence).toEqual({ 'DE-1': true, 'DE-4': true, 'DHW-1d': true, 'EV-15': true });
  });

  it('valida y tiene todos sus mapas', () => {
    expect(profile.building).toBe('seville-house');
    expect(profile.name).toBe('Vivienda de Sevilla');
    expect(checkProfileMaps(profile, loadMaps())).toEqual([]);
  });

  it('la planta baja es virtual y la planta 3 es real (D-27, D-28)', () => {
    expect(find('living_room_environment')?.origin).toBe('simulated');
    expect(find('kitchen_environment')?.origin).toBe('simulated');
    expect(find('ducted_ac_f0')?.origin).toBe('simulated');
    expect(find('office_environment')?.origin).toBe('measured');
  });

  it('nombra las instalaciones que el tipo no distingue (D-108)', () => {
    expect(find('bathroom_f2_heater')?.name).toBe('Calefactor del baño');
    expect(find('washing_machine')?.name).toBe('Lavadora');
    expect(find('inverter')?.name).toBeUndefined();
  });

  it('salón y cocina los sirve el mismo equipo (para H-1a)', () => {
    expect(find('ducted_ac_f0')?.serves).toEqual(['living_room', 'kitchen']);
  });

  it('el inversor se lee por Modbus TCP', () => {
    const inverter = find('inverter');
    expect(inverter && isConnected(inverter) ? inverter.connector : null).toBe('modbus-tcp');
  });
});

describe('almacenamiento de electricidad (D-46)', () => {
  const hasBattery = (buildingId: string) =>
    loadProfile(buildingId).installations.some((installation) => installation.type === 'battery');

  it('la vivienda no declara ninguna batería, solo el inversor', () => {
    expect(hasBattery('seville-house')).toBe(false);
  });

  it('el edificio simulado 2 tiene una batería simulada con todos sus mapas', () => {
    const profile = loadProfile('sim-building-2');
    const battery = profile.installations.find((installation) => installation.type === 'battery');
    expect(battery?.origin).toBe('simulated');
    expect(checkProfileMaps(profile, loadMaps())).toEqual([]);
  });
});

describe('durationToMilliseconds', () => {
  it('convierte s, m y h', () => {
    expect(durationToMilliseconds('30s')).toBe(30_000);
    expect(durationToMilliseconds('15m')).toBe(900_000);
    expect(durationToMilliseconds('1h')).toBe(3_600_000);
  });
});
