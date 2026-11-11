import type { AutomationRule } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { evaluate, INITIAL_RULE_STATE, observe, type DeviceMessage, type RuleAction, type RuleState } from './rule.ts';

const windowToHeater: AutomationRule = {
  id: 'ventana-corta-calefactor',
  description: 'prueba',
  enabled: true,
  when: { device: 'ventana', field: 'contact', equals: false, forSeconds: 30 },
  target: { device: 'calefactor', onlyIfPowerAtLeast: 300 },
  restoreWhenCleared: true,
};

const windowContact = (contact: boolean): DeviceMessage => ({ device: 'ventana', payload: { contact, battery: 100 } });
const heaterPower = (power: number): DeviceMessage => ({ device: 'calefactor', payload: { power, state: 'ON' } });
const batteryOnly: DeviceMessage = { device: 'ventana', payload: { battery: 99 } };

/** Un mensaje en un segundo dado, o 'tick': la comprobación periódica del servicio. */
type TimedEvent = [second: number, event: DeviceMessage | 'tick'];

function run(events: TimedEvent[], rule: AutomationRule = windowToHeater): { state: RuleState; actions: RuleAction[] } {
  let state = INITIAL_RULE_STATE;
  const actions: RuleAction[] = [];
  for (const [second, event] of events) {
    const now = second * 1_000;
    const step = event === 'tick' ? evaluate(rule, state, now) : observe(rule, state, event, now);
    state = step.state;
    actions.push(...step.actions);
  }
  return { state, actions };
}

const states = (actions: RuleAction[]) => actions.map((action) => action.state);

describe('regla ventana → calefactor', () => {
  it('corta tras 30 s de ventana abierta con el calefactor calentando', () => {
    const { actions } = run([
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [31, 'tick'],
    ]);
    expect(actions).toEqual([expect.objectContaining({ device: 'calefactor', state: 'OFF' })]);
  });

  it('no corta antes de los 30 s', () => {
    const { actions } = run([
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [30, 'tick'],
    ]);
    expect(actions).toEqual([]);
  });

  it('no corta si la ventana se cierra antes de los 30 s', () => {
    const { actions } = run([
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [20, windowContact(true)],
      [60, 'tick'],
    ]);
    expect(actions).toEqual([]);
  });

  it('no corta con el calefactor en espera, y sí cuando empieza a calentar con la ventana abierta', () => {
    const idle = run([
      [0, heaterPower(3)],
      [1, windowContact(false)],
      [60, 'tick'],
    ]);
    expect(idle.actions).toEqual([]);
    const startsHeating = run([
      [0, heaterPower(3)],
      [1, windowContact(false)],
      [90, heaterPower(1200)],
    ]);
    expect(states(startsHeating.actions)).toEqual(['OFF']);
  });

  it('devuelve la corriente al cerrar, una sola vez', () => {
    const { actions } = run([
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [31, 'tick'],
      [32, heaterPower(0)],
      [60, windowContact(true)],
      [61, windowContact(true)],
    ]);
    expect(states(actions)).toEqual(['OFF', 'ON']);
  });

  it('no devuelve la corriente si no la había cortado la regla', () => {
    const { actions } = run([
      [0, heaterPower(3)],
      [1, windowContact(false)],
      [60, windowContact(true)],
    ]);
    expect(actions).toEqual([]);
  });

  it('no devuelve la corriente con restoreWhenCleared = false', () => {
    const { actions } = run(
      [
        [0, heaterPower(1500)],
        [1, windowContact(false)],
        [31, 'tick'],
        [60, windowContact(true)],
      ],
      { ...windowToHeater, restoreWhenCleared: false },
    );
    expect(states(actions)).toEqual(['OFF']);
  });

  it('con restoreWithinSeconds, devuelve la corriente si la condición termina a tiempo', () => {
    const { actions } = run(
      [
        [0, heaterPower(1500)],
        [1, windowContact(false)],
        [31, 'tick'],
        [600, windowContact(true)],
      ],
      { ...windowToHeater, restoreWithinSeconds: 1800 },
    );
    expect(states(actions)).toEqual(['OFF', 'ON']);
  });

  it('con restoreWithinSeconds, deja el enchufe cortado si la condición termina tarde', () => {
    const { state, actions } = run(
      [
        [0, heaterPower(1500)],
        [1, windowContact(false)],
        [31, 'tick'],
        [31 + 1801, windowContact(true)],
      ],
      { ...windowToHeater, restoreWithinSeconds: 1800 },
    );
    expect(states(actions)).toEqual(['OFF']);
    expect(state.cutByRule).toBe(false);
  });

  it('ignora los mensajes del sensor que no traen el campo (por ejemplo, solo la batería)', () => {
    const { state } = run([
      [0, windowContact(false)],
      [10, batteryOnly],
    ]);
    expect(state.conditionSince).toBe(0);
  });
});
