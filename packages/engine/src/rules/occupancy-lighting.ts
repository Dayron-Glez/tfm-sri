// Regla de L-1a, iluminación según la ocupación (PLAN §9.3). Solo distingue el
// 0 y el 2 (D-72): si la luz casi nunca se queda encendida en una zona vacía,
// se apaga sola. La mediana del apagado no separa: a mano también se apaga casi
// siempre en pocos minutos, y lo que delata el control manual son los olvidos
// (D-87).
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { lightSeries, occupancyLightingKpis } from '../kpi/occupancy-lighting.ts';
import {
  UNKNOWN_LEVEL,
  unjudgedEvidence,
  formatCount,
  formatNumber,
  formatPercent,
  type Evidence,
  type ServiceRule,
} from './rule.ts';

export const occupancyLightingRule: ServiceRule = {
  serviceId: 'L-1a',
  requires: RULE_CAPABILITIES['L-1a'],
  levels: [0, 2],
  evaluate(dataset, inputs, thresholds) {
    const { maxLeftOnShare, minEvents } = thresholds.rules['L-1a'];
    const { leftOnMinutes } = thresholds.kpi['L-1a'];
    const [[occupancy] = [], light = []] = inputs;
    const kpis = occupancy
      ? occupancyLightingKpis(dataset, { occupancy, light }, thresholds.kpi)
      : { events: 0, leftOnShare: null, medianOffMinutes: null };
    const events: Evidence = {
      kpi: 'ausencias con la luz encendida',
      kind: 'count',
      value: kpis.events,
      explanation: `La zona se queda vacía con la luz encendida ${formatCount(kpis.events, 'vez', 'veces')}.`,
    };
    const leftOn = kpis.leftOnShare;
    if (kpis.events < minEvents || leftOn === null) {
      return {
        level: UNKNOWN_LEVEL,
        evidence: [
          unjudgedEvidence(events, minEvents, {
            missing: `Hacen falta ${minEvents} para juzgarlo.`,
            otherReason: 'No se puede medir cuánto tarda en apagarse.',
          }),
        ],
      };
    }

    const automatic = leftOn <= maxLeftOnShare;
    const forgotten: Evidence = {
      kpi: 'parte de las ausencias con la luz olvidada',
      kind: 'share',
      value: leftOn,
      explanation: automatic
        ? `La luz se queda encendida ${leftOnMinutes} min o más sin nadie en el ${formatPercent(leftOn)} de las ausencias: se apaga sola.`
        : `La luz se queda encendida ${leftOnMinutes} min o más sin nadie en el ${formatPercent(leftOn)} de las ausencias, más del ${formatPercent(maxLeftOnShare)}: se apaga a mano.`,
    };
    const median = kpis.medianOffMinutes;
    const off: Evidence = {
      kpi: 'mediana del apagado tras quedarse vacía (min)',
      kind: 'quantity',
      unit: 'min',
      value: median,
      explanation: `Se apaga una mediana de ${formatNumber(median ?? 0)} min después de quedarse vacía la zona.`,
    };
    return { level: automatic ? 2 : 0, evidence: [events, forgotten, off] };
  },
  chosenSeries(inputs) {
    const [[occupancy] = [], light = []] = inputs;
    return [occupancy, lightSeries(light)].filter((series) => series !== undefined);
  },
};
