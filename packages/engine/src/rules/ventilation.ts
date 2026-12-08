// Regla de V-1a, control del caudal de aire (PLAN §9.3). Solo distingue el 0 y
// el 3 (D-87): con ventilación según la calidad del aire, el CO₂ se queda bajo
// el límite y deja de subir en las ocupaciones largas; sin control o con
// caudal fijo, sigue subiendo.
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { ventilationKpis } from '../kpi/ventilation.ts';
import { UNKNOWN_LEVEL, unjudgedEvidence, formatCount, formatNumber, type Evidence, type ServiceRule } from './rule.ts';

export const ventilationRule: ServiceRule = {
  serviceId: 'V-1a',
  requires: RULE_CAPABILITIES['V-1a'],
  levels: [0, 3],
  evaluate(dataset, inputs, thresholds) {
    const { maxSlopePpmPerHour, minPeriods } = thresholds.rules['V-1a'];
    const { limitPpm, minOccupiedMinutes } = thresholds.kpi['V-1a'];
    const [[co2] = [], [occupancy] = []] = inputs;
    const kpis =
      co2 && occupancy
        ? ventilationKpis(dataset, { co2, occupancy }, thresholds.kpi)
        : { periods: 0, p95Ppm: null, occupiedSlopePpmPerHour: null };
    const periods: Evidence = {
      kpi: 'ocupaciones largas',
      kind: 'count',
      value: kpis.periods,
      explanation: `${formatCount(kpis.periods, 'ocupación', 'ocupaciones')} de al menos ${minOccupiedMinutes} min con el CO₂ medido.`,
    };
    const p95 = kpis.p95Ppm;
    const slope = kpis.occupiedSlopePpmPerHour;
    if (kpis.periods < minPeriods || p95 === null || slope === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(periods, minPeriods, {
            missing: `Hacen falta ${minPeriods}.`,
            otherReason: 'Falta el CO₂ en esas ocupaciones para ver si se estabiliza.',
          }),
        ],
      };
    }

    const bounded = p95 <= limitPpm;
    const steady = slope <= maxSlopePpmPerHour;
    const level = bounded && steady ? 3 : 0;
    const peak: Evidence = {
      kpi: 'percentil 95 del CO₂ con ocupación (ppm)',
      kind: 'quantity',
      unit: 'ppm',
      value: p95,
      explanation: `El 95 % del tiempo ocupado, el CO₂ está por debajo de ${formatNumber(p95, 0)} ppm (límite: ${limitPpm} ppm).`,
    };
    const trend: Evidence = {
      kpi: 'pendiente del CO₂ en ocupaciones largas (ppm/h)',
      kind: 'quantity',
      unit: 'ppm/h',
      value: slope,
      explanation: steady
        ? `En las ocupaciones largas, el CO₂ se estabiliza: sube ${formatNumber(slope, 0)} ppm/h (hasta ${maxSlopePpmPerHour}).`
        : `En las ocupaciones largas, el CO₂ sigue subiendo: ${formatNumber(slope, 0)} ppm/h, más de ${maxSlopePpmPerHour}.`,
    };
    return { level, evidence: [periods, peak, trend] };
  },
  chosenSeries(inputs) {
    const [[co2] = [], [occupancy] = []] = inputs;
    return [co2, occupancy].filter((series) => series !== undefined);
  },
};
