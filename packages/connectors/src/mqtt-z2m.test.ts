// Integración: el simulador publica en Mosquitto y el adaptador lo traduce.
// Se salta si no hay broker (pnpm infra:up).
import { loadIngestSettings, loadMaps, loadProfile, isConnected, type Reading } from '@sri/shared';
import { encodeZ2mPayload } from '@sri/simulator';
import mqtt from 'mqtt';
import { afterAll, describe, expect, it } from 'vitest';
import type { RawMessage } from './connector.ts';
import { createMqttZ2mConnector } from './mqtt-z2m.ts';
import { TEST_MQTT_URL, isMqttBrokerAvailable } from './test-services.ts';

const brokerAvailable = await isMqttBrokerAvailable();

describe.skipIf(!brokerAvailable)('adaptador mqtt-z2m con Mosquitto', () => {
  const profile = loadProfile('seville-house');
  const maps = loadMaps();
  const readings: Reading[] = [];
  const rawMessages: RawMessage[] = [];
  const connector = createMqttZ2mConnector(
    {
      profile,
      installations: profile.installations.filter(isConnected),
      maps,
      settings: loadIngestSettings(),
    },
    { url: TEST_MQTT_URL },
  );

  afterAll(() => connector.stop());

  it('traduce lo que publica el simulador, con el origin del perfil', async () => {
    await connector.start({ reading: (reading) => readings.push(reading), raw: (raw) => rawMessages.push(raw) });
    const publisher = await mqtt.connectAsync(TEST_MQTT_URL);
    const sensor = maps.z2mByModel.get('SNZB-02D')!;
    // living_room_environment es virtual: el origin tiene que llegar como simulated (D-28).
    const virtualSensor = maps.z2mByModel.get('HS3AQ-EFA')!;
    await publisher.publishAsync(
      'zigbee2mqtt/office_temp',
      JSON.stringify(encodeZ2mPayload(sensor, { temperature: 21.4, humidity: 52 }, 120)),
    );
    await publisher.publishAsync(
      'zigbee2mqtt/living_room_co2',
      JSON.stringify(encodeZ2mPayload(virtualSensor, { co2: 712, temperature: 21.6, humidity: 50 }, 120)),
    );
    await publisher.endAsync();
    await expect.poll(() => readings.length, { timeout: 5_000 }).toBeGreaterThanOrEqual(5);

    expect(readings).toContainEqual(
      expect.objectContaining({
        installation: 'office_environment',
        metric: 'temperature',
        value: 21.4,
        origin: 'measured',
      }),
    );
    expect(readings).toContainEqual(
      expect.objectContaining({
        installation: 'living_room_environment',
        metric: 'co2',
        value: 712,
        origin: 'simulated',
      }),
    );
    expect(rawMessages.some((raw) => raw.source === 'zigbee2mqtt/office_temp')).toBe(true);
    expect(connector.health()).toMatchObject({ connected: true, errors: 0 });
  });

  it('ignora el último estado retenido al suscribirse: no es una medición nueva', async () => {
    const publisher = await mqtt.connectAsync(TEST_MQTT_URL);
    const sensor = maps.z2mByModel.get('SNZB-02D')!;
    await publisher.publishAsync(
      'zigbee2mqtt/office_temp',
      JSON.stringify(encodeZ2mPayload(sensor, { temperature: 30.5, humidity: 40 }, 120)),
      // QoS 1 espera la confirmación del broker: así ya está guardado cuando el adaptador se suscribe.
      { retain: true, qos: 1 },
    );
    const lateReadings: Reading[] = [];
    const lateConnector = createMqttZ2mConnector(
      { profile, installations: profile.installations.filter(isConnected), maps, settings: loadIngestSettings() },
      { url: TEST_MQTT_URL },
    );
    try {
      await lateConnector.start({ reading: (reading) => lateReadings.push(reading), raw: () => {} });
      await new Promise((resolve) => setTimeout(resolve, 500));
      // Otros tests publican en vivo en el mismo broker: solo importa que no aparezca el valor retenido.
      expect(lateReadings).not.toContainEqual(expect.objectContaining({ metric: 'temperature', value: 30.5 }));
    } finally {
      await lateConnector.stop();
      await connector.stop();
      // Un mensaje vacío retenido borra el que se guardó.
      await publisher.publishAsync('zigbee2mqtt/office_temp', '', { retain: true });
      await publisher.endAsync();
    }
  });
});
