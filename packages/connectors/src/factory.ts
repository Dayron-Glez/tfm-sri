// Crea los adaptadores que necesita un perfil, uno por protocolo, con las
// instalaciones que lo usan. Añadir una instalación es configuración (PLAN §5.4).
import { isConnected, type ConnectorType, type IngestSettings, type Maps, type Profile } from '@sri/shared';
import type { Connector, ConnectorContext } from './connector.ts';
import { createHttpPollConnector } from './http-poll.ts';
import { createModbusTcpConnector } from './modbus-tcp.ts';
import { createMqttZ2mConnector } from './mqtt-z2m.ts';

export interface SkippedInstallation {
  installation: string;
  connector: ConnectorType;
  reason: string;
}

export interface CreatedConnectors {
  connectors: Connector[];
  skipped: SkippedInstallation[];
}

const NOT_IMPLEMENTED: Partial<Record<ConnectorType, string>> = {
  'file-import': 'file-import no lee en directo: sus exportaciones se importan con pnpm import-exports (D-97)',
  bacnet: 'BACnet solo tiene interfaz, sin implementación (PLAN §3.2)',
};

export function createConnectors(
  profile: Profile,
  maps: Maps,
  settings: IngestSettings,
  options: { mqttUrl: string; now?: () => Date },
): CreatedConnectors {
  const connected = profile.installations.filter(isConnected);
  const contextFor = (type: ConnectorType): ConnectorContext => ({
    profile,
    installations: connected.filter((installation) => installation.connector === type),
    maps,
    settings,
    ...(options.now ? { now: options.now } : {}),
  });
  const usedTypes = new Set(connected.map((installation) => installation.connector));

  const connectors: Connector[] = [];
  if (usedTypes.has('mqtt-z2m'))
    connectors.push(createMqttZ2mConnector(contextFor('mqtt-z2m'), { url: options.mqttUrl }));
  if (usedTypes.has('modbus-tcp')) connectors.push(createModbusTcpConnector(contextFor('modbus-tcp')));
  if (usedTypes.has('http-poll')) connectors.push(createHttpPollConnector(contextFor('http-poll')));

  const skipped = connected.flatMap((installation) => {
    const reason = NOT_IMPLEMENTED[installation.connector];
    return reason ? [{ installation: installation.id, connector: installation.connector, reason }] : [];
  });
  return { connectors, skipped };
}
