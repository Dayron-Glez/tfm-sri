import type { Reading } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { pointKey } from './writer.ts';

const reading: Reading = {
  ts: '2026-11-21T10:00:00.000Z',
  building: 'seville-house',
  zone: 'living_room',
  installation: 'living_room_environment',
  installationType: 'environment_sensor',
  metric: 'temperature',
  value: 21,
  unit: '°C',
  origin: 'simulated',
};

describe('pointKey', () => {
  it('incluye el origin: virtual y real son series distintas (D-28)', () => {
    expect(pointKey(reading)).not.toBe(pointKey({ ...reading, origin: 'measured' }));
  });

  it('no depende del valor ni del instante', () => {
    expect(pointKey(reading)).toBe(pointKey({ ...reading, value: 5, ts: '2026-11-22T00:00:00.000Z' }));
  });
});
