// Integración con TimescaleDB, en una base propia del motor (sri_test_engine).
// Se salta si no hay Postgres (pnpm infra:up). Los datos se escriben con el
// mismo MeasurementWriter que usa la ingesta.
import { MeasurementWriter, migrate } from '@sri/collector';
import { openTestDatabase } from '@sri/collector/test-database';
import type { SourceState } from '@sri/connectors';
import { WHOLE_BUILDING, type Reading } from '@sri/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RULE_CAPABILITIES } from '../capabilities.ts';
import { CollectorSource } from './collector-source.ts';

const database = await openTestDatabase('sri_test_engine');
afterAll(() => database?.end());
const source = database ? new CollectorSource(database) : undefined;

const BUILDING = 'seville-house';
const at = (clock: string) => `2026-11-21T${clock}:00.000Z`;
const ms = (clock: string) => Date.parse(at(clock));

const reading = (overrides: Partial<Reading>): Reading => ({
  ts: at('10:00'),
  building: BUILDING,
  zone: 'living_room',
  installation: 'living_room_environment',
  installationType: 'environment_sensor',
  metric: 'temperature',
  value: 21,
  unit: '°C',
  origin: 'measured',
  quality: 'ok',
  ...overrides,
});

beforeAll(async () => {
  if (!database) return;
  await migrate(database);
  const writer = new MeasurementWriter(database, { flushMilliseconds: 60_000 });
  writer.add(reading({ ts: at('09:50'), value: 20 }));
  writer.add(reading({ ts: at('09:55'), value: 20.5 }));
  writer.add(reading({ ts: at('10:00'), value: 21 }));
  writer.add(reading({ ts: at('10:05'), value: 21.5, quality: 'suspect' }));
  writer.add(reading({ ts: at('11:00'), value: 22 }));
  writer.add(reading({ origin: 'simulated', value: 19 }));
  writer.add(reading({ zone: 'kitchen', installation: 'kitchen_environment' }));
  writer.add(reading({ zone: 'bedroom', installation: 'bedroom_environment' }));
  const power = { metric: 'power', unit: 'W', value: 900 } as const;
  writer.add(reading({ ...power, installation: 'living_room_ac', installationType: 'ducted_ac' }));
  writer.add(
    reading({ ...power, zone: 'kitchen', installation: 'kitchen_heater', installationType: 'heating_emitter' }),
  );
  const pv = {
    zone: WHOLE_BUILDING,
    installation: 'inverter',
    installationType: 'pv_inverter',
    metric: 'pv_power',
  } as const;
  writer.add(reading({ ...pv, unit: 'W', value: 1500 }));
  writer.add(reading({ ...pv, building: 'sim-building-2', unit: 'W', value: 3000 }));

  const state = (building: string, installation: string, clock: string, sourceState: SourceState) =>
    writer.addSourceState({ at: at(clock), building, installation, connector: 'modbus-tcp', state: sourceState });
  state(BUILDING, 'inverter', '08:00', 'reading');
  state(BUILDING, 'inverter', '09:00', 'network-down');
  state(BUILDING, 'inverter', '10:30', 'reading');
  state(BUILDING, 'inverter', '12:00', 'network-down');
  state(BUILDING, 'meter', '10:45', 'device-down');
  state('sim-building-2', 'inverter', '10:15', 'unknown-down');
  await writer.flush();
});

describe.skipIf(!database)('CollectorSource', () => {
  const servedByAc = { zones: ['living_room', 'kitchen'], equipment: 'living_room_ac' };

  it('findPoints: las zonas que sirve el equipo, con el origen de cada punto', async () => {
    const points = await source!.findPoints(BUILDING, RULE_CAPABILITIES['H-1a'][0], servedByAc);
    expect(points.map((point) => [point.installation, point.origin])).toEqual([
      ['living_room_environment', 'measured'],
      ['living_room_environment', 'simulated'],
      ['kitchen_environment', 'measured'],
    ]);
    expect(points[0]).toMatchObject({ zone: 'living_room', installationType: 'environment_sensor', unit: '°C' });
  });

  it('findPoints: de un equipo, solo sus propias series; del edificio, solo las de ese edificio', async () => {
    const equipment = await source!.findPoints(BUILDING, RULE_CAPABILITIES['DE-2'][1], servedByAc);
    expect(equipment.map((point) => point.installation)).toEqual(['living_room_ac']);
    const pv = await source!.findPoints(BUILDING, RULE_CAPABILITIES['E-4'][0], { zones: ['bedroom'] });
    expect(pv.map((point) => [point.installation, point.metric])).toEqual([['inverter', 'pv_power']]);
  });

  it('getSeries: la ventana [from, to) más el último valor anterior, con su calidad', async () => {
    const [point] = await source!.findPoints(BUILDING, RULE_CAPABILITIES['H-1a'][0], { zones: ['living_room'] });
    const series = await source!.getSeries(point!, ms('10:00'), ms('11:00'));
    expect(series.point.origin).toBe('measured');
    expect(series.samples).toEqual([
      { ts: ms('09:55'), value: 20.5, quality: 'ok' },
      { ts: ms('10:00'), value: 21, quality: 'ok' },
      { ts: ms('10:05'), value: 21.5, quality: 'suspect' },
    ]);
    expect((await source!.getSeries(point!, ms('08:00'), ms('09:55'))).samples).toEqual([
      { ts: ms('09:50'), value: 20, quality: 'ok' },
    ]);
  });

  it('getSourceStates: el estado vigente al empezar y los cambios hasta el final', async () => {
    const changes = await source!.getSourceStates(BUILDING, ms('10:00'), ms('12:00'));
    expect(Object.fromEntries(changes)).toEqual({
      inverter: [
        { at: ms('09:00'), state: 'network-down' },
        { at: ms('10:30'), state: 'reading' },
      ],
      meter: [{ at: ms('10:45'), state: 'device-down' }],
    });
  });
});
