import type { AutomationRule } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  INITIAL_RULE_STATE,
  isQuietTime,
  observe,
  type DeviceMessage,
  type RuleAction,
  type RuleState,
} from './rule.ts';

const TIME_ZONE = 'Europe/Madrid';
/** 11/11/2026 a las 13:00 en Madrid. */
const MIDDAY = Date.parse('2026-11-11T12:00:00Z');
/** 12/11/2026 a las 00:30 en Madrid. */
const AFTER_MIDNIGHT = Date.parse('2026-11-11T23:30:00Z');

const windowCutsHeater: AutomationRule = {
  id: 'ventana-corta-calefactor',
  description: 'prueba',
  enabled: true,
  when: { device: 'ventana', conditions: [{ field: 'contact', equals: false }], forSeconds: 30 },
  then: { device: 'calefactor', state: 'OFF', onlyIfPowerAtLeast: 300 },
  restoreWhenCleared: true,
};

const presenceLightsLamp: AutomationRule = {
  id: 'presencia-enciende-lampara',
  description: 'prueba',
  enabled: true,
  when: {
    device: 'presencia',
    conditions: [
      { field: 'occupancy', equals: true },
      { field: 'illumination', equals: 'dim' },
    ],
    forSeconds: 0,
  },
  then: { device: 'lampara', state: 'ON' },
  restoreWhenCleared: false,
  quietHours: { from: '00:00', to: '08:00' },
};

const windowContact = (contact: boolean): DeviceMessage => ({ device: 'ventana', payload: { contact, battery: 100 } });
const heaterPower = (power: number): DeviceMessage => ({ device: 'calefactor', payload: { power, state: 'ON' } });
const presence = (occupancy: boolean, illumination: 'dim' | 'bright'): DeviceMessage => ({
  device: 'presencia',
  payload: { occupancy, illumination },
});
const lampPlug = (state: 'ON' | 'OFF'): DeviceMessage => ({ device: 'lampara', payload: { state, power: 0 } });

/** Un mensaje en un segundo dado, o 'tick': la comprobación periódica del servicio. */
type TimedEvent = [second: number, event: DeviceMessage | 'tick'];

function run(rule: AutomationRule, events: TimedEvent[], start = MIDDAY): { state: RuleState; actions: RuleAction[] } {
  let state = INITIAL_RULE_STATE;
  const actions: RuleAction[] = [];
  for (const [second, event] of events) {
    const now = start + second * 1_000;
    const step = event === 'tick' ? evaluate(rule, state, now, TIME_ZONE) : observe(rule, state, event, now, TIME_ZONE);
    state = step.state;
    actions.push(...step.actions);
  }
  return { state, actions };
}

const states = (actions: RuleAction[]) => actions.map((action) => action.state);

describe('apagar: ventana → calefactor', () => {
  it('corta tras 30 s de ventana abierta con el calefactor calentando', () => {
    const { actions } = run(windowCutsHeater, [
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [31, 'tick'],
    ]);
    expect(actions).toEqual([expect.objectContaining({ device: 'calefactor', state: 'OFF' })]);
  });

  it('no corta antes de los 30 s ni si la ventana se cierra antes', () => {
    expect(
      run(windowCutsHeater, [
        [0, heaterPower(1500)],
        [1, windowContact(false)],
        [30, 'tick'],
      ]).actions,
    ).toEqual([]);
    expect(
      run(windowCutsHeater, [
        [0, heaterPower(1500)],
        [1, windowContact(false)],
        [20, windowContact(true)],
        [60, 'tick'],
      ]).actions,
    ).toEqual([]);
  });

  it('no corta con el calefactor en espera, y sí cuando empieza a calentar con la ventana abierta', () => {
    const idle = run(windowCutsHeater, [
      [0, heaterPower(3)],
      [1, windowContact(false)],
      [60, 'tick'],
    ]);
    expect(idle.actions).toEqual([]);
    const startsHeating = run(windowCutsHeater, [
      [0, heaterPower(3)],
      [1, windowContact(false)],
      [60, 'tick'],
      [90, heaterPower(1200)],
    ]);
    expect(states(startsHeating.actions)).toEqual(['OFF']);
  });

  it('devuelve la corriente al cerrar, una sola vez', () => {
    const { actions } = run(windowCutsHeater, [
      [0, heaterPower(1500)],
      [1, windowContact(false)],
      [31, 'tick'],
      [32, heaterPower(0)],
      [60, windowContact(true)],
      [61, windowContact(true)],
    ]);
    expect(states(actions)).toEqual(['OFF', 'ON']);
  });

  it('respeta restoreWhenCleared y restoreWithinSeconds', () => {
    const cutThenClose = (rule: AutomationRule, closeAt: number) =>
      states(
        run(rule, [
          [0, heaterPower(1500)],
          [1, windowContact(false)],
          [31, 'tick'],
          [closeAt, windowContact(true)],
        ]).actions,
      );
    expect(cutThenClose({ ...windowCutsHeater, restoreWhenCleared: false }, 60)).toEqual(['OFF']);
    expect(cutThenClose({ ...windowCutsHeater, restoreWithinSeconds: 1800 }, 600)).toEqual(['OFF', 'ON']);
    expect(cutThenClose({ ...windowCutsHeater, restoreWithinSeconds: 1800 }, 31 + 1801)).toEqual(['OFF']);
  });

  it('ignora los mensajes del sensor que no traen el campo (por ejemplo, solo la batería)', () => {
    const { state } = run(windowCutsHeater, [
      [0, windowContact(false)],
      [10, { device: 'ventana', payload: { battery: 99 } }],
    ]);
    expect(state.conditionSince).toBe(MIDDAY);
  });
});

describe('encender: presencia con poca luz → lámpara', () => {
  it('enciende al entrar con poca luz', () => {
    const { actions } = run(presenceLightsLamp, [
      [0, lampPlug('OFF')],
      [10, presence(true, 'dim')],
    ]);
    expect(actions).toEqual([expect.objectContaining({ device: 'lampara', state: 'ON' })]);
  });

  it('no enciende con mucha luz', () => {
    const { actions } = run(presenceLightsLamp, [
      [0, lampPlug('OFF')],
      [10, presence(true, 'bright')],
    ]);
    expect(actions).toEqual([]);
  });

  it('combina campos de mensajes distintos del mismo sensor', () => {
    const { actions } = run(presenceLightsLamp, [
      [0, lampPlug('OFF')],
      [5, { device: 'presencia', payload: { illumination: 'dim' } }],
      [10, { device: 'presencia', payload: { occupancy: true } }],
    ]);
    expect(states(actions)).toEqual(['ON']);
  });

  it('no enciende en horario de silencio, ni más tarde en el mismo episodio', () => {
    const { actions } = run(
      presenceLightsLamp,
      [
        [0, lampPlug('OFF')],
        [10, presence(true, 'dim')],
        [8 * 3600, 'tick'],
      ],
      AFTER_MIDNIGHT,
    );
    expect(actions).toEqual([]);
  });

  it('enciende una vez por episodio: si alguien la apaga a mano, no la vuelve a encender', () => {
    const { actions } = run(presenceLightsLamp, [
      [0, lampPlug('OFF')],
      [10, presence(true, 'dim')],
      [11, lampPlug('ON')],
      [60, lampPlug('OFF')],
      [61, 'tick'],
    ]);
    expect(states(actions)).toEqual(['ON']);
  });

  it('vuelve a encender en el siguiente episodio', () => {
    const { actions } = run(presenceLightsLamp, [
      [0, lampPlug('OFF')],
      [10, presence(true, 'dim')],
      [11, lampPlug('ON')],
      [60, lampPlug('OFF')],
      [120, presence(false, 'dim')],
      [400, presence(true, 'dim')],
    ]);
    expect(states(actions)).toEqual(['ON', 'ON']);
  });
});

describe('horario de silencio', () => {
  it('cruza la medianoche', () => {
    const rule = { ...presenceLightsLamp, quietHours: { from: '23:00', to: '07:00' } };
    expect(isQuietTime(rule, AFTER_MIDNIGHT, TIME_ZONE)).toBe(true);
    expect(isQuietTime(rule, MIDDAY, TIME_ZONE)).toBe(false);
  });
});
