// Adaptadores por protocolo: datos nativos → lecturas canónicas (PLAN.md §8.3).
export * from './connector.ts';
export { z2mReadings, type Z2mTranslationInput } from './z2m.ts';
export { createMqttZ2mConnector } from './mqtt-z2m.ts';
