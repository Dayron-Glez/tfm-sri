// KPIs de MC-3, gestión horaria de la climatización (PLAN §9.3): si el equipo
// arranca cada día a la misma hora. Solo salen agregados (cuántos días van a la
// hora habitual y cuánto se apartan), nunca la hora en sí: con el equipo
// encendido a mano, sería el horario de quien lo enciende.
import { localTime, type KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import type { Interval, Sample } from '../dataset/resample.ts';
import { activeRuns, equipmentRuns, equipmentSeries, type Run } from './runs.ts';
import { distancesToHabitual, scheduleRegularity } from './schedule.ts';

export interface HeatingScheduleInput {
  /** Potencia o estado del equipo; si hay las dos, manda la potencia. */
  equipment?: readonly DatasetSeries[];
  /** Sin serie del equipo: la temperatura de las zonas que sirve. */
  zones?: readonly DatasetSeries[];
  outdoor?: DatasetSeries;
}

export type StartSource = 'power' | 'state' | 'temperature';

export interface HeatingScheduleKpis {
  source: StartSource | null;
  starts: number;
  /** Días con algún arranque. */
  days: number;
  /** Parte de `days` que arranca a ± `toleranceMinutes` de la hora habitual. */
  onScheduleShare: number | null;
  /** Mediana, por día, de lo que se aparta de la hora habitual el arranque más cercano. */
  startDispersionMinutes: number | null;
  /** Arranques que no cuentan: tras un corte de luz (D-13) o sin saber cuánto reposó antes. */
  discarded: { afterPowerCut: number; unknownRest: number };
}

export function heatingScheduleKpis(
  dataset: Dataset,
  input: HeatingScheduleInput,
  settings: KpiThresholds,
): HeatingScheduleKpis {
  const { minOffMinutes, afterPowerCutMinutes, toleranceMinutes } = settings['MC-3'];
  const { source, runs } = startRuns(dataset, input, settings);
  const discarded = { afterPowerCut: 0, unknownRest: 0 };
  const startsByDay = new Map<string, number[]>();

  for (const run of runs) {
    const afterCut = dataset.powerCuts.some(
      (cut) => run.from >= cut.from && run.from <= cut.to + afterPowerCutMinutes * 60_000,
    );
    if (afterCut) {
      discarded.afterPowerCut++;
      continue;
    }
    if (run.restBeforeMs === null || run.restBeforeMs < minOffMinutes * 60_000) {
      // Tras otra marcha es la misma sesión; si no, no se vio el reposo entero.
      if (!run.restAfterRun) discarded.unknownRest++;
      continue;
    }
    const local = localTime(run.from, dataset.timeZone);
    startsByDay.set(local.date, [...(startsByDay.get(local.date) ?? []), local.minuteOfDay]);
  }

  const days = [...startsByDay.values()];
  return {
    source,
    starts: days.flat().length,
    ...scheduleRegularity(distancesToHabitual(days, toleranceMinutes), toleranceMinutes),
    discarded,
  };
}

function startRuns(
  dataset: Dataset,
  input: HeatingScheduleInput,
  settings: KpiThresholds,
): { source: StartSource | null; runs: readonly Run[] } {
  const equipment = equipmentSeries(input.equipment ?? []);
  if (equipment) {
    return {
      source: equipment.point.metric === 'power' ? 'power' : 'state',
      runs: equipmentRuns(equipment, settings.equipment),
    };
  }
  const zones = input.zones ?? [];
  if (zones.length === 0) return { source: null, runs: [] };
  return { source: 'temperature', runs: temperatureRiseRuns(dataset, zones, input.outdoor, settings) };
}

/**
 * Sin serie del equipo, está en marcha mientras la temperatura interior (media
 * de las zonas que sirve) sube al menos `degrees` en `minutes` por encima de lo
 * que sube la exterior: así no cuenta lo que calienta el sol.
 */
function temperatureRiseRuns(
  dataset: Dataset,
  zones: readonly DatasetSeries[],
  outdoor: DatasetSeries | undefined,
  settings: KpiThresholds,
): Run[] {
  const { degrees, minutes } = settings['MC-3'].temperatureRise;
  const steps = minutes / dataset.stepMinutes;
  const indoor = dataset.calendar.map((_, index) => {
    const values = zones.map((zone) => zone.buckets[index]?.value ?? null);
    return values.some((value) => value === null)
      ? null
      : values.reduce<number>((total, value) => total + (value ?? 0), 0) / values.length;
  });
  const outdoorRise = (index: number): number | null => {
    if (!outdoor) return 0;
    const before = outdoor.buckets[index]?.value ?? null;
    const after = outdoor.buckets[index + steps]?.value ?? null;
    return before === null || after === null ? null : after - before;
  };

  const heating = indoor.map(() => false);
  indoor.forEach((before, index) => {
    const after = indoor[index + steps] ?? null;
    const outside = outdoorRise(index);
    if (before === null || after === null || outside === null || after - before - outside < degrees) return;
    for (let step = index; step < index + steps; step++) heating[step] = true;
  });

  const samples: Sample[] = [];
  const gaps: Interval[] = [];
  dataset.calendar.forEach((slot, index) => {
    if (indoor[index] !== null) {
      samples.push({ ts: slot.start, value: heating[index] ? 1 : 0, quality: 'ok' });
      return;
    }
    const gap = gaps.at(-1);
    const end = slot.start + dataset.stepMinutes * 60_000;
    if (gap && gap.to === slot.start) gap.to = end;
    else gaps.push({ from: slot.start, to: end });
  });
  return activeRuns(samples, (value) => value >= 0.5, 0, gaps);
}
