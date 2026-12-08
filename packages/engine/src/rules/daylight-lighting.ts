// Regla de L-2, regulación de la luz artificial según la natural (PLAN §9.3).
// Solo distingue el 0 y el 3 (D-87): si la luz artificial baja casi lo mismo
// que sube la natural, se regula; si no depende de ella, no.
import { RULE_CAPABILITIES } from '../capabilities.ts';
import type { DatasetSeries } from '../dataset/dataset.ts';
import { daylightLightingKpis } from '../kpi/daylight-lighting.ts';
import { UNKNOWN_LEVEL, unjudgedEvidence, formatNumber, type Evidence, type ServiceRule } from './rule.ts';

/** La luz natural: la radiación y, solo si no la hay, la producción FV. */
function outdoorSeries(candidates: readonly DatasetSeries[]): DatasetSeries | undefined {
  return (
    candidates.find((series) => series.point.metric === 'solar_radiation') ??
    candidates.find((series) => series.point.metric === 'pv_power')
  );
}

export const daylightLightingRule: ServiceRule = {
  serviceId: 'L-2',
  requires: RULE_CAPABILITIES['L-2'],
  levels: [0, 3],
  evaluate(dataset, inputs, thresholds) {
    const { maxRegulationSlope, minLitHours } = thresholds.rules['L-2'];
    const [[illuminance] = [], outdoors = [], [occupancy] = []] = inputs;
    const outdoor = outdoorSeries(outdoors);
    const kpis =
      illuminance && outdoor
        ? daylightLightingKpis(dataset, { illuminance, outdoor, occupancy }, thresholds.kpi)
        : { litIntervals: 0, artificialSlope: null };
    const litHours = (kpis.litIntervals * dataset.stepMinutes) / 60;
    const lit: Evidence = {
      kpi: 'horas con luz artificial',
      kind: 'quantity',
      unit: 'h',
      value: litHours,
      explanation: `${formatNumber(litHours, 0)} h con luz artificial${occupancy ? ' y la zona ocupada' : ''}.`,
    };
    const slope = kpis.artificialSlope;
    if (litHours < minLitHours || slope === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(lit, minLitHours, {
            missing: `Hacen falta ${formatNumber(minLitHours, 0)} h.`,
            otherReason: 'La luz natural no cambia en esas horas: no hay respuesta de la artificial que medir.',
          }),
        ],
      };
    }

    const regulated = slope <= maxRegulationSlope;
    const response: Evidence = {
      kpi: 'lux artificiales por lux natural',
      kind: 'quantity',
      value: slope,
      explanation: regulated
        ? `La luz artificial baja ${formatNumber(-slope, 2)} lux por cada lux natural: se regula según la luz natural.`
        : `La luz artificial no baja con la natural (${formatNumber(slope, 2)} lux por lux): no se regula.`,
    };
    return { level: regulated ? 3 : 0, evidence: [lit, response] };
  },
  chosenSeries(inputs) {
    const [[illuminance] = [], outdoors = [], [occupancy] = []] = inputs;
    return [illuminance, outdoorSeries(outdoors), occupancy].filter((series) => series !== undefined);
  },
};
