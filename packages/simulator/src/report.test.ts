import type { Reporting } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { shouldReport } from './report.ts';

const temperatureReporting: Reporting = {
  minIntervalSeconds: 5,
  maxIntervalSeconds: 3600,
  changeThreshold: { temperature: 0.2 },
};
const lastReport = { publishedAt: 0, values: { temperature: 21 } };
const exactHeartbeat = () => 0.5;

describe('shouldReport', () => {
  it('publica el primer mensaje', () => {
    expect(shouldReport(undefined, { temperature: 21 }, 0, temperatureReporting, exactHeartbeat)).toBe(true);
  });

  it('respeta el intervalo mínimo aunque haya cambio', () => {
    expect(shouldReport(lastReport, { temperature: 25 }, 4_000, temperatureReporting, exactHeartbeat)).toBe(false);
  });

  it('publica cuando el cambio llega al umbral, no antes', () => {
    expect(shouldReport(lastReport, { temperature: 21.1 }, 60_000, temperatureReporting, exactHeartbeat)).toBe(false);
    expect(shouldReport(lastReport, { temperature: 21.2 }, 60_000, temperatureReporting, exactHeartbeat)).toBe(true);
  });

  it('sin umbral, cualquier cambio cuenta (p. ej. la ventana)', () => {
    const contactReporting: Reporting = { minIntervalSeconds: 0, maxIntervalSeconds: 3600, changeThreshold: {} };
    const windowClosed = { publishedAt: 0, values: { contact: 1 } };
    expect(shouldReport(windowClosed, { contact: 0 }, 1, contactReporting, exactHeartbeat)).toBe(true);
    expect(shouldReport(windowClosed, { contact: 1 }, 1, contactReporting, exactHeartbeat)).toBe(false);
  });

  it('envía el latido al pasar el máximo sin cambios', () => {
    expect(shouldReport(lastReport, { temperature: 21 }, 3_599_000, temperatureReporting, exactHeartbeat)).toBe(false);
    expect(shouldReport(lastReport, { temperature: 21 }, 3_600_000, temperatureReporting, exactHeartbeat)).toBe(true);
  });

  it('el latido varía ±10 % con el aleatorio', () => {
    expect(shouldReport(lastReport, { temperature: 21 }, 3_300_000, temperatureReporting, () => 0)).toBe(true);
    expect(shouldReport(lastReport, { temperature: 21 }, 3_900_000, temperatureReporting, () => 0.999)).toBe(false);
  });
});
