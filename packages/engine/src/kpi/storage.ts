// KPIs de E-3, almacenamiento de electricidad (PLAN §9.3): si la batería carga
// con el excedente de la FV y descarga cuando no hay sol. Solo la tiene el
// edificio simulado 2 (D-46).
//
// Cada parte sale de la serie que la dice: de dónde viene la carga, de la red
// (si se importa mientras carga, la carga sale de la red); cuándo hay sol, de la
// FV. Con solo una de las dos, la otra parte es `null`.
import type { KpiThresholds } from '@sri/shared';
import type { Dataset, DatasetSeries } from '../dataset/dataset.ts';
import { intervalKwh, sunnyIntervals } from './solar.ts';

export interface StorageInput {
  /** `battery_power`: positivo al cargar. */
  battery: DatasetSeries;
  /** `pv_power`: dice cuándo hay sol. */
  pv?: DatasetSeries;
  /** `grid_power`: positivo al importar. */
  grid?: DatasetSeries;
}

export interface StorageKpis {
  chargedKwh: number;
  dischargedKwh: number;
  /** Parte de la carga que no sale de la red, con la red conocida: la del excedente de la FV. */
  surplusChargeShare: number | null;
  /** Parte de la descarga fuera de las horas de sol, con la FV conocida. */
  sunlessDischargeShare: number | null;
}

export function storageKpis(dataset: Dataset, input: StorageInput, settings: KpiThresholds): StorageKpis {
  const sunny = input.pv ? sunnyIntervals(dataset, input.pv, settings.solar.sunShare) : [];
  let chargedKwh = 0;
  let dischargedKwh = 0;
  let chargeWithGridKwh = 0;
  let surplusChargeKwh = 0;
  let dischargeWithSunKwh = 0;
  let sunlessDischargeKwh = 0;

  dataset.calendar.forEach((_, index) => {
    const batteryWatts = input.battery.buckets[index]?.value ?? null;
    if (batteryWatts === null) return;
    const charge = intervalKwh(dataset, Math.max(0, batteryWatts));
    const discharge = intervalKwh(dataset, Math.max(0, -batteryWatts));
    chargedKwh += charge;
    dischargedKwh += discharge;

    const gridWatts = input.grid?.buckets[index]?.value ?? null;
    if (gridWatts !== null) {
      chargeWithGridKwh += charge;
      surplusChargeKwh += Math.max(0, charge - intervalKwh(dataset, Math.max(0, gridWatts)));
    }
    const isSunny = sunny[index] ?? null;
    if (isSunny !== null) {
      dischargeWithSunKwh += discharge;
      if (!isSunny) sunlessDischargeKwh += discharge;
    }
  });

  return {
    chargedKwh,
    dischargedKwh,
    surplusChargeShare: chargeWithGridKwh > 0 ? surplusChargeKwh / chargeWithGridKwh : null,
    sunlessDischargeShare: dischargeWithSunKwh > 0 ? sunlessDischargeKwh / dischargeWithSunKwh : null,
  };
}
