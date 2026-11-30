// KPIs de DE-2, ventanas combinadas con la climatización (PLAN §9.3): si el
// equipo para al abrir una ventana de las zonas que sirve. Cuenta también que
// arranque con la ventana ya abierta: la apertura empieza a contar entonces.
import type { KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { overlap, type Interval } from '../dataset/resample.ts';
import { activeRuns, equipmentRuns, equipmentSeries } from './runs.ts';
import { median } from './stats.ts';

export interface WindowHeatingInput {
  /** `contact` de las ventanas de las zonas que sirve el equipo (1 = cerrada). */
  windows: readonly DatasetSeries[];
  /** Potencia o estado del equipo; si hay las dos, manda la potencia. */
  equipment: readonly DatasetSeries[];
}

export interface WindowHeatingKpis {
  /** Ventanas abiertas con el equipo en marcha y tiempo para reaccionar. */
  events: number;
  /** Parte de `events` en que el equipo para antes de `maxResponseMinutes`, con la ventana aún abierta. */
  stoppedShare: number | null;
  /** Mediana de lo que tarda en parar, cuando para con la ventana abierta. */
  medianResponseMinutes: number | null;
  /** Aperturas que no se pueden juzgar: un hueco o un corte de luz en medio. */
  discarded: number;
}

export function windowHeatingKpis(
  dataset: Dataset,
  input: WindowHeatingInput,
  settings: KpiThresholds,
): WindowHeatingKpis {
  const { minOpenSeconds, maxResponseMinutes } = settings['DE-2'];
  const equipment = equipmentSeries(input.equipment);
  const runs = equipment ? equipmentRuns(equipment, settings.equipment) : [];
  const touchesPowerCut = (interval: Interval) =>
    dataset.powerCuts.some((cut) => cut.from <= interval.to && cut.to >= interval.from);
  const responses: number[] = [];
  let events = 0;
  let discarded = 0;

  for (const window of input.windows) {
    const openings = activeRuns(window.samples, (value) => value < 0.5, 0, window.gaps);
    for (const open of openings) {
      for (const run of runs) {
        if (overlap(open, run) <= 0) continue;
        const from = Math.max(open.from, run.from);
        const stoppedWhileOpen = run.to < open.to;
        // Sin saber cuándo acabó lo que acaba primero, o si fue la luz, no se puede juzgar.
        const known = stoppedWhileOpen ? run.ended : open.ended;
        if (!known || touchesPowerCut({ from, to: Math.min(open.to, run.to) })) {
          discarded++;
        } else if (stoppedWhileOpen) {
          events++;
          responses.push(run.to - from);
        } else if (open.to - from >= minOpenSeconds * 1000) {
          events++;
        }
      }
    }
  }

  const inTime = responses.filter((response) => response <= maxResponseMinutes * 60_000).length;
  const medianResponse = median(responses);
  return {
    events,
    stoppedShare: events === 0 ? null : inTime / events,
    medianResponseMinutes: medianResponse === null ? null : medianResponse / 60_000,
    discarded,
  };
}
