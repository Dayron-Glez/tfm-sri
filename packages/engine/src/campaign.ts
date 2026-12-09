// La campaña frente al diario (D-93): infiere cada semana con su ventana
// acumulada y la compara con el diario de `setup` (en la API, el de la base,
// D-109). Lo comparten `sri compare` y la API.
import { localMidnight } from '@sri/shared';
import { campaignWeeks, compareWithDiary, type CampaignWeek, type Comparison, type WeekInference } from './compare.ts';
import type { DataSource } from './datasource/datasource.ts';
import { inferWindow, type InferenceSetup } from './window.ts';

export interface CampaignOptions {
  /** La base es de simulación (sri_sim): un backfill escribe también las semanas futuras. */
  simulation: boolean;
  /** ms; en una base real, las semanas que acaban después no se comparan. */
  now: number;
  /** Para avisar del progreso: cada semana tarda unos segundos. */
  onWeek?: (week: CampaignWeek) => void;
}

export interface CampaignComparison {
  comparison: Comparison;
  /** Semanas comparadas, en orden. */
  compared: CampaignWeek[];
  /** Semanas que aún no han acabado en una base real. */
  pending: CampaignWeek[];
}

export async function compareCampaign(
  source: DataSource,
  setup: InferenceSetup,
  options: CampaignOptions,
): Promise<CampaignComparison> {
  const { timezone } = setup.profile;
  const weeks = campaignWeeks(setup.diary, setup.profile.building);
  const compared = weeks.filter((week) => options.simulation || localMidnight(week.next, timezone) <= options.now);
  const pending = weeks.filter((week) => !compared.includes(week));
  const inferred: WeekInference[] = [];
  for (const week of compared) {
    options.onWeek?.(week);
    const from = localMidnight(week.windowFirst, timezone);
    const to = localMidnight(week.next, timezone);
    inferred.push({ week, inference: await inferWindow(source, setup, from, to) });
  }
  return {
    comparison: compareWithDiary(inferred, setup.diary, { simulation: options.simulation }),
    compared,
    pending,
  };
}
