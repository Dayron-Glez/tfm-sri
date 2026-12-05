import { ProfileSchema, loadMaps } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { expectedSeries, usableIntervalSeconds } from './series.ts';

const maps = loadMaps();
const profileWith = (fileBackup?: { map: string }) =>
  ProfileSchema.parse({
    building: 'b',
    timezone: 'Europe/Madrid',
    location: { lat: 37, lon: -6 },
    zones: [{ id: 'a', kind: 'interior' }],
    installations: [
      {
        id: 'inverter',
        type: 'pv_inverter',
        zone: '*',
        connector: 'modbus-tcp',
        source: { host: '127.0.0.1', port: 6607, unitId: 0, map: 'huawei-sun2000-l1', every: '30s' },
        ...(fileBackup ? { fileBackup } : {}),
      },
    ],
  });

describe('series con respaldo por ficheros (D-97)', () => {
  it('sin respaldo, una serie vale lo que su fuente en directo', () => {
    const [pv] = expectedSeries(profileWith(), maps).filter((series) => series.metric === 'pv_power');
    expect(pv?.backupIntervalSeconds).toBeUndefined();
    expect(usableIntervalSeconds(pv!)).toBe(30);
  });

  it('con respaldo, las métricas de la exportación admiten su paso, y la fuente en directo sigue en 30 s', () => {
    const series = expectedSeries(profileWith({ map: 'fusionsolar' }), maps);
    for (const metric of ['pv_power', 'grid_power', 'load_power', 'energy'] as const) {
      const item = series.find((candidate) => candidate.metric === metric);
      expect(item).toMatchObject({ maxIntervalSeconds: 30, backupIntervalSeconds: 300 });
      expect(usableIntervalSeconds(item!)).toBe(300);
    }
  });
});
