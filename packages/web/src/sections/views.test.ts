import type { DataStatusResponse } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import { seriesHealth } from './data-view.ts';
import { weekLabel } from './scenarios-view.ts';

const series = (overrides: Partial<DataStatusResponse['series'][number]>): DataStatusResponse['series'][number] => ({
  installation: 'inverter',
  metric: 'pv_power',
  origin: 'measured',
  connector: 'modbus-tcp',
  samples: 100,
  suspectSamples: 0,
  lastAt: '2026-12-04T10:00:00.000Z',
  gaps: 0,
  largestGapSeconds: null,
  externalGaps: 0,
  sourceState: 'reading',
  ...overrides,
});

describe('estado de una serie', () => {
  it('distingue sin datos, huecos inesperados, huecos ajenos y bien', () => {
    expect(seriesHealth(series({ samples: 0, gaps: 1 }))).toBe('empty');
    expect(seriesHealth(series({ gaps: 2 }))).toBe('gaps');
    expect(seriesHealth(series({ externalGaps: 1 }))).toBe('external');
    // Un corte de red largo sin ningún dato no es «sin datos»: tiene su causa.
    expect(seriesHealth(series({ samples: 0, externalGaps: 1 }))).toBe('external');
    expect(seriesHealth(series({}))).toBe('ok');
  });
});

describe('semana de un cambio', () => {
  it('«semana N» o «no»', () => {
    expect(weekLabel(2)).toBe('semana 2');
    expect(weekLabel(null)).toBe('no');
  });
});
