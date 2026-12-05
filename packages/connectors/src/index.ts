// Adaptadores por protocolo: datos nativos → lecturas canónicas (PLAN.md §8.3).
export * from './connector.ts';
export { z2mReadings, type Z2mTranslationInput } from './z2m.ts';
export { createMqttZ2mConnector } from './mqtt-z2m.ts';
export {
  blockWordsByAddress,
  modbusReadings,
  planReadBlocks,
  type ModbusTranslationInput,
  type ReadBlock,
} from './modbus.ts';
export { createModbusTcpConnector, type ModbusTcpOptions } from './modbus-tcp.ts';
export { httpReadings, type HttpTranslationInput } from './http.ts';
export { createHttpPollConnector, type HttpPollOptions } from './http-poll.ts';
export {
  fileImportReadings,
  parseExportSheet,
  readExportWorksheet,
  type ExportRowPayload,
  type ExportSkips,
  type ExportValue,
  type ExportWorksheet,
  type FileImportTranslationInput,
  type ParsedExport,
} from './file-import.ts';
export { localIpv4Addresses, onLocalNetwork, type LocalAddress } from './network.ts';
export { createConnectors, type CreatedConnectors, type SkippedInstallation } from './factory.ts';
