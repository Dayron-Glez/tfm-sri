// Un `DataSource` en memoria sobre lecturas canónicas, para los tests: hace lo
// mismo que `CollectorSource` sin TimescaleDB. Las lecturas pueden salir del
// backfill del simulador, así que la API se prueba con una vivienda simulada.
import type { StateChange } from '@sri/collector';
import type { Reading, Timestamp } from '@sri/shared';
import type { Capability } from '../capabilities.ts';
import type { Sample } from '../dataset/resample.ts';
import { pointInScope, type DataSource, type PointScope, type StoredPoint, type StoredSeries } from './datasource.ts';

export class ReadingsSource implements DataSource {
  /** Cuántas series se han leído: los tests de la caché lo miran. */
  seriesRequests = 0;
  private readonly points: StoredPoint[] = [];
  private readonly samplesByPoint = new Map<number, Sample[]>();
  private readonly building: string;

  constructor(building: string, readings: readonly Reading[]) {
    this.building = building;
    const idByKey = new Map<string, number>();
    for (const reading of readings) {
      if (reading.building !== building) continue;
      const key = `${reading.installation}/${reading.metric}/${reading.origin}`;
      let id = idByKey.get(key);
      if (id === undefined) {
        id = this.points.length + 1;
        idByKey.set(key, id);
        this.points.push({
          id,
          installation: reading.installation,
          installationType: reading.installationType,
          zone: reading.zone,
          metric: reading.metric,
          origin: reading.origin,
          unit: reading.unit,
        });
        this.samplesByPoint.set(id, []);
      }
      this.samplesByPoint
        .get(id)!
        .push({ ts: Date.parse(reading.ts), value: reading.value, quality: reading.quality ?? 'ok' });
    }
    for (const samples of this.samplesByPoint.values()) samples.sort((first, second) => first.ts - second.ts);
  }

  async findPoints(building: string, capability: Capability, scope?: PointScope): Promise<StoredPoint[]> {
    return building === this.building ? this.points.filter((point) => pointInScope(point, capability, scope)) : [];
  }

  async getSeries(point: StoredPoint, from: Timestamp, to: Timestamp): Promise<StoredSeries> {
    this.seriesRequests += 1;
    const all = this.samplesByPoint.get(point.id) ?? [];
    const before = all.filter((sample) => sample.ts < from).at(-1);
    const inWindow = all.filter((sample) => sample.ts >= from && sample.ts < to);
    return { point, samples: before ? [before, ...inWindow] : inWindow };
  }

  async getSourceStates(): Promise<Map<string, StateChange[]>> {
    return new Map();
  }
}
