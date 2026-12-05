// Qué series debe producir un perfil y cada cuánto, como mínimo, debe llegar un
// dato de cada una: el latido del dispositivo (Zigbee2MQTT) o el periodo de
// sondeo (Modbus, HTTP). Lo usan el informe de huecos y las pruebas del backfill.
import type { SourceState } from '@sri/connectors';
import {
  durationToMilliseconds,
  fileMapMetrics,
  isConnected,
  mappedFields,
  type ConnectedInstallation,
  type Maps,
  type Metric,
  type Profile,
} from '@sri/shared';

export interface ExpectedSeries {
  installation: ConnectedInstallation;
  metric: Metric;
  /** Intervalo máximo esperado entre dos datos de la fuente en directo, en segundos. */
  maxIntervalSeconds: number;
  /**
   * Si la serie tiene respaldo por ficheros (D-97): cada cuánto trae un dato la
   * exportación. Donde falta la fuente en directo, la serie se rellena a ese paso.
   */
  backupIntervalSeconds?: number;
}

/** Lo que puede separar dos datos de la serie sin que sea un hueco: el paso de la fuente más lenta. */
export function usableIntervalSeconds(series: ExpectedSeries): number {
  return Math.max(series.maxIntervalSeconds, series.backupIntervalSeconds ?? 0);
}

export function expectedSeries(profile: Profile, maps: Maps): ExpectedSeries[] {
  const series: ExpectedSeries[] = [];
  const add = (installation: ConnectedInstallation, metric: Metric, maxIntervalSeconds: number) => {
    const existing = series.find((item) => item.installation.id === installation.id && item.metric === metric);
    if (existing) existing.maxIntervalSeconds = Math.min(existing.maxIntervalSeconds, maxIntervalSeconds);
    else series.push({ installation, metric, maxIntervalSeconds });
  };
  for (const installation of profile.installations.filter(isConnected)) {
    switch (installation.connector) {
      case 'mqtt-z2m':
        for (const device of installation.source.devices) {
          const map = maps.z2mByModel.get(device.model);
          if (!map) continue;
          for (const field of mappedFields(map)) add(installation, field.metric, map.reporting.maxIntervalSeconds);
        }
        break;
      case 'modbus-tcp': {
        const map = maps.modbusById.get(installation.source.map);
        if (!map) break;
        const seconds = durationToMilliseconds(installation.source.every) / 1000;
        for (const register of map.registers) if (register.metric) add(installation, register.metric, seconds);
        for (const derived of map.derived) add(installation, derived.metric, seconds);
        break;
      }
      case 'http-poll': {
        const map = maps.httpById.get(installation.source.provider);
        if (!map) break;
        const seconds = durationToMilliseconds(installation.source.every) / 1000;
        for (const field of map.fields) {
          if (installation.source.vars.includes(field.var)) add(installation, field.metric, seconds);
        }
        break;
      }
      default:
        break;
    }
  }
  for (const item of series) {
    const backup = item.installation.fileBackup && maps.fileById.get(item.installation.fileBackup.map);
    if (backup && fileMapMetrics(backup).includes(item.metric)) item.backupIntervalSeconds = backup.intervalSeconds;
  }
  return series;
}

export interface Gap {
  from: number;
  to: number;
  seconds: number;
}

/**
 * Huecos mayores que `maxGapSeconds` en una serie de instantes (ms, ordenados),
 * contando también el principio y el final de la ventana.
 */
export function findGaps(
  timestamps: readonly number[],
  windowFrom: number,
  windowTo: number,
  maxGapSeconds: number,
): Gap[] {
  const edges = [windowFrom, ...timestamps, windowTo];
  const gaps: Gap[] = [];
  for (let index = 1; index < edges.length; index++) {
    const from = edges[index - 1] ?? windowFrom;
    const to = edges[index] ?? windowTo;
    const seconds = (to - from) / 1000;
    if (seconds > maxGapSeconds) gaps.push({ from, to, seconds });
  }
  return gaps;
}

export interface StateChange {
  /** ms */
  at: number;
  state: SourceState;
}

export interface NetworkDownInGap {
  /** Segundos del hueco con la red del equipo caída. */
  seconds: number;
  /** Cuándo acabó (dentro del hueco) el último tramo sin red; `null` si no hubo ninguno. */
  lastEndedAt: number | null;
}

/**
 * Cuánto de un hueco pasó la fuente sin red (D-70). Cada cambio de estado vale
 * hasta el siguiente; antes del primero, el estado no se conoce.
 */
export function networkDownInGap(gap: Gap, changes: readonly StateChange[]): NetworkDownInGap {
  let milliseconds = 0;
  let lastEndedAt: number | null = null;
  changes.forEach((change, index) => {
    if (change.state !== 'network-down') return;
    const start = Math.max(change.at, gap.from);
    const end = Math.min(changes[index + 1]?.at ?? Number.POSITIVE_INFINITY, gap.to);
    if (end <= start) return;
    milliseconds += end - start;
    lastEndedAt = end;
  });
  return { seconds: milliseconds / 1000, lastEndedAt };
}

export interface ExternalGap {
  networkSeconds: number;
  /** Desde que volvió la red hasta el siguiente dato; `null` si al final de la ventana seguía sin red. */
  recoverySeconds: number | null;
}

/**
 * Un hueco es ajeno al sistema si faltó la red del equipo y el resto del hueco
 * (detectar el corte y volver a leer) no pasa de `maxRecoverySeconds` (D-70).
 */
export function externalGap(
  gap: Gap,
  changes: readonly StateChange[],
  maxRecoverySeconds: number,
  windowTo: number,
): ExternalGap | null {
  const network = networkDownInGap(gap, changes);
  if (network.seconds <= 0 || gap.seconds - network.seconds > maxRecoverySeconds) return null;
  // Un corte que sigue al final de la ventana aún no se ha recuperado.
  const recoverySeconds = network.lastEndedAt === windowTo ? null : (gap.to - (network.lastEndedAt ?? gap.to)) / 1000;
  return { networkSeconds: network.seconds, recoverySeconds };
}
