import { describe, expect, it } from 'vitest';
import { errorMessage, HealthTracker } from './connector.ts';

describe('errorMessage', () => {
  it('usa el mensaje de un Error', () => {
    expect(errorMessage(new Error('connect EHOSTUNREACH 192.168.200.1:6607'))).toBe(
      'connect EHOSTUNREACH 192.168.200.1:6607',
    );
  });

  it('no repite el código si ya está en el mensaje', () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:502'), { code: 'ECONNREFUSED' });
    expect(errorMessage(error)).toBe('connect ECONNREFUSED 127.0.0.1:502');
  });

  it('describe los objetos de error de modbus-serial, que no son Error', () => {
    const timedOut = { name: 'TransactionTimedOutError', message: 'Timed out', errno: 'ETIMEDOUT' };
    expect(errorMessage(timedOut)).toBe('TransactionTimedOutError: Timed out (ETIMEDOUT)');
  });

  it('serializa un objeto sin mensaje', () => {
    expect(errorMessage({ name: 'SerialPortError', message: null, errno: 'ECONNREFUSED' })).toBe(
      'SerialPortError: {"name":"SerialPortError","message":null,"errno":"ECONNREFUSED"}',
    );
  });

  it('acepta valores que no son objetos', () => {
    expect(errorMessage('sin respuesta')).toBe('sin respuesta');
    expect(errorMessage(undefined)).toBe('undefined');
  });
});

describe('HealthTracker', () => {
  it('guarda el último error legible', () => {
    const health = new HealthTracker('modbus-tcp', ['inverter']);
    health.recordError({ name: 'TransactionTimedOutError', message: 'Timed out', errno: 'ETIMEDOUT' });
    expect(health.snapshot().lastError).toBe('TransactionTimedOutError: Timed out (ETIMEDOUT)');
    expect(health.snapshot().errors).toBe(1);
  });
});
