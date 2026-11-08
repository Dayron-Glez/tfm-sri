// Los sensores Zigbee no envían a intervalo fijo (PLAN §8.4): informan cuando
// una magnitud cambia lo suficiente y, si no cambia, como latido.
import type { Metric, Reporting } from '@sri/shared';
import type { Timestamp } from './clock.ts';

export interface LastReport {
  publishedAt: Timestamp;
  values: Partial<Record<Metric, number>>;
}

export function shouldReport(
  lastReport: LastReport | undefined,
  currentValues: Partial<Record<Metric, number>>,
  currentTime: Timestamp,
  reporting: Reporting,
  random: () => number,
): boolean {
  if (!lastReport) return true;
  const secondsSinceLastReport = (currentTime - lastReport.publishedAt) / 1000;
  if (secondsSinceLastReport < reporting.minIntervalSeconds) return false;

  for (const [metric, value] of Object.entries(currentValues) as [Metric, number][]) {
    const previousValue = lastReport.values[metric];
    if (previousValue === undefined) return true;
    const threshold = reporting.changeThreshold[metric];
    // El margen de 1e-9 absorbe el redondeo: 21,2 − 21 = 0,1999…
    const changed =
      threshold === undefined ? value !== previousValue : Math.abs(value - previousValue) >= threshold - 1e-9;
    if (changed) return true;
  }

  // ±10 % para que los dispositivos no envíen el latido todos a la vez.
  const heartbeatSeconds = reporting.maxIntervalSeconds * (0.9 + 0.2 * random());
  return secondsSinceLastReport >= heartbeatSeconds;
}
