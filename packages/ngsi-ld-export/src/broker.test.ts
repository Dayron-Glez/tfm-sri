// Integración con Orion-LD (perfil `fiware`). Se salta si el broker no responde,
// para no romper `pnpm test` sin el perfil (docs/interoperabilidad-ngsi-ld.md, apartado 5).
import { loadProfile, type Reading } from '@sri/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { brokerAvailable, upsertEntities } from './broker.ts';
import { loadExporterConfig, loadOwnContext } from './config.ts';
import { deviceId, deviceUpdates, staticEntities } from './entities.ts';

const { brokerUrl } = loadExporterConfig();
const available = await brokerAvailable(brokerUrl);
const context = loadOwnContext();
// Un edificio de prueba propio: nunca toca las entidades de la vivienda.
const profile = { ...loadProfile('sim-building-2'), building: 'ngsi-ld-test' };
const inverter = deviceId(profile.building, 'inverter');

const pvPower = (value: number, ts: string): Reading => ({
  ts,
  building: profile.building,
  zone: '*',
  installation: 'inverter',
  installationType: 'pv_inverter',
  metric: 'pv_power',
  value,
  unit: 'W',
  origin: 'simulated',
  quality: 'ok',
});

async function entity(id: string): Promise<Record<string, unknown>> {
  const response = await fetch(new URL(`/ngsi-ld/v1/entities/${encodeURIComponent(id)}`, brokerUrl), {
    headers: {
      Accept: 'application/json',
      Link: `<${'https://raw.githubusercontent.com/smart-data-models/dataModel.Device/master/context.jsonld'}>; rel="http://www.w3.org/ns/json-ld#context"; type="application/ld+json"`,
    },
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

afterAll(async () => {
  if (!available) return;
  const ids = staticEntities(profile, new Map(), context).map((item) => item.id);
  await fetch(new URL('/ngsi-ld/v1/entityOperations/delete', brokerUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(ids),
  });
});

describe.skipIf(!available)('exportación a Orion-LD', () => {
  it('acepta todas las entidades: zonas, relaciones con las zonas servidas y la estimación', async () => {
    // Un 207 con errores parciales hace fallar el envío: si alguna no entra, esto lanza.
    await upsertEntities(brokerUrl, staticEntities(profile, new Map(), context));
    const zone = await entity(`urn:ngsi-ld:Zone:${profile.building}:living_room`);
    expect(Object.entries(zone).find(([key]) => key.endsWith('refBuilding'))?.[1]).toMatchObject({
      type: 'Relationship',
      object: `urn:ngsi-ld:Building:${profile.building}`,
    });
  });

  it('crea un Device por instalación y actualiza su último valor sin duplicarlo', async () => {
    await upsertEntities(brokerUrl, staticEntities(profile, new Map([['inverter', ['pv_power']]]), context));
    await upsertEntities(brokerUrl, deviceUpdates([pvPower(900, '2026-12-05T10:00:00.000Z')], new Set(), context));
    await upsertEntities(brokerUrl, deviceUpdates([pvPower(1100, '2026-12-05T10:00:30.000Z')], new Set(), context));

    const device = await entity(inverter);
    expect(device['controlledAsset']).toMatchObject({ object: `urn:ngsi-ld:Building:${profile.building}` });
    const value = Object.entries(device).find(([key]) => key.endsWith('pv_power'))?.[1];
    expect(value).toMatchObject({ value: 1100, observedAt: '2026-12-05T10:00:30.000Z', unitCode: 'WTT' });
    // La actualización conserva los atributos del alta (options=update).
    expect(Object.keys(device).some((key) => key.endsWith('origin'))).toBe(true);
  });
});
