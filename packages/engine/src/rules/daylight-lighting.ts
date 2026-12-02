// Regla de L-2, regulación de la luz artificial según la natural (PLAN §9.3).
// Solo distingue el 0 y el 3 (D-87): si la luz artificial baja casi lo mismo
// que sube la natural, se regula; si no depende de ella, no.
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { daylightLightingKpis } from '../kpi/daylight-lighting.ts';
import { UNKNOWN_LEVEL, formatNumber, type Evidence, type ServiceRule } from './rule.ts';

export const daylightLightingRule: ServiceRule = {
  serviceId: 'L-2',
  requires: RULE_CAPABILITIES['L-2'],
  levels: [0, 3],
  evaluate(dataset, inputs, thresholds) {
    const { maxRegulationSlope, minLitHours } = thresholds.rules['L-2'];
    const [[illuminance] = [], outdoors = [], [occupancy] = []] = inputs;
    // La radiación es la luz natural; la producción FV, solo si no hay radiación.
    const outdoor =
      outdoors.find((series) => series.point.metric === 'solar_radiation') ??
      outdoors.find((series) => series.point.metric === 'pv_power');
    const kpis =
      illuminance && outdoor
        ? daylightLightingKpis(dataset, { illuminance, outdoor, occupancy }, thresholds.kpi)
        : { litIntervals: 0, artificialSlope: null };
    const litHours = (kpis.litIntervals * dataset.stepMinutes) / 60;
    const lit: Evidence = {
      kpi: 'horas con luz artificial',
      value: litHours,
      explanation: `${formatNumber(litHours, 0)} h con luz artificial${occupancy ? ' y la zona ocupada' : ''}.`,
    };
    const slope = kpis.artificialSlope;
    if (litHours < minLitHours || slope === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [{ ...lit, explanation: `${lit.explanation} Hacen falta ${formatNumber(minLitHours, 0)} h.` }],
      };
    }

    const regulated = slope <= maxRegulationSlope;
    const response: Evidence = {
      kpi: 'lux artificiales por lux natural',
      value: slope,
      explanation: regulated
        ? `La luz artificial baja ${formatNumber(-slope, 2)} lux por cada lux natural: se regula según la luz natural.`
        : `La luz artificial no baja con la natural (${formatNumber(slope, 2)} lux por lux): no se regula.`,
    };
    return { level: regulated ? 3 : 0, evidence: [lit, response] };
  },
};
