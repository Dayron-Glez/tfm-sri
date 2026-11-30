// KPIs de E-4, optimización del autoconsumo (PLAN §9.3, D-79): cuánta FV se
// consume en el propio edificio y si las cargas desplazables medidas (lavadora,
// lavavajillas...) van a las horas de sol y se programan a una hora fija, que es
// lo que pide el nivel 1. Las evidencias son agregadas: nunca a qué hora se usan.
//
// Sale de la potencia de cada intervalo y nunca de `load_power` ni de los
// contadores: así una lectura no válida del inversor solo estropea su
// intervalo, en lugar de un día entero de energía (D-79).
import { localTime, type KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { activeRuns } from './runs.ts';
import { distancesToHabitual, scheduleRegularity, type ScheduleRegularity } from './schedule.ts';
import { intervalKwh, sunnyIntervals } from './solar.ts';

export interface SelfConsumptionInput {
  /** `pv_power` del inversor. */
  pv: DatasetSeries;
  /** `grid_power`: positivo al importar. */
  grid: DatasetSeries;
  /** `power` de los circuitos de las cargas desplazables, si los hay. */
  shiftable?: readonly DatasetSeries[];
}

export interface SelfConsumptionKpis extends ScheduleRegularity {
  /** Producción FV con la red conocida, en kWh. */
  pvKwh: number;
  /** Parte de esa producción que se consume en el edificio en lugar de exportarse. */
  selfConsumptionRate: number | null;
  /** Consumo de las cargas desplazables con la FV conocida, en kWh. */
  shiftableKwh: number;
  /** Parte de ese consumo en horas de sol. */
  shiftableSolarShare: number | null;
  /** Ciclos de las cargas desplazables que empiezan tras un reposo completo. */
  cycles: number;
  /** Ciclos que no cuentan: no se sabe cuánto reposó la carga antes (sigue a un hueco). */
  discarded: { unknownRest: number };
}

export function selfConsumptionKpis(
  dataset: Dataset,
  input: SelfConsumptionInput,
  settings: KpiThresholds,
): SelfConsumptionKpis {
  const { onWatts, cycleGapMinutes, toleranceMinutes } = settings['E-4'];
  const shiftable = input.shiftable ?? [];

  let producedKwh = 0;
  let selfConsumedKwh = 0;
  dataset.calendar.forEach((_, index) => {
    const pvWatts = input.pv.buckets[index]?.value ?? null;
    const gridWatts = input.grid.buckets[index]?.value ?? null;
    if (pvWatts === null || gridWatts === null) return;
    // La FV y la red se leen en instantes distintos (D-71): se acota para que
    // un intervalo incoherente no dé más autoconsumo que producción.
    const produced = Math.max(0, pvWatts);
    const exported = Math.max(0, -gridWatts);
    producedKwh += intervalKwh(dataset, produced);
    selfConsumedKwh += intervalKwh(dataset, Math.max(0, produced - exported));
  });

  const sunny = sunnyIntervals(dataset, input.pv, settings.solar.sunShare);
  let shiftableKwh = 0;
  let solarKwh = 0;
  for (const circuit of shiftable) {
    circuit.buckets.forEach((bucket, index) => {
      const isSunny = sunny[index] ?? null;
      if (bucket.value === null || isSunny === null) return;
      const energy = intervalKwh(dataset, Math.max(0, bucket.value));
      shiftableKwh += energy;
      if (isSunny) solarKwh += energy;
    });
  }

  const cycleGapMs = cycleGapMinutes * 60_000;
  const discarded = { unknownRest: 0 };
  let cycles = 0;
  const distances = shiftable.flatMap((circuit) => {
    const startsByDay = new Map<string, number[]>();
    for (const run of activeRuns(circuit.samples, (watts) => watts > onWatts, cycleGapMs, circuit.gaps)) {
      if (run.restBeforeMs === null || run.restBeforeMs < cycleGapMs) {
        // Tras otro ciclo, ya va dentro de él; si no, no se vio el reposo entero.
        if (!run.restAfterRun) discarded.unknownRest++;
        continue;
      }
      cycles++;
      const local = localTime(run.from, dataset.timeZone);
      startsByDay.set(local.date, [...(startsByDay.get(local.date) ?? []), local.minuteOfDay]);
    }
    // Cada carga, con su propia hora habitual.
    return distancesToHabitual([...startsByDay.values()], toleranceMinutes);
  });

  return {
    pvKwh: producedKwh,
    selfConsumptionRate: producedKwh > 0 ? selfConsumedKwh / producedKwh : null,
    shiftableKwh,
    shiftableSolarShare: shiftableKwh > 0 ? solarKwh / shiftableKwh : null,
    cycles,
    ...scheduleRegularity(distances, toleranceMinutes),
    discarded,
  };
}
