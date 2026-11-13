import { loadMaps, mappedFields } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { encodeZ2mPayload } from './z2m.ts';

const maps = loadMaps();
const z2mMap = (model: string) => maps.z2mByModel.get(model)!;

describe('payload Zigbee2MQTT', () => {
  it('SNZB-02D: el formato nativo del sensor real', () => {
    expect(encodeZ2mPayload(z2mMap('SNZB-02D'), { temperature: 21.4321, humidity: 52.1 }, 120)).toEqual({
      temperature: 21.43,
      humidity: 52.1,
      battery: 100,
      temperature_calibration: 0,
      humidity_calibration: 0,
      temperature_units: 'celsius',
      comfort_temperature_min: 19,
      comfort_temperature_max: 27,
      comfort_humidity_min: 40,
      comfort_humidity_max: 60,
      linkquality: 120,
    });
  });

  it('S60ZBTPF: state como «ON»/«OFF»', () => {
    const plug = z2mMap('S60ZBTPF');
    expect(encodeZ2mPayload(plug, { state: 1, power: 850.2, energy: 12.4 }, 90)).toMatchObject({
      state: 'ON',
      power: 850.2,
    });
    expect(encodeZ2mPayload(plug, { state: 0, power: 0.4, energy: 12.4 }, 90)).toMatchObject({ state: 'OFF' });
  });

  it('SNZB-04P: contact true = cerrada (canónico 1)', () => {
    expect(encodeZ2mPayload(z2mMap('SNZB-04P'), { contact: 1 }, 100).contact).toBe(true);
    expect(encodeZ2mPayload(z2mMap('SNZB-04P'), { contact: 0 }, 100).contact).toBe(false);
  });

  it('Hue: el brillo canónico en % se publica en la escala nativa 0-254', () => {
    expect(encodeZ2mPayload(z2mMap('hue-white'), { state: 1, brightness: 100 }, 100).brightness).toBe(254);
  });

  it('cada mapa publica todos sus campos y linkquality', () => {
    for (const map of maps.z2mByModel.values()) {
      const values = Object.fromEntries(
        mappedFields(map).map((field) => [field.metric, field.kind === 'enum' ? Object.values(field.values)[0]! : 1]),
      );
      const payload = encodeZ2mPayload(map, values, 100);
      expect(Object.keys(payload).sort()).toEqual([...map.fields.map((field) => field.field), 'linkquality'].sort());
    }
  });
});
