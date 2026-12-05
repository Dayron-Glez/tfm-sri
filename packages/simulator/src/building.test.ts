import {
  loadProfile,
  loadScenario,
  ProfileSchema,
  loadScenarioDiary,
  parseScenarioDiary,
  type Metric,
  type Scenario,
} from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { BuildingSimulation } from './building.ts';

const profile = loadProfile('seville-house');
const scenario = loadScenario('basic_house');
const MONDAY_MIDNIGHT = Date.parse('2026-11-30T00:00:00Z');

/**
 * Simula en pasos de un minuto y devuelve una serie por cada (instalación, métrica).
 * `levels` cambia algunos niveles de basic_house.
 */
function simulateMinutes(
  hours: number,
  requested: [installationId: string, metric: Metric][],
  levels: Record<string, number> = {},
  seed = 7,
): number[][] {
  const simulation = new BuildingSimulation({
    profile,
    scenario: { ...scenario, levels: { ...scenario.levels, ...levels } },
    startTime: MONDAY_MIDNIGHT,
    seed,
  });
  const series = requested.map(() => [] as number[]);
  for (let minute = 0; minute < hours * 60; minute++) {
    simulation.step(60);
    requested.forEach(([installationId, metric], index) => {
      series[index]!.push(simulation.value(installationId, metric) ?? Number.NaN);
    });
  }
  return series;
}

const quantile = (values: number[], share: number): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length * share)]!;
const median = (values: number[]): number => quantile(values, 0.5);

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
    const unsupported = { ...scenario, levels: { 'L-1a': 3 } };
    expect(() => new BuildingSimulation({ profile, scenario: unsupported, startTime: MONDAY_MIDNIGHT })).toThrow(
      /no está implementado/,
    );
  });
});

describe('BuildingSimulation (niveles de smart_house)', () => {
  // La muestra `minute` es la del final de ese minuto; en Madrid, una hora más que en UTC en invierno.
  const localMinuteOfDay = (minute: number) => (minute + 1 + 60) % 1440;
  const localDay = (minute: number) => Math.floor((minute + 1 + 60) / 1440);
  /** Minutos con la ventana del baño abierta desde el minuto anterior y el calefactor en marcha. */
  const openWithHeaterOn = (levels: Record<string, number>) => {
    const [contact, heater] = simulateMinutes(
      7 * 24,
      [
        ['bathroom_f2_environment', 'contact'],
        ['bathroom_f2_heater', 'state'],
      ],
      levels,
    );
    return contact!.filter((value, minute) => value === 0 && contact![minute - 1] === 0 && heater![minute] === 1)
      .length;
  };

  it('smart_house se puede simular', () => {
    const smart = loadScenario('smart_house');
    expect(() => new BuildingSimulation({ profile, scenario: smart, startTime: MONDAY_MIDNIGHT })).not.toThrow();
  });

  it('H-1a 2: cada zona que sirve el equipo se queda en la consigna de su termostato', () => {
    const [livingRoom, kitchen] = simulateMinutes(
      4 * 24,
      [
        ['living_room_environment', 'temperature'],
        ['kitchen_environment', 'temperature'],
      ],
      { 'H-1a': 2, 'MC-3': 1 },
    );
    const daytime = (minute: number) =>
      minute >= 24 * 60 && localMinuteOfDay(minute) >= 9 * 60 && localMinuteOfDay(minute) < 23 * 60;
    const living = livingRoom!.filter((_, minute) => daytime(minute));
    const kitchenDaytime = kitchen!.filter((_, minute) => daytime(minute));
    // Consignas: salón 21 °C y cocina 18 °C; en las horas frías el equipo no llega del todo.
    // El termostato solo calienta: en una semana templada, la cocina queda por encima de la suya
    // y la diferencia con el salón se acorta (sin control por estancia, no llega a 0,5 °C).
    expect(Math.abs(median(living) - 21)).toBeLessThan(1);
    expect(quantile(kitchenDaytime, 0.1)).toBeGreaterThan(18 - 1);
    expect(median(living.map((temperature, index) => temperature - kitchenDaytime[index]!))).toBeGreaterThan(1);
  });

  it('MC-3 1: el programa enciende el equipo a la misma hora cada día y nunca fuera de su tramo', () => {
    const [heater] = simulateMinutes(4 * 24, [['bathroom_f2_heater', 'state']], { 'MC-3': 1 });
    const firstOnByDay = new Map<number, number>();
    heater!.forEach((state, minute) => {
      if (state === 1 && !firstOnByDay.has(localDay(minute)))
        firstOnByDay.set(localDay(minute), localMinuteOfDay(minute));
    });
    // Baño: primer uso de un día laborable a las 7:15, 30 min antes; último, hasta las 22:00.
    expect([...firstOnByDay.values()]).toEqual([405, 405, 405, 405]);
    heater!.forEach((state, minute) => {
      if (state === 1) expect(localMinuteOfDay(minute) >= 405 && localMinuteOfDay(minute) < 1320).toBe(true);
    });
  });

  it('DE-2 1: abrir la ventana de una zona servida para el equipo; en el nivel 0, sigue', () => {
    expect(openWithHeaterOn({ 'MC-3': 1 })).toBeGreaterThan(10);
    expect(openWithHeaterOn({ 'MC-3': 1, 'DE-2': 1 })).toBe(0);
  });

  it('L-1a 2: el detector enciende la luz al entrar a oscuras y la apaga a los 5 min de irse', () => {
    const lightBehaviour = (levels: Record<string, number>) => {
      const [occupancy, light, illuminance] = simulateMinutes(
        14 * 24, // en una semana puede no olvidarse la luz ninguna vez
        [
          ['living_room_environment', 'occupancy'],
          ['living_room_light', 'state'],
          ['living_room_environment', 'illuminance'],
        ],
        levels,
      );
      // Con la luz apagada, la iluminancia es solo la natural.
      const darkWithLightOff = occupancy!.filter(
        (value, minute) => value === 1 && light![minute] === 0 && illuminance![minute]! < 80,
      ).length;
      const onLongAfterLeaving = light!.filter(
        (state, minute) =>
          state === 1 && minute >= 6 && occupancy!.slice(minute - 6, minute + 1).every((value) => value === 0),
      ).length;
      return { darkWithLightOff, onLongAfterLeaving };
    };
    const manual = lightBehaviour({});
    expect(manual.darkWithLightOff).toBeGreaterThan(0);
    expect(manual.onLongAfterLeaving).toBeGreaterThan(0);
    expect(lightBehaviour({ 'L-1a': 2 })).toEqual({ darkWithLightOff: 0, onLongAfterLeaving: 0 });
  });

  it('L-2 3: con la luz encendida, la regulación mantiene la iluminancia de la lámpara a oscuras', () => {
    const litIlluminance = (levels: Record<string, number>) => {
      const [light, illuminance] = simulateMinutes(
        7 * 24,
        [
          ['living_room_light', 'state'],
          ['living_room_environment', 'illuminance'],
        ],
        levels,
      );
      return illuminance!.filter((_, minute) => light![minute] === 1);
    };
    // A pleno brillo, la lámpara da 250 lux; sin regulación, la luz natural se suma.
    expect(Math.max(...litIlluminance({}))).toBeGreaterThan(260);
    const dimmed = litIlluminance({ 'L-2': 3 });
    expect(dimmed.length).toBeGreaterThan(0);
    dimmed.forEach((lux) => expect(lux).toBeCloseTo(250, 6));
  });

  it('E-4 1: la lavadora empieza a la misma hora cada día que se lava; en el nivel 0, a horas distintas', () => {
    const cycleStarts = (levels: Record<string, number>) => {
      const [power] = simulateMinutes(14 * 24, [['washing_machine', 'power']], levels);
      return power!.flatMap((watts, minute) =>
        minute > 0 && watts > 1500 && power![minute - 1]! < 1500 ? [localMinuteOfDay(minute)] : [],
      );
    };
    expect(new Set(cycleStarts({})).size).toBeGreaterThan(1);
    const scheduled = cycleStarts({ 'E-4': 1 });
    expect(scheduled.length).toBeGreaterThan(1);
    expect(new Set(scheduled)).toEqual(new Set([12 * 60]));
  });

  it('V-1a 3: la ventilación según el CO₂ lo mantiene acotado con la zona ocupada', () => {
    const [manual] = simulateMinutes(7 * 24, [['living_room_environment', 'co2']]);
    const [demand] = simulateMinutes(7 * 24, [['living_room_environment', 'co2']], { 'V-1a': 3 });
    expect(Math.max(...manual!)).toBeGreaterThan(1000);
    expect(Math.max(...demand!)).toBeLessThan(900);
  });
});

describe('BuildingSimulation (diario, escenario journal, D-92)', () => {
  const HEADER = 'desde;hasta;edificio;zona;servicio;nivel_esperado;descripcion';
  const journal = { ...scenario, id: 'journal', diary: true };
  const localMinuteOfDay = (minute: number) => (minute + 1 + 60) % 1440;
  const localDay = (minute: number) => Math.floor((minute + 1 + 60) / 1440);

  function simulateJournal(days: number, requested: [string, Metric][], rows: string[]): number[][] {
    const diary = parseScenarioDiary([HEADER, ...rows].join('\n'), 'test');
    const simulation = new BuildingSimulation({
      profile,
      scenario: journal,
      diary,
      startTime: MONDAY_MIDNIGHT,
      seed: 7,
    });
    const series = requested.map(() => [] as number[]);
    for (let minute = 0; minute < days * 24 * 60; minute++) {
      simulation.step(60);
      requested.forEach(([installationId, metric], index) => {
        series[index]!.push(simulation.value(installationId, metric) ?? Number.NaN);
      });
    }
    return series;
  }

  it('cambia el nivel en la fecha del diario: E-4 1 solo la segunda semana', () => {
    const [power] = simulateJournal(
      14,
      [['washing_machine', 'power']],
      ['2026-12-07;2026-12-13;seville-house;*;E-4;1;lavadora programada'],
    );
    const starts = power!.flatMap((watts, minute) =>
      minute > 0 && watts > 1500 && power![minute - 1]! < 1500 ? [minute] : [],
    );
    const firstWeek = starts.filter((minute) => localDay(minute) < 7).map(localMinuteOfDay);
    const secondWeek = starts.filter((minute) => localDay(minute) >= 7).map(localMinuteOfDay);
    expect(firstWeek.length).toBeGreaterThan(0);
    expect(firstWeek).not.toContain(12 * 60);
    expect(secondWeek.length).toBeGreaterThan(1);
    expect(new Set(secondWeek)).toEqual(new Set([12 * 60]));
  });

  it('el nivel de una zona solo cambia lo que está en ella: L-1a 2 en otra zona deja la luz del salón a mano', () => {
    const forgottenMinutes = (zone: string) => {
      const [occupancy, light] = simulateJournal(
        14,
        [
          ['living_room_environment', 'occupancy'],
          ['living_room_light', 'state'],
        ],
        [`2026-11-30;2026-12-13;seville-house;${zone};L-1a;2;detector`],
      );
      return light!.filter(
        (state, minute) =>
          state === 1 && minute >= 6 && occupancy!.slice(minute - 6, minute + 1).every((value) => value === 0),
      ).length;
    };
    expect(forgottenMinutes('office')).toBeGreaterThan(0);
    expect(forgottenMinutes('living_room')).toBe(0);
  });

  it('journal se puede simular con el diario de la campaña', () => {
    const campaign = { profile, scenario: loadScenario('journal'), diary: loadScenarioDiary() };
    expect(() => new BuildingSimulation({ ...campaign, startTime: MONDAY_MIDNIGHT })).not.toThrow();
  });

  it('exige el diario y rechaza sus niveles no implementados', () => {
    expect(() => new BuildingSimulation({ profile, scenario: journal, startTime: MONDAY_MIDNIGHT })).toThrow(/diario/);
    const diary = parseScenarioDiary(`${HEADER}\n2026-12-01;2026-12-02;seville-house;*;L-1a;3;x`, 'test');
    expect(() => new BuildingSimulation({ profile, scenario: journal, diary, startTime: MONDAY_MIDNIGHT })).toThrow(
      /no está implementado/,
    );
  });

  it('el diario de otro edificio no cuenta', () => {
    const diary = parseScenarioDiary(`${HEADER}\n2026-12-01;2026-12-02;other;*;L-1a;3;x`, 'test');
    expect(
      () => new BuildingSimulation({ profile, scenario: journal, diary, startTime: MONDAY_MIDNIGHT }),
    ).not.toThrow();
  });
});

describe('BuildingSimulation (condiciones y cambios por día, D-94)', () => {
  const localMinuteOfDay = (minute: number) => (minute + 1 + 60) % 1440;
  const localDay = (minute: number) => Math.floor((minute + 1 + 60) / 1440);
  const OVERCAST = { clear: 0, partlyCloudy: 0, overcast: 1 };
  const CLEAR = { clear: 1, partlyCloudy: 0, overcast: 0 };

  function simulateScenario(
    days: number,
    requested: [string, Metric][],
    overrides: Partial<Pick<Scenario, 'conditions' | 'changes' | 'levels'>>,
  ): number[][] {
    const simulation = new BuildingSimulation({
      profile,
      scenario: { ...scenario, ...overrides },
      startTime: MONDAY_MIDNIGHT,
      seed: 7,
    });
    const series = requested.map(() => [] as number[]);
    for (let minute = 0; minute < days * 24 * 60; minute++) {
      simulation.step(60);
      requested.forEach(([installationId, metric], index) => {
        series[index]!.push(simulation.value(installationId, metric) ?? Number.NaN);
      });
    }
    return series;
  }

  const dailyMax = (values: number[]) =>
    values.reduce<number[]>((maxima, value, minute) => {
      const day = localDay(minute);
      maxima[day] = Math.max(maxima[day] ?? 0, value);
      return maxima;
    }, []);

  it('cambia el cielo desde el día indicado: despejado y después cubierto', () => {
    const [radiation] = simulateScenario(6, [['weather', 'solar_radiation']], {
      changes: [
        { fromDay: 1, levels: {}, sky: CLEAR },
        { fromDay: 4, levels: {}, sky: OVERCAST },
      ],
    });
    const maxima = dailyMax(radiation!);
    for (const day of [0, 1, 2]) expect(maxima[day]!, `día ${day + 1}`).toBeGreaterThan(300);
    for (const day of [3, 4, 5]) expect(maxima[day]!, `día ${day + 1}`).toBeLessThan(0.25 * maxima[0]!);
  });

  it('cambia el nivel desde el día indicado: E-4 0 la primera semana y 1 la segunda', () => {
    const [power] = simulateScenario(14, [['washing_machine', 'power']], {
      changes: [{ fromDay: 8, levels: { 'E-4': 1 } }],
    });
    const starts = power!.flatMap((watts, minute) =>
      minute > 0 && watts > 1500 && power![minute - 1]! < 1500 ? [minute] : [],
    );
    const firstWeek = starts.filter((minute) => localDay(minute) < 7).map(localMinuteOfDay);
    const secondWeek = starts.filter((minute) => localDay(minute) >= 7).map(localMinuteOfDay);
    expect(firstWeek.length).toBeGreaterThan(0);
    expect(firstWeek).not.toContain(12 * 60);
    expect(secondWeek.length).toBeGreaterThan(1);
    expect(new Set(secondWeek)).toEqual(new Set([12 * 60]));
  });

  it('con más dispersión, la hora de entrada a una zona cambia más de un día a otro', () => {
    const entrySpread = (occupancyJitterMinutes: number) => {
      const [occupancy] = simulateScenario(14, [['bedroom_f3_environment', 'occupancy']], {
        conditions: { occupancyJitterMinutes, skippedRangeChance: 0 },
      });
      // La primera entrada de cada día laborable: la franja de la mañana.
      const firstEntries = new Map<number, number>();
      occupancy!.forEach((value, minute) => {
        const day = localDay(minute);
        if (minute > 0 && value === 1 && occupancy![minute - 1] === 0 && !firstEntries.has(day)) {
          firstEntries.set(day, localMinuteOfDay(minute));
        }
      });
      const weekdays = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].flatMap((day) => firstEntries.get(day) ?? []);
      return Math.max(...weekdays) - Math.min(...weekdays);
    };
    expect(entrySpread(60)).toBeGreaterThan(entrySpread(5));
  });

  it('rechaza un nivel no implementado en un cambio', () => {
    expect(
      () =>
        new BuildingSimulation({
          profile,
          scenario: { ...scenario, changes: [{ fromDay: 2, levels: { 'L-1a': 3 } }] },
          startTime: MONDAY_MIDNIGHT,
        }),
    ).toThrow(/no está implementado/);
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

describe('batería del edificio 2 (E-3, D-46)', () => {
  const building2 = loadProfile('sim-building-2');
  /** Tres días a paso de un minuto: potencia de la batería, su carga, la FV y la red. */
  function simulateBattery(level: number) {
    const simulation = new BuildingSimulation({
      profile: building2,
      scenario: { ...scenario, levels: { ...scenario.levels, 'E-3': level } },
      startTime: MONDAY_MIDNIGHT,
      seed: 11,
    });
    const samples: { battery: number; soc: number; pv: number; grid: number; load: number; minute: number }[] = [];
    for (let minute = 0; minute < 3 * 24 * 60; minute++) {
      simulation.step(60);
      samples.push({
        battery: simulation.value('battery', 'battery_power') ?? Number.NaN,
        soc: simulation.value('battery', 'battery_soc') ?? Number.NaN,
        pv: simulation.value('inverter', 'pv_power') ?? Number.NaN,
        grid: simulation.value('inverter', 'grid_power') ?? Number.NaN,
        load: simulation.value('inverter', 'load_power') ?? Number.NaN,
        minute,
      });
    }
    return samples;
  }

  it('E-3 3: carga solo con excedente de la FV, sin importar de la red, y descarga cuando falta', () => {
    const samples = simulateBattery(3);
    const charging = samples.filter((sample) => sample.battery > 0);
    const discharging = samples.filter((sample) => sample.battery < 0);
    expect(charging.length).toBeGreaterThan(60);
    expect(discharging.length).toBeGreaterThan(60);
    expect(charging.every((sample) => sample.grid <= 1 && sample.pv > sample.load)).toBe(true);
    expect(discharging.every((sample) => sample.pv < sample.load)).toBe(true);
  });

  it('E-3 1: carga de madrugada desde la red y descarga por la tarde, a 1,5 kW', () => {
    const samples = simulateBattery(1);
    // Hora local de Madrid en invierno: UTC + 1.
    const localMinute = (sample: { minute: number }) => (sample.minute + 1 + 60) % 1440;
    const charging = samples.filter((sample) => sample.battery > 0);
    expect(charging.length).toBeGreaterThan(60);
    expect(charging.every((sample) => localMinute(sample) >= 120 && localMinute(sample) <= 300)).toBe(true);
    expect(charging.every((sample) => sample.grid > 0)).toBe(true);
    expect(Math.max(...samples.map((sample) => Math.abs(sample.battery)))).toBeLessThanOrEqual(1500);
  });

  it('E-3 0: la batería se queda parada', () => {
    expect(simulateBattery(0).every((sample) => sample.battery === 0)).toBe(true);
  });

  it('con dos baterías y E-3 3, se reparten el excedente: ninguna carga importando de la red', () => {
    const twoBatteries = ProfileSchema.parse({
      ...building2,
      installations: [
        ...building2.installations,
        { ...building2.installations.find((installation) => installation.id === 'battery')!, id: 'battery_2' },
      ],
    });
    const simulation = new BuildingSimulation({
      profile: twoBatteries,
      scenario: { ...scenario, levels: { ...scenario.levels, 'E-3': 3 } },
      startTime: Date.parse('2026-06-15T00:00:00Z'),
      seed: 11,
    });
    for (let minute = 0; minute < 2 * 1440; minute++) {
      simulation.step(60);
      const charging =
        (simulation.value('battery', 'battery_power') ?? 0) + (simulation.value('battery_2', 'battery_power') ?? 0);
      if (charging > 0) expect(simulation.value('inverter', 'grid_power')).toBeLessThanOrEqual(1e-6);
    }
  });

  it('el estado de carga se queda entre el 10 % y el 100 %, y la red cuadra con la batería', () => {
    for (const level of [1, 3]) {
      for (const sample of simulateBattery(level)) {
        expect(sample.soc).toBeGreaterThanOrEqual(10 - 1e-9);
        expect(sample.soc).toBeLessThanOrEqual(100 + 1e-9);
        expect(sample.grid).toBeCloseTo(sample.load + sample.battery - sample.pv, 6);
      }
    }
  });
});

describe('termo de ACS y cargador de VE (fase 4b)', () => {
  const base = loadProfile('sim-building-2');
  const withAppliances = ProfileSchema.parse({
    ...base,
    installations: [
      ...base.installations,
      { id: 'dhw', type: 'dhw_heater', zone: '*', origin: 'simulated' },
      { id: 'ev', type: 'ev_charger', zone: '*', origin: 'simulated' },
    ],
  });

  function simulateWeek() {
    const simulation = new BuildingSimulation({
      profile: withAppliances,
      scenario,
      startTime: MONDAY_MIDNIGHT,
      seed: 3,
    });
    const rows: {
      dhw: number;
      dhwState: number;
      ev: number;
      evEnergy: number;
      dhwEnergy: number;
      load: number;
      minute: number;
    }[] = [];
    for (let minute = 0; minute < 7 * 24 * 60; minute++) {
      simulation.step(60);
      rows.push({
        dhw: simulation.value('dhw', 'power') ?? Number.NaN,
        dhwState: simulation.value('dhw', 'state') ?? Number.NaN,
        ev: simulation.value('ev', 'power') ?? Number.NaN,
        dhwEnergy: simulation.value('dhw', 'energy') ?? Number.NaN,
        evEnergy: simulation.value('ev', 'energy') ?? Number.NaN,
        load: simulation.value('inverter', 'load_power') ?? Number.NaN,
        minute,
      });
    }
    return rows;
  }
  const rows = simulateWeek();

  it('el termo calienta tras las duchas a 1,5 kW como mucho y gasta unos kWh al día', () => {
    expect(Math.max(...rows.map((row) => row.dhw))).toBeLessThanOrEqual(1500 + 1e-9);
    const perDay = (rows.at(-1)!.dhwEnergy - rows[0]!.dhwEnergy) / 7;
    expect(perDay).toBeGreaterThan(1);
    expect(perDay).toBeLessThan(5);
  });

  it('el cargador carga por la tarde de los laborables a 7,4 kW, entre 6 y 14 kWh por sesión', () => {
    const localMinute = (row: { minute: number }) => (row.minute + 1 + 60) % 1440;
    const charging = rows.filter((row) => row.ev > 0);
    expect(charging.length).toBeGreaterThan(0);
    expect(Math.max(...charging.map((row) => row.ev))).toBeLessThanOrEqual(7400 + 1e-9);
    // Lunes a viernes, empieza hacia las 19:00.
    const workdayStarts = rows.filter(
      (row, index) => row.ev > 0 && (rows[index - 1]?.ev ?? 0) === 0 && row.minute < 5 * 1440,
    );
    expect(workdayStarts.length).toBe(5);
    for (const start of workdayStarts) expect(Math.abs(localMinute(start) - 19 * 60)).toBeLessThan(180);
    const total = rows.at(-1)!.evEnergy;
    expect(total).toBeGreaterThanOrEqual(5 * 6 - 1e-9);
    expect(total).toBeLessThanOrEqual(7 * 14 + 1e-9);
  });

  it('los dos entran en el consumo del inversor', () => {
    const charging = rows.find((row) => row.ev > 7000)!;
    expect(charging.load).toBeGreaterThan(charging.ev);
  });

  it('la vivienda da los mismos números que antes de la fase 4b: su termo solar es declarativo', () => {
    // Valores de 733638f: basic_house, semilla 7, tres días a paso de un minuto.
    const simulation = new BuildingSimulation({ profile, scenario, startTime: MONDAY_MIDNIGHT, seed: 7 });
    let load = 0;
    for (let minute = 0; minute < 3 * 1440; minute++) {
      simulation.step(60);
      load += simulation.value('inverter', 'load_power') ?? 0;
    }
    expect(load / (3 * 1440)).toBeCloseTo(911.474, 2);
    expect(simulation.value('inverter', 'grid_import_energy')).toBeCloseTo(51.6274, 3);
    expect(simulation.value('solar_dhw', 'power')).toBeUndefined();
  });

  it('el enchufe del termo deja el relé cerrado: lo para su termostato', () => {
    expect(rows.every((row) => row.dhwState === 1)).toBe(true);
    expect(rows.some((row) => row.dhw === 0)).toBe(true);
  });
});
