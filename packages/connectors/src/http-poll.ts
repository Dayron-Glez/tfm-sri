// Adaptador http-poll: consulta la URL del proveedor cada `every` (la primera
// vez, al arrancar). Una consulta fallida se cuenta y se reintenta en la siguiente.
import { durationToMilliseconds, httpUrl, type HttpMap } from '@sri/shared';
import {
  HealthTracker,
  type Connector,
  type ConnectorContext,
  type HttpPollInstallation,
  type ReadingSink,
} from './connector.ts';
import { httpReadings } from './http.ts';

interface Poller {
  installation: HttpPollInstallation;
  map: HttpMap;
  url: string;
  busy: boolean;
  timer?: ReturnType<typeof setInterval>;
}

export interface HttpPollOptions {
  /** Inyectable para las pruebas; por defecto, el `fetch` de Node. */
  fetch?: typeof fetch;
}

export function createHttpPollConnector(context: ConnectorContext, options: HttpPollOptions = {}): Connector {
  const now = context.now ?? (() => new Date());
  const fetchJson = options.fetch ?? fetch;
  const pollers: Poller[] = context.installations
    .filter((installation): installation is HttpPollInstallation => installation.connector === 'http-poll')
    .map((installation) => {
      const map = context.maps.httpById.get(installation.source.provider);
      if (!map) throw new Error(`${installation.id}: no hay mapa HTTP «${installation.source.provider}»`);
      return {
        installation,
        map,
        url: httpUrl(map, context.profile.location, installation.source.vars),
        busy: false,
      };
    });
  const health = new HealthTracker(
    'http-poll',
    pollers.map((poller) => poller.installation.id),
  );

  async function poll(poller: Poller, sink: ReadingSink): Promise<void> {
    if (poller.busy) return;
    poller.busy = true;
    try {
      const response = await fetchJson(poller.url, {
        signal: AbortSignal.timeout(context.settings.httpTimeoutSeconds * 1_000),
      });
      if (!response.ok) throw new Error(`${poller.map.id}: HTTP ${response.status}`);
      const body: unknown = await response.json();
      const receivedAt = now().toISOString();
      sink.raw({ receivedAt, connector: 'http-poll', source: poller.url, payload: body });
      const readings = httpReadings({
        building: context.profile.building,
        installation: poller.installation,
        map: poller.map,
        body,
        receivedAt,
      });
      for (const reading of readings) sink.reading(reading);
      health.recordReadings(readings.length, receivedAt);
      health.connected = true;
    } catch (error) {
      health.recordError(error);
      health.connected = false;
    } finally {
      poller.busy = false;
    }
  }

  return {
    type: 'http-poll',
    start: async (sink) => {
      for (const poller of pollers) {
        await poll(poller, sink);
        poller.timer = setInterval(
          () => void poll(poller, sink),
          durationToMilliseconds(poller.installation.source.every),
        );
      }
    },
    stop: async () => {
      for (const poller of pollers) clearInterval(poller.timer);
      health.connected = false;
    },
    health: () => health.snapshot(),
  };
}
