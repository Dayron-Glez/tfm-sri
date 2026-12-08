// Regla de E-3, almacenamiento de electricidad (PLAN §9.3). Solo distingue el 1
// y el 3 (D-72): si la batería carga con el excedente de la FV y descarga
// cuando no hay sol, se gestiona según la producción (3); si no, solo existe
// (1). Cada parte necesita su serie (la red o la FV, D-79): decide con las que
// haya. Sin batería no se ejecuta: el servicio no está presente (D-46).
import { RULE_CAPABILITIES } from '../capabilities.ts';
import type { DatasetSeries } from '../dataset/dataset.ts';
import { storageKpis } from '../kpi/storage.ts';
import {
  UNKNOWN_LEVEL,
  unjudgedEvidence,
  formatNumber,
  formatPercent,
  type Evidence,
  type ServiceRule,
} from './rule.ts';

/** La producción FV y la red, la que haya de cada una (D-79). */
function productionSeries(production: readonly DatasetSeries[]) {
  return {
    pv: production.find((series) => series.point.metric === 'pv_power'),
    grid: production.find((series) => series.point.metric === 'grid_power'),
  };
}

export const storageRule: ServiceRule = {
  serviceId: 'E-3',
  requires: RULE_CAPABILITIES['E-3'],
  levels: [1, 3],
  evaluate(dataset, inputs, thresholds) {
    const { minSurplusChargeShare, minSunlessDischargeShare, minChargedKwh } = thresholds.rules['E-3'];
    const [, [battery] = [], production = []] = inputs;
    const { pv, grid } = productionSeries(production);
    const kpis = battery
      ? storageKpis(dataset, { battery, pv, grid }, thresholds.kpi)
      : { chargedKwh: 0, surplusChargeShare: null, sunlessDischargeShare: null };
    const charged: Evidence = {
      kpi: 'energía cargada (kWh)',
      kind: 'quantity',
      unit: 'kWh',
      value: kpis.chargedKwh,
      explanation: `La batería carga ${formatNumber(kpis.chargedKwh)} kWh.`,
    };
    const surplus = kpis.surplusChargeShare;
    const sunless = kpis.sunlessDischargeShare;
    if (kpis.chargedKwh < minChargedKwh || (surplus === null && sunless === null)) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(charged, minChargedKwh, {
            missing: `Hacen falta ${formatNumber(minChargedKwh)} kWh, con la red o la FV medidas.`,
            otherReason: 'Hace falta la red o la FV medidas para ver de dónde sale la carga y cuándo se descarga.',
          }),
        ],
      };
    }

    const evidence: Evidence[] = [charged];
    if (surplus !== null) {
      evidence.push({
        kpi: 'parte de la carga con excedente de la FV',
        kind: 'share',
        value: surplus,
        explanation: `El ${formatPercent(surplus)} de la carga sale del excedente de la FV (hace falta el ${formatPercent(minSurplusChargeShare)}).`,
      });
    }
    if (sunless !== null) {
      evidence.push({
        kpi: 'parte de la descarga sin sol',
        kind: 'share',
        value: sunless,
        explanation: `El ${formatPercent(sunless)} de la descarga es fuera de las horas de sol (hace falta el ${formatPercent(minSunlessDischargeShare)}).`,
      });
    }
    const managed =
      (surplus === null || surplus >= minSurplusChargeShare) &&
      (sunless === null || sunless >= minSunlessDischargeShare);
    return { level: managed ? 3 : 1, evidence };
  },
  chosenSeries(inputs) {
    // battery_soc no se lee: la carga y la descarga salen de la potencia.
    const [, [battery] = [], production = []] = inputs;
    const { pv, grid } = productionSeries(production);
    return [battery, pv, grid].filter((series) => series !== undefined);
  },
};
