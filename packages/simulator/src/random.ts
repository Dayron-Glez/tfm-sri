// Aleatoriedad del simulador. El generador con semilla está en `@sri/shared`,
// porque también lo usa la confianza del motor.
export { createRandom, type Random } from '@sri/shared';

/**
 * Probabilidad de que un suceso con un tiempo medio de espera dado ocurra en un
 * paso (proceso de Poisson). Hace que el comportamiento no dependa del tamaño del paso.
 */
export function probabilityInStep(stepSeconds: number, meanWaitSeconds: number): number {
  return 1 - Math.exp(-stepSeconds / meanWaitSeconds);
}
