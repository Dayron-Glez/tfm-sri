// Decisión de una regla de automatización como funciones puras: el estado
// entra y sale explícito y el tiempo llega como argumento, así se prueba sin
// MQTT ni temporizadores.
import type { AutomationRule } from '@sri/shared';

type PlugState = 'ON' | 'OFF';

export interface RuleState {
  /** Últimos valores conocidos de los campos del dispositivo que dispara la regla. */
  fields: Record<string, unknown>;
  /** Desde cuándo se cumplen todas las condiciones (ms), o null si no se cumplen. */
  conditionSince: number | null;
  /** Última potencia leída del enchufe objetivo (W). */
  targetWatts: number | null;
  /** Último estado conocido del enchufe objetivo. */
  targetState: PlugState | null;
  /** La regla actuó y aún no ha devuelto el enchufe a como estaba. */
  acted: boolean;
  /** Cuándo actuó (ms), para el plazo de `restoreWithinSeconds`. */
  actedAt: number | null;
  /**
   * Para las reglas que encienden: ya se decidió en este episodio de las
   * condiciones. Encender actúa una vez por episodio, para no pelearse con quien
   * apaga a mano; apagar vigila todo el episodio (seguridad del aparato).
   */
  episodeDecided: boolean;
}

export const INITIAL_RULE_STATE: RuleState = {
  fields: {},
  conditionSince: null,
  targetWatts: null,
  targetState: null,
  acted: false,
  actedAt: null,
  episodeDecided: false,
};

export interface RuleAction {
  rule: string;
  device: string;
  state: PlugState;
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

const opposite = (state: PlugState): PlugState => (state === 'ON' ? 'OFF' : 'ON');

/** La hora local en minutos desde medianoche, en la zona horaria del edificio. */
function minutesOfDay(now: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return value('hour') * 60 + value('minute');
}

const clockMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

export function isQuietTime(rule: AutomationRule, now: number, timeZone: string): boolean {
  if (!rule.quietHours) return false;
  const current = minutesOfDay(now, timeZone);
  const from = clockMinutes(rule.quietHours.from);
  const to = clockMinutes(rule.quietHours.to);
  return from <= to ? current >= from && current < to : current >= from || current < to;
}

/** Aplica un mensaje recibido y decide si toca actuar. */
export function observe(
  rule: AutomationRule,
  state: RuleState,
  message: DeviceMessage,
  now: number,
  timeZone: string,
): RuleStep {
  let next = state;
  const actions: RuleAction[] = [];

  if (message.device === rule.then.device) {
    const { power, state: plugState } = message.payload;
    if (typeof power === 'number') next = { ...next, targetWatts: power };
    if (plugState === 'ON' || plugState === 'OFF') next = { ...next, targetState: plugState };
  }

  if (message.device === rule.when.device) {
    next = { ...next, fields: { ...next.fields, ...message.payload } };
    const conditionsHold = rule.when.conditions.every((condition) => next.fields[condition.field] === condition.equals);
    if (conditionsHold && next.conditionSince === null) {
      next = { ...next, conditionSince: now };
    } else if (!conditionsHold && next.conditionSince !== null) {
      next = { ...next, conditionSince: null, episodeDecided: false };
      if (next.acted) {
        const actedAgoSeconds = next.actedAt === null ? 0 : (now - next.actedAt) / 1_000;
        const withinLimit = rule.restoreWithinSeconds === undefined || actedAgoSeconds <= rule.restoreWithinSeconds;
        const restoreState = opposite(rule.then.state);
        const blockedByQuietHours = restoreState === 'ON' && isQuietTime(rule, now, timeZone);
        next = { ...next, acted: false, actedAt: null };
        // Fuera de plazo o en horario de silencio, el enchufe se queda como lo dejó la regla.
        if (rule.restoreWhenCleared && withinLimit && !blockedByQuietHours) {
          actions.push({
            rule: rule.id,
            device: rule.then.device,
            state: restoreState,
            reason: 'las condiciones han terminado',
          });
        }
      }
    }
  }

  const evaluated = evaluate(rule, next, now, timeZone);
  return { state: evaluated.state, actions: [...actions, ...evaluated.actions] };
}

/** Comprueba si las condiciones llevan el tiempo suficiente para actuar. Se llama también periódicamente. */
export function evaluate(rule: AutomationRule, state: RuleState, now: number, timeZone: string): RuleStep {
  const none = { state, actions: [] };
  if (state.acted || state.episodeDecided || state.conditionSince === null) return none;
  if (now - state.conditionSince < rule.when.forSeconds * 1_000) return none;

  if (rule.then.state === 'OFF') {
    if (state.targetState === 'OFF') return none;
    const minimumWatts = rule.then.onlyIfPowerAtLeast;
    if (minimumWatts !== undefined && (state.targetWatts === null || state.targetWatts < minimumWatts)) return none;
  } else if (state.targetState === 'ON' || isQuietTime(rule, now, timeZone)) {
    // Ya encendido o en horario de silencio: este episodio queda decidido sin actuar.
    return { state: { ...state, episodeDecided: true }, actions: [] };
  }

  const heldSeconds = Math.round((now - state.conditionSince) / 1_000);
  const conditions = rule.when.conditions.map((condition) => `${condition.field} = ${String(condition.equals)}`);
  const power = state.targetWatts === null || rule.then.state === 'ON' ? '' : ` con ${state.targetWatts} W`;
  return {
    state: { ...state, acted: true, actedAt: now, episodeDecided: rule.then.state === 'ON' },
    actions: [
      {
        rule: rule.id,
        device: rule.then.device,
        state: rule.then.state,
        reason: `${conditions.join(' y ')} durante ${heldSeconds} s${power}`,
      },
    ],
  };
}
