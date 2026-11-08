import type { Metric, Z2mModelMap } from '@sri/shared';
import type { Timestamp } from './clock.ts';
import { shouldReport, type LastReport } from './report.ts';

export type NativePayload = Record<string, number | string | boolean>;
type MetricValues = Partial<Record<Metric, number>>;

/** Canónico → JSON nativo de Zigbee2MQTT, con el mapa del modelo. */
export function encodeZ2mPayload(map: Z2mModelMap, values: MetricValues, linkQuality: number): NativePayload {
  const payload: NativePayload = {};
  for (const field of map.fields) {
    if (field.metric === null) {
      payload[field.field] = field.example;
      continue;
    }
    const value = values[field.metric];
    if (value === undefined) {
      throw new Error(`${map.model}: el simulador no da «${field.metric}» para el campo «${field.field}»`);
    }
    switch (field.kind) {
      case 'number':
        payload[field.field] = roundTo(value / field.scale, 2);
        break;
      case 'boolean':
        payload[field.field] = value >= 0.5;
        break;
      case 'enum': {
        const nativeValue = Object.entries(field.values).find(([, canonical]) => canonical === Math.round(value))?.[0];
        if (nativeValue === undefined)
          throw new Error(`${map.model}: ${value} no tiene valor nativo en «${field.field}»`);
        payload[field.field] = nativeValue;
        break;
      }
    }
  }
  payload.linkquality = Math.round(linkQuality);
  return payload;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export interface SimulatedDevice {
  /** friendly_name: se publica en zigbee2mqtt/<id> */
  id: string;
  installationId: string;
  map: Z2mModelMap;
  lastReport?: LastReport;
  linkQuality: number;
}

export interface OutgoingMessage {
  topic: string;
  payload: NativePayload;
}

/** Mensajes que toca publicar ahora; actualiza `lastReport` de los dispositivos que publican. */
export function messagesDue(
  devices: SimulatedDevice[],
  valueOf: (installationId: string, metric: Metric) => number | undefined,
  currentTime: Timestamp,
  random: () => number,
): OutgoingMessage[] {
  const messages: OutgoingMessage[] = [];
  for (const device of devices) {
    const values: MetricValues = {};
    for (const field of device.map.fields) {
      if (field.metric === null) continue;
      const value = valueOf(device.installationId, field.metric);
      if (value !== undefined) values[field.metric] = value;
    }
    if (!shouldReport(device.lastReport, values, currentTime, device.map.reporting, random)) continue;
    device.linkQuality = Math.min(255, Math.max(20, device.linkQuality + (random() - 0.5) * 20));
    messages.push({
      topic: `zigbee2mqtt/${device.id}`,
      payload: encodeZ2mPayload(device.map, values, device.linkQuality),
    });
    device.lastReport = { publishedAt: currentTime, values };
  }
  return messages;
}
