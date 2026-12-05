import type { Reading } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { gapFillingReadings } from './file-import.ts';

const reading = (ts: string, metric: Reading['metric'] = 'pv_power'): Reading => ({
  ts,
  building: 'b',
  zone: '*',
  installation: 'inverter',
  installationType: 'pv_inverter',
  metric,
  value: 1,
  unit: metric === 'energy' ? 'kWh' : 'W',
  origin: 'measured',
  quality: 'ok',
});
const at = (time: string) => Date.parse(`2026-12-02T${time}Z`);

describe('gapFillingReadings (D-97)', () => {
  const limits = new Map([['pv_power', 45_000] as const, ['energy', 45_000] as const]);

  it('solo deja lo que cae en un hueco de la fuente en directo', () => {
    // Modbus cada 30 s hasta las 10:00:30 y desde las 10:20; FusionSolar cada 5 min.
    const stored = new Map([['pv_power' as const, [at('09:59:30'), at('10:00:00'), at('10:00:30'), at('10:20:00')]]]);
    const imported = ['10:00:00', '10:05:00', '10:10:00', '10:15:00', '10:20:00'].map((time) =>
      reading(`2026-12-02T${time}.000Z`),
    );
    expect(gapFillingReadings(imported, stored, limits).map((item) => item.ts.slice(11, 16))).toEqual([
      '10:05',
      '10:10',
      '10:15',
    ]);
  });

  it('una importación anterior ya ocupa su instante, y cada métrica mira su propia serie', () => {
    const stored = new Map([['pv_power' as const, [at('10:05:00')]]]);
    const imported = [reading('2026-12-02T10:05:00.000Z'), reading('2026-12-02T10:05:00.000Z', 'energy')];
    expect(gapFillingReadings(imported, stored, limits).map((item) => item.metric)).toEqual(['energy']);
  });
});

describe('gapFillingReadings con muchas lecturas', () => {
  it('un año de lecturas cada 5 min no desborda nada', () => {
    const start = Date.parse('2026-01-01T00:00:00Z');
    const year = Array.from({ length: 365 * 288 }, (_, index) =>
      reading(new Date(start + index * 300_000).toISOString()),
    );
    const stored = new Map([['pv_power' as const, [start]]]);
    expect(gapFillingReadings(year, stored, new Map([['pv_power', 45_000]]))).toHaveLength(year.length - 1);
  });
});
