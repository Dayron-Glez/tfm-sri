// Regla de H-1a, control de la emisión de calor (PLAN §9.3). Solo distingue el 0
// y el 2 (D-86): si las zonas que sirve el mismo equipo se mantienen a
// temperaturas distintas, hay control por estancia. Un termostato central (1)
// no se separa de la falta de control con estos KPIs.
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { heatingEmissionKpis } from '../kpi/heating-emission.ts';
import { UNKNOWN_LEVEL, unjudgedEvidence, formatNumber, type Evidence, type ServiceRule } from './rule.ts';

export const heatingEmissionRule: ServiceRule = {
  serviceId: 'H-1a',
  requires: RULE_CAPABILITIES['H-1a'],
  levels: [0, 2],
  evaluate(dataset, inputs, thresholds) {
    const { roomControlDegrees, minUseHours } = thresholds.rules['H-1a'];
    const [zones = []] = inputs;
    const kpis = heatingEmissionKpis(dataset, { zones }, thresholds.kpi);
    const bestIntervals = Math.max(0, ...kpis.pairs.map((pair) => pair.intervals));
    const useHours = (bestIntervals * dataset.stepMinutes) / 60;
    const usage: Evidence = {
      kpi: 'horas de uso con dos zonas medidas',
      kind: 'quantity',
      unit: 'h',
      value: useHours,
      explanation: `${formatNumber(useHours, 0)} h de uso con al menos dos zonas medidas a la vez.`,
    };

    const difference = kpis.medianDifference;
    if (useHours < minUseHours || difference === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(usage, minUseHours, {
            missing: `Hacen falta ${formatNumber(minUseHours, 0)} h para comparar las zonas.`,
            otherReason: 'No se puede calcular la diferencia entre las zonas.',
          }),
        ],
      };
    }
    const roomControl = difference >= roomControlDegrees;
    const comparison: Evidence = {
      kpi: 'diferencia mediana entre zonas (°C)',
      kind: 'quantity',
      unit: '°C',
      value: difference,
      explanation: roomControl
        ? `Las zonas que sirve el equipo se mantienen a temperaturas distintas: la diferencia mediana es de ${formatNumber(difference)} °C (desde ${formatNumber(roomControlDegrees)} °C hay control por estancia).`
        : `Las zonas que sirve el equipo van a la par: la diferencia mediana es de ${formatNumber(difference)} °C, por debajo de ${formatNumber(roomControlDegrees)} °C. No hay control por estancia.`,
    };
    return { level: roomControl ? 2 : 0, evidence: [usage, comparison] };
  },
};
