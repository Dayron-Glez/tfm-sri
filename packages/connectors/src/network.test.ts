import { describe, expect, it } from 'vitest';
import { downState } from './modbus-tcp.ts';
import { onLocalNetwork } from './network.ts';

const tpLink = { address: '192.168.200.2', netmask: '255.255.255.0' };
const home = { address: '192.168.0.29', netmask: '255.255.255.0' };

describe('onLocalNetwork', () => {
  it('reconoce la subred de una interfaz local', () => {
    expect(onLocalNetwork('192.168.200.1', [home, tpLink])).toBe(true);
    expect(onLocalNetwork('192.168.200.1', [home])).toBe(false);
    expect(onLocalNetwork('127.0.0.1', [{ address: '127.0.0.1', netmask: '255.0.0.0' }])).toBe(true);
  });

  it('con máscara /32 solo coincide la propia dirección', () => {
    expect(onLocalNetwork('10.0.5.252', [{ address: '10.0.5.251', netmask: '255.255.255.255' }])).toBe(false);
  });

  it('no sabe nada de un nombre de host', () => {
    expect(onLocalNetwork('inversor.local', [tpLink])).toBeNull();
  });
});

describe('downState', () => {
  it('con la red presente, el corte es del equipo', () => {
    expect(downState(true, true)).toBe('device-down');
  });

  it('sin la red que antes estaba, el corte es de red', () => {
    expect(downState(false, true)).toBe('network-down');
  });

  it('sin haber visto nunca la red, o con un nombre de host, no se sabe', () => {
    expect(downState(false, false)).toBe('unknown-down');
    expect(downState(null, true)).toBe('unknown-down');
  });
});
