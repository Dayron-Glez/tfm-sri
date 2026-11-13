// Para las pruebas de integración: ¿hay un broker MQTT en marcha? Si no, se
// saltan en lugar de fallar (en la CI, el compose los levanta).
import mqtt from 'mqtt';

// El broker de pruebas, nunca el de la vivienda (MQTT_URL): con la ingesta en
// marcha, lo que se publicara allí acabaría en sri_real (D-66).
export const TEST_MQTT_URL = process.env.MQTT_TEST_URL ?? 'mqtt://localhost:1884';

export async function isMqttBrokerAvailable(url: string = TEST_MQTT_URL): Promise<boolean> {
  try {
    const client = await mqtt.connectAsync(url, { connectTimeout: 2_000, reconnectPeriod: 0 });
    await client.endAsync();
    return true;
  } catch {
    return false;
  }
}
