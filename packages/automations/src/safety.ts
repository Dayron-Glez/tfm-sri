// Salvaguarda: una automatización solo puede encender luces. Encender a
// distancia un aparato de calor va contra su manual (riesgo de incendio sin
// nadie delante), así que se comprueba con el tipo de instalación del perfil.
import { isConnected, type AutomationRule, type Profile } from '@sri/shared';

const TYPES_ALLOWED_TO_TURN_ON = new Set(['lighting_circuit']);

/** Devuelve un problema por cada regla que encendería algo que no es una luz. */
export function autoOnViolations(rules: AutomationRule[], profile: Profile): string[] {
  const typeByDevice = new Map<string, string>();
  for (const installation of profile.installations) {
    if (isConnected(installation) && installation.connector === 'mqtt-z2m') {
      for (const device of installation.source.devices) typeByDevice.set(device.id, installation.type);
    }
  }
  return rules
    .filter((rule) => rule.then.state === 'ON')
    .flatMap((rule) => {
      const type = typeByDevice.get(rule.then.device);
      if (type !== undefined && TYPES_ALLOWED_TO_TURN_ON.has(type)) return [];
      const found = type === undefined ? `no está en el perfil ${profile.building}` : `es ${type}`;
      return [`${rule.id}: ${rule.then.device} ${found}; una automatización solo puede encender luces`];
    });
}
