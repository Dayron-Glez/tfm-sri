// Traducción de Zigbee2MQTT: JSON nativo de un dispositivo → lecturas canónicas,
// con el mapa de su modelo (D-37). Función pura: la usan el adaptador y el backfill.
import { mappedFields, type Reading, type Z2mModelMap } from '@sri/shared';
import { canonicalReading, type Z2mInstallation } from './connector.ts';

export interface Z2mTranslationInput {
  building: string;
  installation: Z2mInstallation;
  map: Z2mModelMap;
  payload: unknown;
  /** ISO UTC; Zigbee2MQTT no pone hora a los mensajes, así que es la de recepción. */
  receivedAt: string;
  linkqualitySuspectBelow: number;
}

/** Los campos que faltan o no tienen el tipo esperado se ignoran: quedan en `raw_messages`. */
export function z2mReadings(input: Z2mTranslationInput): Reading[] {
  const { payload } = input;
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return [];
  const fields = payload as Record<string, unknown>;
  const linkQuality = fields.linkquality;
  const quality = typeof linkQuality === 'number' && linkQuality < input.linkqualitySuspectBelow ? 'suspect' : 'ok';

  const readings: Reading[] = [];
  for (const field of mappedFields(input.map)) {
    const value = canonicalValue(field, fields[field.field]);
    if (value === undefined) continue;
    readings.push(canonicalReading(input.building, input.installation, field.metric, value, input.receivedAt, quality));
  }
  return readings;
}

function canonicalValue(field: ReturnType<typeof mappedFields>[number], nativeValue: unknown): number | undefined {
  switch (field.kind) {
    case 'number':
      return typeof nativeValue === 'number' && Number.isFinite(nativeValue) ? nativeValue * field.scale : undefined;
    case 'boolean':
      return typeof nativeValue === 'boolean' ? (nativeValue ? 1 : 0) : undefined;
    case 'enum':
      return typeof nativeValue === 'string' || typeof nativeValue === 'number'
        ? field.values[String(nativeValue)]
        : undefined;
  }
}
