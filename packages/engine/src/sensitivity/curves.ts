// Curvas de sensibilidad (D-20, D-94): con cada ensayo (un escenario, una
// semilla, una perturbación y una unidad), el acierto por punto de la curva y
// los días de datos que necesita cada servicio. Puras.
import type { Scenario } from '@sri/shared';
import { UNKNOWN_LEVEL, type RuleLevel } from '../rules/rule.ts';

export const CURVE_AXES = ['days', 'gapShare', 'noise'] as const;
export type CurveAxis = (typeof CURVE_AXES)[number];

export interface Trial {
  axis: CurveAxis;
  /** Días de datos, parte de huecos o ruido relativo. */
  x: number;
  scenarioId: string;
  seed: number;
  serviceId: string;
  unitId: string;
  expected: number;
  inferred: RuleLevel;
}

export interface CurvePoint {
  axis: CurveAxis;
  x: number;
  serviceId: string;
  unitId: string;
  trials: number;
  hits: number;
  accuracy: number;
  /** Parte de los ensayos en que la regla no llega a juzgar. */
  unknownShare: number;
}

export interface DaysNeeded {
  serviceId: string;
  unitId: string;
  /** Menos días con los que se acierta al menos `target`, y también con todos los siguientes; null si no se llega. */
  days: number | null;
}

/** El nivel en vigor el día `day` (el primero es 1): el del último cambio que ya ha empezado, o el del escenario. */
export function scenarioLevel(scenario: Scenario, serviceId: string, day: number): number {
  const changed = scenario.changes.findLast(
    (change) => change.fromDay <= day && change.levels[serviceId] !== undefined,
  );
  return changed?.levels[serviceId] ?? scenario.levels[serviceId] ?? 0;
}

export function curvePoints(trials: readonly Trial[]): CurvePoint[] {
  const groups = new Map<string, Trial[]>();
  for (const trial of trials) {
    const key = [trial.axis, trial.x, trial.serviceId, trial.unitId].join('|');
    const group = groups.get(key);
    if (group) group.push(trial);
    else groups.set(key, [trial]);
  }
  return [...groups.values()]
    .map((group): CurvePoint => {
      const [first] = group as [Trial, ...Trial[]];
      const hits = group.filter((trial) => trial.inferred === trial.expected).length;
      const unknown = group.filter((trial) => trial.inferred === UNKNOWN_LEVEL).length;
      return {
        axis: first.axis,
        x: first.x,
        serviceId: first.serviceId,
        unitId: first.unitId,
        trials: group.length,
        hits,
        accuracy: hits / group.length,
        unknownShare: unknown / group.length,
      };
    })
    .sort(
      (first, second) =>
        CURVE_AXES.indexOf(first.axis) - CURVE_AXES.indexOf(second.axis) ||
        first.serviceId.localeCompare(second.serviceId) ||
        first.unitId.localeCompare(second.unitId) ||
        first.x - second.x,
    );
}

/** De la curva de días, cuántos necesita cada unidad para acertar al menos `target`. */
export function daysNeeded(points: readonly CurvePoint[], target: number): DaysNeeded[] {
  const units = new Map<string, CurvePoint[]>();
  for (const point of points.filter((item) => item.axis === 'days')) {
    const key = `${point.serviceId}|${point.unitId}`;
    units.set(key, [...(units.get(key) ?? []), point]);
  }
  return [...units.values()].map((unitPoints) => {
    const sorted = [...unitPoints].sort((first, second) => first.x - second.x);
    let days: number | null = null;
    for (const point of sorted) {
      if (point.accuracy < target) days = null;
      else days ??= point.x;
    }
    return { serviceId: sorted[0]!.serviceId, unitId: sorted[0]!.unitId, days };
  });
}
