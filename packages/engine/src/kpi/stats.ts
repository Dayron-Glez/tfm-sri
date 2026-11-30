// Estadísticos de los KPIs. Devuelven `null` cuando no hay datos suficientes:
// un KPI sin datos no es un cero, y la regla lo convierte en «desconocido».

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? null) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function mean(values: readonly number[]): number | null {
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;
}

/** Cuantil `q` (de 0 a 1), interpolando entre los dos valores más cercanos. */
export function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const position = (sorted.length - 1) * q;
  const below = sorted[Math.floor(position)] ?? 0;
  const above = sorted[Math.ceil(position)] ?? below;
  return below + (above - below) * (position - Math.floor(position));
}

/** Desviación típica de la población. */
export function standardDeviation(values: readonly number[]): number | null {
  const average = mean(values);
  if (average === null) return null;
  return Math.sqrt(values.reduce((total, value) => total + (value - average) ** 2, 0) / values.length);
}

/** Correlación de Pearson; `null` con menos de 3 pares o si una de las dos series no varía. */
export function pearson(pairs: readonly (readonly [number, number])[]): number | null {
  if (pairs.length < 3) return null;
  const firstMean = mean(pairs.map(([first]) => first)) ?? 0;
  const secondMean = mean(pairs.map(([, second]) => second)) ?? 0;
  let covariance = 0;
  let firstVariance = 0;
  let secondVariance = 0;
  for (const [first, second] of pairs) {
    covariance += (first - firstMean) * (second - secondMean);
    firstVariance += (first - firstMean) ** 2;
    secondVariance += (second - secondMean) ** 2;
  }
  if (firstVariance === 0 || secondVariance === 0) return null;
  return covariance / Math.sqrt(firstVariance * secondVariance);
}

/** Pendiente de la recta de mínimos cuadrados (y por unidad de x); `null` con menos de 3 pares o si x no varía. */
export function slope(pairs: readonly (readonly [number, number])[]): number | null {
  if (pairs.length < 3) return null;
  const xMean = mean(pairs.map(([x]) => x)) ?? 0;
  const yMean = mean(pairs.map(([, y]) => y)) ?? 0;
  let covariance = 0;
  let xVariance = 0;
  for (const [x, y] of pairs) {
    covariance += (x - xMean) * (y - yMean);
    xVariance += (x - xMean) ** 2;
  }
  return xVariance === 0 ? null : covariance / xVariance;
}
