import { describe, expect, it } from 'vitest';
import { IngestSettingsSchema, loadIngestSettings } from './ingest.ts';

describe('config/ingesta.yaml', () => {
  it('valida', () => {
    const settings = loadIngestSettings();
    expect(settings.linkqualitySuspectBelow).toBeGreaterThan(0);
    expect(settings.gapTolerance).toBeGreaterThanOrEqual(1);
  });

  it('rechaza una tolerancia de huecos menor que 1', () => {
    const settings = { ...loadIngestSettings(), gapTolerance: 0.5 };
    expect(IngestSettingsSchema.safeParse(settings).success).toBe(false);
  });
});
