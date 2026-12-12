import type { BuildingDetail } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { placeName, placeNames } from './places.ts';

const installation = (
  id: string,
  type: BuildingDetail['installations'][number]['type'],
  zone: string,
  name: string | null = null,
) => ({
  id,
  name,
  type,
  zone,
  serves: [],
  origin: 'measured' as const,
  connected: true,
  declarative: false,
  fileBackup: false,
  metrics: [],
});

const detail: Pick<BuildingDetail, 'zones' | 'installations'> = {
  zones: [
    { id: 'living_room', kind: 'interior', floor: 0, use: 'living' },
    { id: 'bedroom_f2', kind: 'interior', floor: 2, use: 'bedroom' },
    { id: 'bathroom_f2', kind: 'interior', floor: 2, use: 'bathroom' },
    { id: 'bedroom_f3', kind: 'interior', floor: 3, use: 'bedroom' },
    { id: 'attic', kind: 'interior', floor: null, use: null },
    { id: 'exterior', kind: 'exterior', floor: null, use: null },
  ],
  installations: [
    installation('heater', 'heating_emitter', 'bedroom_f2'),
    installation('bathroom_heater', 'heating_emitter', 'bathroom_f2', 'Calefactor del baño'),
    installation('inverter', 'pv_inverter', '*'),
    installation('lamp_a', 'lighting_circuit', 'living_room'),
    installation('lamp_b', 'lighting_circuit', 'living_room'),
  ],
};

describe('nombres de los lugares', () => {
  const places = placeNames(detail);
  const label = (id: string) => placeName(places, id).label;

  it('las zonas, por su uso y su planta', () => {
    expect(label('living_room')).toBe('Salón · planta baja');
    expect(label('bedroom_f3')).toBe('Dormitorio · planta 3');
  });

  it('sin uso ni planta, el id; el exterior, por su nombre', () => {
    expect(label('attic')).toBe('attic');
    expect(label('exterior')).toBe('Exterior');
  });

  it('las instalaciones sin nombre en el perfil, por su tipo y dónde están', () => {
    expect(label('heater')).toBe('Emisor de calor · Dormitorio, planta 2');
    expect(label('inverter')).toBe('Inversor fotovoltaico · edificio');
  });

  it('las instalaciones con nombre en el perfil, por ese nombre y dónde están (D-108)', () => {
    expect(label('bathroom_heater')).toBe('Calefactor del baño · Baño, planta 2');
    expect(placeName(places, 'bathroom_heater').icon).toBe('heating_emitter');
  });

  it('el icono, por el uso de la zona o el tipo de la instalación', () => {
    const icon = (id: string) => placeName(places, id).icon;
    expect(icon('living_room')).toBe('living');
    expect(icon('attic')).toBe('room');
    expect(icon('exterior')).toBe('exterior');
    expect(icon('heater')).toBe('heating_emitter');
  });

  it('el edificio entero', () => {
    expect(placeName(places, '*')).toEqual({ label: 'Todo el edificio', kind: 'building', icon: 'building' });
  });

  it('dos lugares que se llamarían igual llevan su id', () => {
    expect(label('lamp_a')).toBe('Iluminación · Salón, planta baja (lamp_a)');
    expect(label('lamp_b')).toBe('Iluminación · Salón, planta baja (lamp_b)');
  });

  it('un lugar que el perfil no tiene sale con su id', () => {
    expect(placeName(places, 'garaje')).toEqual({ label: 'garaje', kind: 'unknown', icon: 'unknown' });
  });
});
