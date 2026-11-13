import { isConnected, loadIngestSettings, loadMaps, loadProfile, type Reading } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import type { HttpPollInstallation } from './connector.ts';
import { httpReadings } from './http.ts';
import { createHttpPollConnector } from './http-poll.ts';

const maps = loadMaps();
const profile = loadProfile('seville-house');
const weather = profile.installations
  .filter(isConnected)
  .find((installation): installation is HttpPollInstallation => installation.connector === 'http-poll')!;
const openMeteo = maps.httpById.get(weather.source.provider)!;

// Respuesta real de Open-Meteo del 08/11/2026 (anexo L).
const response = {
  latitude: 37.364082,
  longitude: -5.956622,
  current_units: { time: 'iso8601', interval: 'seconds', temperature_2m: '°C', shortwave_radiation: 'W/m²' },
  current: { time: '2026-11-08T17:30', interval: 900, temperature_2m: 22.8, shortwave_radiation: 0.0 },
};

describe('traducción HTTP (Open-Meteo)', () => {
  it('da temperatura y radiación en la zona exterior, con la hora de la API', () => {
    const readings = httpReadings({
      building: profile.building,
      installation: weather,
      map: openMeteo,
      body: response,
      receivedAt: '2026-11-08T17:41:12.000Z',
    });
    expect(readings).toEqual([
      expect.objectContaining({ metric: 'temperature', value: 22.8, unit: '°C', zone: 'exterior' }),
      expect.objectContaining({ metric: 'solar_radiation', value: 0, unit: 'W/m²', zone: 'exterior' }),
    ]);
    expect(readings.every((reading) => reading.ts === '2026-11-08T17:30:00.000Z')).toBe(true);
  });
});

describe('adaptador http-poll', () => {
  const context = { profile, installations: [weather], maps, settings: loadIngestSettings() };

  it('consulta la URL del perfil al arrancar y entrega las lecturas', async () => {
    const requestedUrls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      requestedUrls.push(String(input));
      return new Response(JSON.stringify(response), { status: 200 });
    };
    const connector = createHttpPollConnector(context, { fetch: fakeFetch });
    const readings: Reading[] = [];
    await connector.start({ reading: (reading) => readings.push(reading), raw: () => {} });
    await connector.stop();
    expect(requestedUrls[0]).toContain('latitude=37.39&longitude=-5.98');
    expect(readings).toHaveLength(2);
    expect(connector.health()).toMatchObject({ readings: 2, errors: 0 });
  });

  it('cuenta los errores HTTP sin caerse', async () => {
    const failingFetch: typeof fetch = async () => new Response('', { status: 503 });
    const connector = createHttpPollConnector(context, { fetch: failingFetch });
    await connector.start({ reading: () => {}, raw: () => {} });
    await connector.stop();
    expect(connector.health()).toMatchObject({ readings: 0, errors: 1, lastError: 'open-meteo: HTTP 503' });
  });
});
