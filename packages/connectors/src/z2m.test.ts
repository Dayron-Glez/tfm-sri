import { loadMaps, mappedFields, type Metric, type Z2mModelMap } from '@sri/shared';
import { encodeZ2mPayload } from '@sri/simulator';
import { describe, expect, it } from 'vitest';
import type { Z2mInstallation } from './connector.ts';
import { z2mReadings } from './z2m.ts';

const maps = loadMaps();
const receivedAt = '2026-11-21T10:00:00.000Z';

const installationFor = (model: string): Z2mInstallation => ({
  id: 'prueba',
  type: 'environment_sensor',
  zone: 'oficina',
  origin: 'measured',
  connector: 'mqtt-z2m',
  source: { devices: [{ id: 'dispositivo', model }] },
});

const translate = (map: Z2mModelMap, payload: unknown, linkqualitySuspectBelow = 30) =>
  z2mReadings({
    building: 'vivienda-sevilla',
    installation: installationFor(map.model),
    map,
    payload,
    receivedAt,
    linkqualitySuspectBelow,
  });

/** Un valor canónico válido para cada métrica del mapa. */
function sampleValues(map: Z2mModelMap): Partial<Record<Metric, number>> {
  const values: Partial<Record<Metric, number>> = {};
  for (const field of mappedFields(map)) {
    if (field.kind === 'number') values[field.metric] = 42.5;
    if (field.kind === 'boolean') values[field.metric] = 1;
    if (field.kind === 'enum') values[field.metric] = Object.values(field.values)[0] ?? 0;
  }
  return values;
}

describe('traducción de Zigbee2MQTT', () => {
  it.each([...maps.z2mByModel.keys()])('%s: el adaptador recupera lo que publica el simulador', (model) => {
    const map = maps.z2mByModel.get(model)!;
    const values = sampleValues(map);
    const readings = translate(map, encodeZ2mPayload(map, values, 120));
    expect(readings.map((reading) => reading.metric).sort()).toEqual(Object.keys(values).sort());
    for (const reading of readings) {
      expect(reading.value).toBeCloseTo(values[reading.metric] ?? Number.NaN, 0);
      expect(reading).toMatchObject({ ts: receivedAt, origin: 'measured', quality: 'ok', zone: 'oficina' });
    }
  });

  it('el estado ON/OFF del enchufe pasa a 1/0', () => {
    const plug = maps.z2mByModel.get('S60ZBTPF')!;
    const readings = translate(plug, { state: 'OFF', power: 0.3, energy: 1.2, voltage: 231 });
    expect(readings.find((reading) => reading.metric === 'state')?.value).toBe(0);
    expect(readings.find((reading) => reading.metric === 'power')?.value).toBe(0.3);
  });

  it('contact: true (cerrada) pasa a 1, como el convenio canónico', () => {
    const contact = maps.z2mByModel.get('SNZB-04P')!;
    expect(translate(contact, { contact: true, battery: 100 })[0]?.value).toBe(1);
  });

  it('marca suspect con un linkquality bajo (D-13)', () => {
    const sensor = maps.z2mByModel.get('SNZB-02D')!;
    const readings = translate(sensor, { temperature: 21.4, humidity: 52, linkquality: 12 });
    expect(readings.every((reading) => reading.quality === 'suspect')).toBe(true);
  });

  it('ignora campos que faltan o con el tipo equivocado, y lo que no es un objeto', () => {
    const plug = maps.z2mByModel.get('S60ZBTPF')!;
    expect(translate(plug, { state: 'TOGGLE', power: 'mucho' })).toEqual([]);
    expect(translate(plug, 'online')).toEqual([]);
    expect(translate(plug, null)).toEqual([]);
  });
});
