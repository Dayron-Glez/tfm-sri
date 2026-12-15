// Visor de la red NGSI-LD (#250, D-127): un sistema aparte que solo habla con el
// broker. Sirve la página en / y la red en JSON en /api/red.
//
//   BROKER_URL=http://127.0.0.1:1026 node packages/ngsi-ld-viewer/src/server.ts
import { createServer, type ServerResponse } from 'node:http';
import { readNetwork } from './broker.ts';
import { renderPage } from './render.ts';

const brokerUrl = process.env['BROKER_URL'] ?? 'http://127.0.0.1:1026';
// En el contenedor escucha en todas las interfaces; qué se publica fuera lo decide el Compose.
const host = process.env['HOST'] ?? '127.0.0.1';
const port = Number(process.env['PORT'] ?? '8090');
/** Cuántas horas de evolución dibuja el visor. */
const historyHours = Number(process.env['HISTORY_HOURS'] ?? '6');

function send(response: ServerResponse, status: number, contentType: string, body: string): void {
  response.writeHead(status, { 'content-type': `${contentType}; charset=utf-8`, 'cache-control': 'no-store' });
  response.end(body);
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

const server = createServer((request, response) => {
  const path = new URL(request.url ?? '/', 'http://visor').pathname;
  if (request.method !== 'GET') return send(response, 405, 'text/plain', 'Solo GET');
  if (path === '/api/red') {
    readNetwork(brokerUrl, historyHours).then(
      (network) => send(response, 200, 'application/json', JSON.stringify(network)),
      (error: unknown) => send(response, 502, 'application/json', JSON.stringify({ error: errorMessage(error) })),
    );
    return;
  }
  if (path === '/') {
    readNetwork(brokerUrl, historyHours).then(
      (network) => send(response, 200, 'text/html', renderPage({ network }, brokerUrl, new Date())),
      (error: unknown) =>
        send(response, 200, 'text/html', renderPage({ error: errorMessage(error) }, brokerUrl, new Date())),
    );
    return;
  }
  send(response, 404, 'text/plain', 'No existe esa página');
});

server.listen(port, host, () => console.log(`[visor] http://${host}:${port}, leyendo de ${brokerUrl}`));
process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
