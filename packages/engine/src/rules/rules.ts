// Las reglas del motor, una por servicio (PLAN §9.3). Las capacidades de cada
// una están en `RULE_CAPABILITIES`; sus umbrales, en `config/umbrales.yaml`.
import { daylightLightingRule } from './daylight-lighting.ts';
import { heatingEmissionRule } from './heating-emission.ts';
import { heatingScheduleRule } from './heating-schedule.ts';
import { occupancyLightingRule } from './occupancy-lighting.ts';
import type { ServiceRule } from './rule.ts';
import { selfConsumptionRule } from './self-consumption.ts';
import { storageRule } from './storage.ts';
import { ventilationRule } from './ventilation.ts';
import { windowHeatingRule } from './window-heating.ts';

export const RULES: readonly ServiceRule[] = [
  heatingEmissionRule,
  heatingScheduleRule,
  windowHeatingRule,
  ventilationRule,
  occupancyLightingRule,
  daylightLightingRule,
  storageRule,
  selfConsumptionRule,
];

export function ruleFor(serviceId: string): ServiceRule | undefined {
  return RULES.find((rule) => rule.serviceId === serviceId);
}
