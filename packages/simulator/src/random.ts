// Aleatoriedad con semilla (mulberry32): la misma semilla da los mismos datos,
// así que un backfill o un test se pueden repetir.
export interface Random {
  /** Uniforme en [0, 1). */
  next(): number;
  between(minimum: number, maximum: number): number;
  normal(mean?: number, standardDeviation?: number): number;
  chance(probability: number): boolean;
}

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (minimum, maximum) => minimum + (maximum - minimum) * next(),
    normal: (mean = 0, standardDeviation = 1) => {
      const uniformA = 1 - next(); // (0, 1]: evita log(0)
      const uniformB = next();
      return mean + standardDeviation * Math.sqrt(-2 * Math.log(uniformA)) * Math.cos(2 * Math.PI * uniformB);
    },
    chance: (probability) => next() < probability,
  };
}

/**
 * Probabilidad de que un suceso con un tiempo medio de espera dado ocurra en un
 * paso (proceso de Poisson). Hace que el comportamiento no dependa del tamaño del paso.
 */
export function probabilityInStep(stepSeconds: number, meanWaitSeconds: number): number {
  return 1 - Math.exp(-stepSeconds / meanWaitSeconds);
}
