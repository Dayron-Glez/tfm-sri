import { loadIngestSettings, loadMaps, loadProfile, ProfileSchema } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { createConnectors } from './factory.ts';
import { TEST_MQTT_URL } from './test-services.ts';

const maps = loadMaps();
const settings = loadIngestSettings();
const options = { mqttUrl: TEST_MQTT_URL };

describe('createConnectors', () => {
  it('la vivienda usa un adaptador por protocolo, sin instalaciones pendientes', () => {
    const { connectors, skipped } = createConnectors(loadProfile('seville-house'), maps, settings, options);
    expect(connectors.map((connector) => connector.type).sort()).toEqual(['http-poll', 'modbus-tcp', 'mqtt-z2m']);
    expect(skipped).toEqual([]);
  });

  it('las instalaciones de un protocolo sin implementar se informan, no se ignoran en silencio', () => {
    const profile = ProfileSchema.parse({
      building: 'b',
      timezone: 'Europe/Madrid',
      location: { lat: 37, lon: -6 },
      zones: [{ id: 'a', kind: 'interior' }],
      installations: [
        {
          id: 'fv',
          type: 'pv_inverter',
          zone: '*',
          connector: 'file-import',
          source: { format: 'fusionsolar', path: 'x.csv' },
        },
      ],
    });
    const { connectors, skipped } = createConnectors(profile, maps, settings, options);
    expect(connectors).toEqual([]);
    expect(skipped).toEqual([expect.objectContaining({ installation: 'fv', connector: 'file-import' })]);
  });
});
