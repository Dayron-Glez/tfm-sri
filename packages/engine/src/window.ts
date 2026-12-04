// Inferencia de una ventana de días leída del collector: lo comparten la CLI
// (`sri infer`, `sri estimate`, `sri compare`) y la API. La configuración se
// junta una vez en `InferenceSetup`; cada ventana solo lee sus datos.
import { expectedSeries } from '@sri/collector';
import {
  loadCatalog,
  loadIngestSettings,
  loadMaps,
  loadProfile,
  loadScenarioDiary,
  loadThresholds,
  type Catalog,
  type DiaryEntry,
  type IngestSettings,
  type Maps,
  type Profile,
  type Thresholds,
  type Timestamp,
} from '@sri/shared';
import { classifyServices, type Applicability } from './applicability.ts';
import type { Dataset } from './dataset/dataset.ts';
import type { DataSource } from './datasource/datasource.ts';
import { loadDataset, seriesIntervals } from './datasource/load-dataset.ts';
import { inferLevels, type Inference } from './infer.ts';
import { RULES } from './rules/rules.ts';

/** La configuración que necesita la inferencia de cualquier ventana de un edificio. */
export interface InferenceSetup {
  profile: Profile;
  maps: Maps;
  thresholds: Thresholds;
  ingest: IngestSettings;
  diary: DiaryEntry[];
  applicability: Applicability;
}

export interface SetupConfig {
  catalog: Catalog;
  maps: Maps;
  thresholds: Thresholds;
  ingest: IngestSettings;
  diary: DiaryEntry[];
}

export function inferenceSetup(profile: Profile, config: SetupConfig): InferenceSetup {
  return {
    profile,
    maps: config.maps,
    thresholds: config.thresholds,
    ingest: config.ingest,
    diary: config.diary,
    applicability: classifyServices(profile, config.catalog, expectedSeries(profile, config.maps)),
  };
}

/** La configuración de `config/` y `docs/escenarios.csv`. */
export function loadSetupConfig(): SetupConfig {
  return {
    catalog: loadCatalog(),
    maps: loadMaps(),
    thresholds: loadThresholds(),
    ingest: loadIngestSettings(),
    diary: loadScenarioDiary(),
  };
}

export function loadInferenceSetup(building: string): InferenceSetup {
  return inferenceSetup(loadProfile(building), loadSetupConfig());
}

/** El dataset de una ventana [from, to) con las series que piden las reglas. */
export function loadWindowDataset(
  source: DataSource,
  setup: InferenceSetup,
  from: Timestamp,
  to: Timestamp,
): Promise<Dataset> {
  const { profile, maps, thresholds } = setup;
  return loadDataset(source, {
    building: profile.building,
    timeZone: profile.timezone,
    from,
    to,
    capabilities: RULES.flatMap((rule) => rule.requires),
    maxIntervalSeconds: seriesIntervals(profile, maps),
    thresholds: thresholds.dataset,
    ingest: setup.ingest,
    diary: setup.diary,
  });
}

/** Infiere los niveles de una ventana [from, to). */
export async function inferWindow(
  source: DataSource,
  setup: InferenceSetup,
  from: Timestamp,
  to: Timestamp,
): Promise<Inference> {
  const dataset = await loadWindowDataset(source, setup, from, to);
  return inferLevels(dataset, setup.applicability, setup.thresholds);
}
