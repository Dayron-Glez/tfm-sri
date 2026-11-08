import { describe, expect, it } from 'vitest';
import { ReadingSchema, canonicalTopic, type Reading } from './model.ts';

const reading: Reading = {
  ts: '2026-11-08T10:00:00.000Z',
  building: 'vivienda-sevilla',
  zone: 'oficina',
  installation: 'oficina_ambiente',
  installationType: 'environment_sensor',
  metric: 'temperature',
  value: 21.4,
  unit: '°C',
  origin: 'measured',
};

describe('Reading', () => {
  it('acepta una lectura canónica', () => {
    expect(ReadingSchema.parse(reading)).toEqual(reading);
  });

  it('exige origin (D-28)', () => {
    const { origin: _omit, ...withoutOrigin } = reading;
    expect(ReadingSchema.safeParse(withoutOrigin).success).toBe(false);
  });

  it('rechaza una unidad que no es la canónica de la métrica', () => {
    expect(ReadingSchema.safeParse({ ...reading, unit: 'K' }).success).toBe(false);
  });

  it('rechaza marcas de tiempo que no son ISO UTC', () => {
    expect(ReadingSchema.safeParse({ ...reading, ts: '08/11/2026 10:00' }).success).toBe(false);
  });

  it('forma el topic canónico', () => {
    expect(canonicalTopic(reading)).toBe('sri/vivienda-sevilla/oficina/oficina_ambiente/temperature');
  });
});
