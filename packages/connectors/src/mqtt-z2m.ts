// Adaptador mqtt-z2m: se suscribe a `zigbee2mqtt/<dispositivo>` de las
// instalaciones del perfil y traduce cada mensaje con el mapa de su modelo.
import mqtt, { type MqttClient } from 'mqtt';
import type { Z2mModelMap } from '@sri/shared';
import {
  HealthTracker,
  type Connector,
  type ConnectorContext,
  type ReadingSink,
  type Z2mInstallation,
} from './connector.ts';
import { z2mReadings } from './z2m.ts';

const BRIDGE_STATE_TOPIC = 'zigbee2mqtt/bridge/state';
/** Si el broker no responde al arrancar, `start` no espera más: el cliente sigue reintentando. */
const FIRST_CONNECTION_WAIT_MILLISECONDS = 10_000;

interface SubscribedDevice {
  installation: Z2mInstallation;
  map: Z2mModelMap;
}

export function createMqttZ2mConnector(context: ConnectorContext, options: { url: string }): Connector {
  const now = context.now ?? (() => new Date());
  const installations = context.installations.filter(
    (installation): installation is Z2mInstallation => installation.connector === 'mqtt-z2m',
  );
  const devicesByTopic = new Map<string, SubscribedDevice>();
  for (const installation of installations) {
    for (const device of installation.source.devices) {
      const map = context.maps.z2mByModel.get(device.model);
      if (!map) throw new Error(`${installation.id}/${device.id}: no hay mapa para el modelo «${device.model}»`);
      devicesByTopic.set(`zigbee2mqtt/${device.id}`, { installation, map });
    }
  }
  const health = new HealthTracker(
    'mqtt-z2m',
    installations.map((installation) => installation.id),
  );
  let bridgeState = 'desconocido';
  let client: MqttClient | undefined;

  function handleMessage(sink: ReadingSink, topic: string, message: Buffer, retained: boolean): void {
    // Un mensaje retenido es el último estado que guardó el broker, quizá de hace
    // horas: con la hora de llegada sería una medición inventada. El del puente
    // sí vale, porque solo dice si Zigbee2MQTT está en marcha.
    if (retained && topic !== BRIDGE_STATE_TOPIC) return;
    const receivedAt = now().toISOString();
    const text = message.toString();
    let payload: unknown = text;
    try {
      payload = JSON.parse(text);
    } catch {
      // Zigbee2MQTT antiguo publica el estado del puente como texto plano («online»).
    }
    sink.raw({ receivedAt, connector: 'mqtt-z2m', source: topic, payload });

    if (topic === BRIDGE_STATE_TOPIC) {
      const state = typeof payload === 'object' && payload !== null && 'state' in payload ? payload.state : payload;
      bridgeState = String(state);
      return;
    }
    const device = devicesByTopic.get(topic);
    if (!device) return;
    try {
      const readings = z2mReadings({
        building: context.profile.building,
        installation: device.installation,
        map: device.map,
        payload,
        receivedAt,
        linkqualitySuspectBelow: context.settings.linkqualitySuspectBelow,
      });
      for (const reading of readings) sink.reading(reading);
      health.recordReadings(readings.length, receivedAt);
    } catch (error) {
      health.recordError(error);
    }
  }

  return {
    type: 'mqtt-z2m',
    start: (sink) =>
      new Promise<void>((resolve) => {
        const topics = [...devicesByTopic.keys(), BRIDGE_STATE_TOPIC];
        client = mqtt.connect(options.url, { reconnectPeriod: 5_000 });
        const giveUpWaiting = setTimeout(resolve, FIRST_CONNECTION_WAIT_MILLISECONDS);
        client.on('connect', () => {
          health.connected = true;
          client?.subscribe(topics, (error) => {
            if (error) health.recordError(error);
            clearTimeout(giveUpWaiting);
            resolve();
          });
        });
        client.on('close', () => {
          health.connected = false;
        });
        client.on('error', (error) => health.recordError(error));
        client.on('message', (topic, message, packet) => handleMessage(sink, topic, message, packet.retain));
      }),
    stop: async () => {
      await client?.endAsync();
      health.connected = false;
    },
    health: () => health.snapshot(`puente de Zigbee2MQTT: ${bridgeState}`),
  };
}
