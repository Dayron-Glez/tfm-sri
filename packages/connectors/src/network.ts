// Si el PC tiene una interfaz en la red de un equipo. Distingue «el equipo no
// responde» de «la red del equipo no está» (p. ej. el AP propio del inversor
// dejó de emitir y el adaptador Wi-Fi perdió su dirección), D-70.
import { networkInterfaces } from 'node:os';

export interface LocalAddress {
  address: string;
  netmask: string;
}

/** Direcciones IPv4 de las interfaces activas del PC. */
export function localIpv4Addresses(): LocalAddress[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === 'IPv4')
    .map(({ address, netmask }) => ({ address, netmask }));
}

function ipv4ToNumber(address: string): number | null {
  const parts = address.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

/**
 * `true` si alguna interfaz local está en la misma subred que `host`; `null`
 * si `host` no es una IPv4 literal (un nombre: no se puede saber sin resolverlo).
 */
export function onLocalNetwork(host: string, addresses: readonly LocalAddress[]): boolean | null {
  const target = ipv4ToNumber(host);
  if (target === null) return null;
  return addresses.some(({ address, netmask }) => {
    const local = ipv4ToNumber(address);
    const mask = ipv4ToNumber(netmask);
    if (local === null || mask === null) return false;
    // Restar los restos módulo el tamaño de la subred evita los enteros con signo de `&`.
    const size = 2 ** 32 - mask;
    return local - (local % size) === target - (target % size);
  });
}
