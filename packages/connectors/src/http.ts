// Traducción HTTP: respuesta JSON → lecturas canónicas, con el mapa del
// proveedor (D-37). La hora es la que da la API; si no la da, la de recepción.
import { readHttpFields, type HttpMap, type Reading } from '@sri/shared';
import { canonicalReading, type HttpPollInstallation } from './connector.ts';

export interface HttpTranslationInput {
  building: string;
  installation: HttpPollInstallation;
  map: HttpMap;
  body: unknown;
  /** ISO UTC */
  receivedAt: string;
}

export function httpReadings(input: HttpTranslationInput): Reading[] {
  const { observedAt, values } = readHttpFields(input.map, input.body, input.installation.source.vars);
  return values.map(({ metric, value }) =>
    canonicalReading(input.building, input.installation, metric, value, observedAt ?? input.receivedAt),
  );
}
