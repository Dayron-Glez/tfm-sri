// Regla de E-4, optimización del autoconsumo (PLAN §9.3, D-79). Solo distingue
// el 0 y el 1 (D-72): si las cargas desplazables medidas empiezan casi siempre
// a la misma hora, se programan. Hacen falta las dos cosas, la parte de días a
// la hora habitual y una dispersión pequeña: con pocos ciclos, una de las dos
// puede salir bien por casualidad (D-88). El autoconsumo y el consumo en horas
// de sol describen el edificio, pero no deciden el nivel.
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { selfConsumptionKpis } from '../kpi/self-consumption.ts';
import {
  UNKNOWN_LEVEL,
  unjudgedEvidence,
  formatCount,
  formatNumber,
  formatPercent,
  type Evidence,
  type ServiceRule,
} from './rule.ts';

export const selfConsumptionRule: ServiceRule = {
  serviceId: 'E-4',
  requires: RULE_CAPABILITIES['E-4'],
  levels: [0, 1],
  evaluate(dataset, inputs, thresholds) {
    const { minOnScheduleShare, maxDispersionMinutes, minDays } = thresholds.rules['E-4'];
    const { toleranceMinutes } = thresholds.kpi['E-4'];
    const [[pv] = [], [grid] = [], , shiftable = []] = inputs;
    if (!pv || !grid || shiftable.length === 0) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          {
            kpi: 'cargas desplazables medidas',
            kind: 'count',
            value: shiftable.length,
            explanation:
              'No hay ninguna carga desplazable medida (lavadora, lavavajillas...) con la que ver si se programa.',
          },
        ],
      };
    }

    const kpis = selfConsumptionKpis(dataset, { pv, grid, shiftable }, thresholds.kpi);
    const days: Evidence = {
      kpi: 'días con ciclos de las cargas desplazables',
      kind: 'count',
      value: kpis.days,
      explanation: `Las cargas desplazables arrancan tras un reposo en ${formatCount(kpis.days, 'día', 'días')}.`,
    };
    const share = kpis.onScheduleShare;
    const dispersion = kpis.startDispersionMinutes;
    if (kpis.days < minDays || share === null || dispersion === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(days, minDays, {
            missing: `Hacen falta ${minDays} para ver si se programan.`,
            otherReason: 'No se puede medir la hora habitual de inicio.',
          }),
        ],
      };
    }

    const scheduled = share >= minOnScheduleShare && dispersion <= maxDispersionMinutes;
    const regularity: Evidence = {
      kpi: 'parte de los días a la hora habitual',
      kind: 'share',
      value: share,
      explanation: `${formatPercent(share)} de los días arranca a ± ${toleranceMinutes} min de la hora habitual (hace falta el ${formatPercent(minOnScheduleShare)}).`,
    };
    const spread: Evidence = {
      kpi: 'dispersión de la hora de inicio (min)',
      kind: 'quantity',
      unit: 'min',
      value: dispersion,
      explanation: scheduled
        ? `El inicio se aparta una mediana de ${formatNumber(dispersion, 0)} min de la hora habitual: las cargas se programan.`
        : `El inicio se aparta una mediana de ${formatNumber(dispersion, 0)} min de la hora habitual (hasta ${formatNumber(maxDispersionMinutes, 0)} min con el ${formatPercent(minOnScheduleShare)} de los días a su hora es un programa): no se programan.`,
    };
    const selfConsumption: Evidence = {
      kpi: 'tasa de autoconsumo',
      kind: 'share',
      value: kpis.selfConsumptionRate,
      explanation: `Se consume en el edificio el ${formatPercent(kpis.selfConsumptionRate ?? 0)} de la producción fotovoltaica.`,
    };
    return { level: scheduled ? 1 : 0, evidence: [days, regularity, spread, selfConsumption] };
  },
  chosenSeries(inputs) {
    // load_power no se lee: el autoconsumo sale de la producción y de la red.
    const [[pv] = [], [grid] = [], , shiftable = []] = inputs;
    return [pv, grid, ...shiftable].filter((series) => series !== undefined);
  },
};
