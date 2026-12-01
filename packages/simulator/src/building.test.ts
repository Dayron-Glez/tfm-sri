import { loadProfile, loadScenario, type Metric } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { BuildingSimulation } from './building.ts';

const profile = loadProfile('seville-house');
const scenario = loadScenario('basic_house');
const MONDAY_MIDNIGHT = Date.parse('2026-11-30T00:00:00Z');

/** Simula en pasos de un minuto y devuelve una serie por cada (instalación, métrica). */
function simulateMinutes(hours: number, requested: [installationId: string, metric: Metric][], seed = 7): number[][] {
  const simulation = new BuildingSimulation({ profile, scenario, startTime: MONDAY_MIDNIGHT, seed });
  const series = requested.map(() => [] as number[]);
  for (let minute = 0; minute < hours * 60; minute++) {
    simulation.step(60);
    requested.forEach(([installationId, metric], index) => {
      series[index]!.push(simulation.value(installationId, metric) ?? Number.NaN);
    });
  }
  return series;
}

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

describe('BuildingSimulation (basic_house)', () => {
  it('es determinista con la misma semilla', () => {
    const first = simulateMinutes(24, [['office_environment', 'temperature']]);
    const second = simulateMinutes(24, [['office_environment', 'temperature']]);
    expect(first).toEqual(second);
  });

  it('da valores físicamente plausibles durante una semana', () => {
    const [officeTemperature, livingRoomCo2, radiation, pv, grid, load] = simulateMinutes(7 * 24, [
      ['office_environment', 'temperature'],
      ['living_room_environment', 'co2'],
      ['weather', 'solar_radiation'],
      ['inverter', 'pv_power'],
      ['inverter', 'grid_power'],
      ['inverter', 'load_power'],
    ]);
    expect(Math.min(...officeTemperature!)).toBeGreaterThan(5);
    expect(Math.max(...officeTemperature!)).toBeLessThan(30);
    expect(Math.min(...livingRoomCo2!)).toBeGreaterThanOrEqual(400);
    expect(Math.max(...livingRoomCo2!)).toBeLessThan(2500);
    expect(Math.max(...radiation!)).toBeLessThan(800);
    expect(Math.min(...radiation!)).toBe(0);
    expect(Math.max(...pv!)).toBeLessThanOrEqual(5000);
    pv!.forEach((pvWatts, index) => expect(load![index]).toBeCloseTo(pvWatts + grid![index]!, 6));
  });

  it('el calefactor del baño se enciende alguna vez y su potencia lo refleja', () => {
    const [state, power] = simulateMinutes(3 * 24, [
      ['bathroom_f2_heater', 'state'],
      ['bathroom_f2_heater', 'power'],
    ]);
    expect(state!.some((value) => value === 1)).toBe(true);
    state!.forEach((value, index) => expect(power![index]! > 100).toBe(value === 1));
  });

  it('la lavadora hace algún ciclo en una semana y su energía solo crece', () => {
    const [power, energy] = simulateMinutes(7 * 24, [
      ['washing_machine', 'power'],
      ['washing_machine', 'energy'],
    ]);
    expect(Math.max(...power!)).toBeGreaterThan(1500);
    energy!.slice(1).forEach((value, index) => expect(value).toBeGreaterThanOrEqual(energy![index]!));
  });

  it('los contadores de la red cuadran el balance: FV + importado = consumo + exportado', () => {
    const [pvEnergy, imported, exported] = simulateMinutes(7 * 24, [
      ['inverter', 'energy'],
      ['inverter', 'grid_import_energy'],
      ['inverter', 'grid_export_energy'],
    ]);
    for (const counter of [imported!, exported!]) {
      counter.slice(1).forEach((value, index) => expect(value).toBeGreaterThanOrEqual(counter[index]!));
    }
    expect(exported!.at(-1)).toBeGreaterThan(0);
    // Consumo de la semana integrando la potencia de la carga, paso a paso.
    const [load] = simulateMinutes(7 * 24, [['inverter', 'load_power']]);
    const loadKwh = load!.reduce((total, watts) => total + watts / 60_000, 0);
    expect(pvEnergy!.at(-1)! + imported!.at(-1)! - exported!.at(-1)!).toBeCloseTo(loadKwh, 6);
  });

  it('al salir del baño, a veces se abre la ventana para ventilar', () => {
    const [occupancy, contact] = simulateMinutes(7 * 24, [
      ['bathroom_f2_environment', 'occupancy'],
      ['bathroom_f2_environment', 'contact'],
    ]);
    const exits = occupancy!.flatMap((value, minute) =>
      minute > 0 && occupancy![minute - 1] === 1 && value === 0 ? [minute] : [],
    );
    const ventilated = exits.filter((minute) => contact![minute] === 0 && contact![minute - 1] === 1);
    expect(exits.length).toBeGreaterThan(7);
    expect(ventilated.length).toBeGreaterThan(0);
    expect(ventilated.length).toBeLessThan(exits.length);
  });

  it('un equipo calienta todas las zonas que sirve (salón y cocina, H-1a)', () => {
    const [state, livingRoom, kitchen] = simulateMinutes(3 * 24, [
      ['ducted_ac_f0', 'state'],
      ['living_room_environment', 'temperature'],
      ['kitchen_environment', 'temperature'],
    ]);
    expect(state!.some((value) => value === 1)).toBe(true);
    // Mediana: abrir la ventana de una sola zona da picos cortos de varios grados (D-17).
    const differences = livingRoom!.map((temperature, index) => Math.abs(temperature - kitchen![index]!));
    expect(median(differences)).toBeLessThan(0.5);
  });

  it('rechaza niveles que el simulador aún no implementa', () => {
    const unsupported = { ...scenario, levels: { 'L-1a': 2 } };
    expect(() => new BuildingSimulation({ profile, scenario: unsupported, startTime: MONDAY_MIDNIGHT })).toThrow(
      /no está implementado/,
    );
  });
});

describe('tiempo exterior real (modo híbrido, D-28)', () => {
  it('usa el que recibe en lugar del sintético', () => {
    const real = { temperature: 3.5, solarRadiation: 420 };
    const simulation = new BuildingSimulation({ profile, scenario, startTime: MONDAY_MIDNIGHT, outdoor: () => real });
    simulation.step(60);
    expect(simulation.value('weather', 'temperature')).toBe(3.5);
    expect(simulation.value('weather', 'solar_radiation')).toBe(420);
  });

  it('vuelve al sintético si no hay dato real', () => {
    const simulation = new BuildingSimulation({
      profile,
      scenario,
      startTime: MONDAY_MIDNIGHT,
      outdoor: () => undefined,
    });
    simulation.step(60);
    expect(simulation.value('weather', 'temperature')).toBeGreaterThan(-5);
    expect(simulation.value('weather', 'solar_radiation')).toBe(0); // medianoche
  });
});
