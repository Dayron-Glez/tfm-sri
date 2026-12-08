// Regla de DE-2, ventanas combinadas con la climatización (PLAN §9.3): si el
// equipo para casi siempre al abrir una ventana de las zonas que sirve, están
// combinados (1); si sigue en marcha, no (0).
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { equipmentSeries } from '../kpi/runs.ts';
import { windowHeatingKpis } from '../kpi/window-heating.ts';
import {
  UNKNOWN_LEVEL,
  unjudgedEvidence,
  formatCount,
  formatNumber,
  formatPercent,
  type Evidence,
  type ServiceRule,
} from './rule.ts';

export const windowHeatingRule: ServiceRule = {
  serviceId: 'DE-2',
  requires: RULE_CAPABILITIES['DE-2'],
  levels: [0, 1],
  evaluate(dataset, inputs, thresholds) {
    const { minStoppedShare, minEvents } = thresholds.rules['DE-2'];
    const [windows = [], equipment = []] = inputs;
    const kpis = windowHeatingKpis(dataset, { windows, equipment }, thresholds.kpi);
    const events: Evidence = {
      kpi: 'aperturas con el equipo en marcha',
      kind: 'count',
      value: kpis.events,
      explanation: `Se abre una ventana con el equipo en marcha ${formatCount(kpis.events, 'vez', 'veces')}.`,
    };
    const stopped = kpis.stoppedShare;
    if (kpis.events < minEvents || stopped === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(events, minEvents, {
            missing: `Hacen falta ${minEvents} para juzgarlo.`,
            otherReason: 'No se puede medir si el equipo para.',
          }),
        ],
      };
    }

    const combined = stopped >= minStoppedShare;
    const response = kpis.medianResponseMinutes;
    const reaction: Evidence = {
      kpi: 'parte de las aperturas en que el equipo para',
      kind: 'share',
      value: stopped,
      explanation: combined
        ? `El equipo para en el ${formatPercent(stopped)} de las aperturas${response === null ? '' : `, con una mediana de ${formatNumber(response)} min`}: la ventana y la climatización están combinadas.`
        : `El equipo solo para en el ${formatPercent(stopped)} de las aperturas, menos del ${formatPercent(minStoppedShare)}: la ventana no detiene la climatización.`,
    };
    return { level: combined ? 1 : 0, evidence: [events, reaction] };
  },
  chosenSeries([windows = [], equipment = []]) {
    const running = equipmentSeries(equipment);
    return running ? [...windows, running] : [...windows];
  },
};
