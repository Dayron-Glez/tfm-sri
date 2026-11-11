// Decisión de una regla de automatización como funciones puras: el estado
// entra y sale explícito y el tiempo llega como argumento, así se prueba sin
// MQTT ni temporizadores.
import type { AutomationRule } from '@sri/shared';

export interface RuleState {
  /** Desde cuándo se cumple la condición (ms), o null si no se cumple. */
  conditionSince: number | null;
  /** Última potencia leída del enchufe objetivo (W). */
  targetWatts: number | null;
  /** La regla cortó el enchufe y aún no ha devuelto la corriente. */
  cutByRule: boolean;
}

export const INITIAL_RULE_STATE: RuleState = { conditionSince: null, targetWatts: null, cutByRule: false };

export interface RuleAction {
  rule: string;
  device: string;
  state: 'ON' | 'OFF';
  reason: string;
}

export interface RuleStep {
  state: RuleState;
  actions: RuleAction[];
}

/** Un mensaje de Zigbee2MQTT de un dispositivo, ya decodificado. */
export interface DeviceMessage {
  device: string;
  payload: Record<string, unknown>;
}

/** Aplica un mensaje recibido y decide si toca actuar. */
export function observe(rule: AutomationRule, state: RuleState, message: DeviceMessage, now: number): RuleStep {
  let next = state;
  const actions: RuleAction[] = [];

  if (message.device === rule.target.device && typeof message.payload.power === 'number') {
    next = { ...next, targetWatts: message.payload.power };
  }

  if (message.device === rule.when.device && rule.when.field in message.payload) {
    const conditionHolds = message.payload[rule.when.field] === rule.when.equals;
    if (conditionHolds && next.conditionSince === null) {
      next = { ...next, conditionSince: now };
    } else if (!conditionHolds && next.conditionSince !== null) {
      next = { ...next, conditionSince: null };
      if (next.cutByRule && rule.restoreWhenCleared) {
        next = { ...next, cutByRule: false };
        actions.push({ rule: rule.id, device: rule.target.device, state: 'ON', reason: 'la condición ha terminado' });
      }
    }
  }

  const evaluated = evaluate(rule, next, now);
  return { state: evaluated.state, actions: [...actions, ...evaluated.actions] };
}

/** Comprueba si la condición lleva el tiempo suficiente para cortar. Se llama también periódicamente. */
export function evaluate(rule: AutomationRule, state: RuleState, now: number): RuleStep {
  if (state.cutByRule || state.conditionSince === null) return { state, actions: [] };
  if (now - state.conditionSince < rule.when.forSeconds * 1_000) return { state, actions: [] };

  const minimumWatts = rule.target.onlyIfPowerAtLeast;
  if (minimumWatts !== undefined && (state.targetWatts === null || state.targetWatts < minimumWatts)) {
    return { state, actions: [] };
  }

  const heldSeconds = Math.round((now - state.conditionSince) / 1_000);
  const power = state.targetWatts === null ? '' : ` con ${state.targetWatts} W`;
  return {
    state: { ...state, cutByRule: true },
    actions: [
      {
        rule: rule.id,
        device: rule.target.device,
        state: 'OFF',
        reason: `${rule.when.field} = ${String(rule.when.equals)} durante ${heldSeconds} s${power}`,
      },
    ],
  };
}
