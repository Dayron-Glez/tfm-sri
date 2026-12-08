// Regla de MC-3, gestión horaria de la climatización (PLAN §9.3): si el equipo
// arranca cada día a la misma hora, sigue un horario (1); si no, se enciende a
// mano (0). Solo decide con la potencia o el estado del equipo: los arranques
// que salen de las subidas de temperatura no separan un programa de un uso
// manual (D-86).
import { isHvac } from '@sri/shared';
import { RULE_CAPABILITIES } from '../capabilities.ts';
import type { DatasetSeries } from '../dataset/dataset.ts';
import { heatingScheduleKpis } from '../kpi/heating-schedule.ts';
import { equipmentSeries } from '../kpi/runs.ts';
import {
  UNKNOWN_LEVEL,
  unjudgedEvidence,
  formatCount,
  formatNumber,
  formatPercent,
  type Evidence,
  type ServiceRule,
} from './rule.ts';

/** Solo las series del propio equipo: la temperatura de las zonas no decide (D-86). */
const equipmentOnly = (candidates: readonly DatasetSeries[]) =>
  candidates.filter((series) => isHvac(series.point.installationType));

export const heatingScheduleRule: ServiceRule = {
  serviceId: 'MC-3',
  requires: RULE_CAPABILITIES['MC-3'],
  levels: [0, 1],
  evaluate(dataset, inputs, thresholds) {
    const { maxDispersionMinutes, minDays } = thresholds.rules['MC-3'];
    const [candidates = []] = inputs;
    const equipment = equipmentOnly(candidates);
    if (equipment.length === 0) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          {
            kpi: 'serie del equipo',
            kind: 'count',
            value: null,
            explanation:
              'No hay potencia ni estado del equipo. Los arranques que se deducen de la temperatura no distinguen un horario del encendido a mano.',
          },
        ],
      };
    }

    const kpis = heatingScheduleKpis(dataset, { equipment }, thresholds.kpi);
    const days: Evidence = {
      kpi: 'días con arranques',
      kind: 'count',
      value: kpis.days,
      explanation: `El equipo arranca tras un reposo en ${formatCount(kpis.days, 'día', 'días')}.`,
    };
    const dispersion = kpis.startDispersionMinutes;
    if (kpis.days < minDays || dispersion === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(days, minDays, {
            missing: `Hacen falta ${minDays} para ver si sigue un horario.`,
            otherReason: 'No se puede medir la hora habitual de arranque.',
          }),
        ],
      };
    }

    const scheduled = dispersion <= maxDispersionMinutes;
    const regularity: Evidence = {
      kpi: 'dispersión de la hora de arranque (min)',
      kind: 'quantity',
      unit: 'min',
      value: dispersion,
      explanation: scheduled
        ? `Arranca cada día casi a la misma hora: se aparta una mediana de ${formatNumber(dispersion, 0)} min de la habitual (hasta ${formatNumber(maxDispersionMinutes, 0)} min es un horario).`
        : `La hora de arranque cambia de un día a otro: se aparta una mediana de ${formatNumber(dispersion, 0)} min de la habitual, más de ${formatNumber(maxDispersionMinutes, 0)} min. Se enciende a mano.`,
    };
    const onSchedule: Evidence = {
      kpi: 'parte de los días a la hora habitual',
      kind: 'share',
      value: kpis.onScheduleShare,
      explanation: `${formatPercent(kpis.onScheduleShare ?? 0)} de los días arranca a ± ${thresholds.kpi['MC-3'].toleranceMinutes} min de la hora habitual.`,
    };
    return { level: scheduled ? 1 : 0, evidence: [days, regularity, onSchedule] };
  },
  chosenSeries([candidates = []]) {
    const equipment = equipmentSeries(equipmentOnly(candidates));
    return equipment ? [equipment] : [];
  },
};
