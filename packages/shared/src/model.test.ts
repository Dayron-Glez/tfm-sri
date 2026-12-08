import { describe, expect, it } from 'vitest';
import {
  METRICS,
  METRIC_KIND,
  METRIC_UNITS,
  ReadingSchema,
  canonicalTopic,
  isStepActive,
  type MetricKind,
  type Reading,
} from './model.ts';

const reading: Reading = {
  ts: '2026-11-08T10:00:00.000Z',
  building: 'seville-house',
  zone: 'office',
  installation: 'office_environment',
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
    expect(canonicalTopic(reading)).toBe('sri/seville-house/office/office_environment/temperature');
  });
});

describe('METRIC_KIND (D-75)', () => {
  it('los contadores son los acumulados de METRIC_UNITS y los estados 0/1 se mantienen', () => {
    const byKind = (kind: MetricKind) => METRICS.filter((metric) => METRIC_KIND[metric] === kind);
    expect(byKind('counter')).toEqual(['energy', 'grid_import_energy', 'grid_export_energy']);
    for (const metric of byKind('counter')) expect(METRIC_UNITS[metric]).toBe('kWh');
    expect(byKind('step')).toEqual(expect.arrayContaining(['occupancy', 'contact', 'state', 'mode']));
  });
});

describe('isStepActive (D-104)', () => {
  it('un estado está activo con el valor 1', () => {
    expect(isStepActive('occupancy', 1)).toBe(true);
    expect(isStepActive('occupancy', 0)).toBe(false);
    expect(isStepActive('state', 1)).toBe(true);
  });

  it('la ventana está activa cuando está abierta: contact 0, porque 1 es cerrada', () => {
    expect(isStepActive('contact', 0)).toBe(true);
    expect(isStepActive('contact', 1)).toBe(false);
  });
});
