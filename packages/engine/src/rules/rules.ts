// Las reglas del motor, una por servicio (PLAN §9.3). Las capacidades de cada
// una están en `RULE_CAPABILITIES`; sus umbrales, en `config/umbrales.yaml`.
import { heatingEmissionRule } from './heating-emission.ts';
import { heatingScheduleRule } from './heating-schedule.ts';
import type { ServiceRule } from './rule.ts';
import { windowHeatingRule } from './window-heating.ts';

export const RULES: readonly ServiceRule[] = [heatingEmissionRule, heatingScheduleRule, windowHeatingRule];

export function ruleFor(serviceId: string): ServiceRule | undefined {
  return RULES.find((rule) => rule.serviceId === serviceId);
}
