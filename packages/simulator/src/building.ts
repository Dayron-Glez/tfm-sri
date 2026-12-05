// Modelo físico y de comportamiento de cualquier edificio, construido desde su
// perfil (PLAN §10.2, D-41). Solo usa el tipo de cada instalación, `serves` y
// el uso de cada zona. Determinista con la semilla: el mismo modelo sirve en
// tiempo real y en el backfill acelerado.
import {
  diaryLevel,
  isHvac,
  localTime,
  type DiaryEntry,
  type Installation,
  type LocalTime,
  type Metric,
  type Profile,
  type Scenario,
  type Timestamp,
  type ZoneUse,
} from '@sri/shared';
import { createRandom, probabilityInStep, type Random } from './random.ts';
import {
  WINTER_MEDITERRANEAN,
  nextDayWeather,
  outdoorTemperature,
  solarHour,
  solarRadiation,
  type Climate,
  type DayWeather,
} from './weather.ts';

// Números de nivel del catálogo (hoja v4.6, D-69). Lo que no está aquí se rechaza (D-38).
const IMPLEMENTED_LEVELS: Record<string, readonly number[]> = {
  'H-1a': [0, 2],
  'MC-3': [0, 1],
  'V-1a': [0, 3],
  'L-1a': [0, 2],
  'L-2': [0, 3],
  'DE-2': [0, 1],
  // 0: sin batería (o parada); 1, a horas fijas desde la red; 3, con el excedente de la FV.
  'E-3': [0, 1, 3],
  'E-4': [0, 1],
};

const THERMAL_TIME_CONSTANT_HOURS = 4;
const OPEN_WINDOW_TIME_CONSTANT_HOURS = 0.5;
/** Una zona sin climatizar queda unos grados por encima del exterior. */
const INTERNAL_GAIN_DEGREES = 3;
/** Cuánto sube el equilibrio de cada zona servida por un equipo encendido. */
const HVAC_HEATING_DEGREES = 10;
const OUTDOOR_CO2_PPM = 420;
const CO2_PPM_PER_PERSON_HOUR = 450;
const AIR_CHANGES_PER_HOUR_CLOSED = 0.5;
const AIR_CHANGES_PER_HOUR_OPEN = 6;
const DAYLIGHT_LUX_PER_WATT_M2 = 0.8;
/** Lo que da una lámpara a pleno brillo. */
const ARTIFICIAL_LIGHT_LUX = 250;
/** Con menos luz natural, quien está en la zona enciende la luz (o el detector, con L-1a 2). */
const DARK_DAYLIGHT_LUX = 80;
/** L-1a 2: el detector apaga la luz este tiempo después de quedarse vacía la zona, como la automatización real (D-78). */
const LIGHT_AUTO_OFF_MINUTES = 5;
/** L-2 3: la regulación no baja la lámpara de este brillo. */
const MINIMUM_DIMMING_PERCENT = 10;
/** E-4 1: la lavadora se programa para empezar a esta hora local, con sol todo el año (D-79). */
const SCHEDULED_WASH_START_MINUTE = 12 * 60;
const PV_SYSTEM_EFFICIENCY = 0.82;
const COMFORT_MINIMUM_TEMPERATURE = 19;
const COMFORT_MAXIMUM_TEMPERATURE = 24;
/** Probabilidad de abrir la ventana unos minutos al salir de una zona, según su uso: el baño se ventila tras la ducha. */
const VENTILATION_ON_LEAVING_CHANCE: Partial<Record<ZoneUse, number>> = { bathroom: 0.5 };
/** H-1a 2: consigna del termostato de cada estancia, según su uso. */
const ROOM_SETPOINT_BY_USE: Record<ZoneUse, number> = {
  living: 21,
  kitchen: 18,
  bedroom: 18,
  bathroom: 22,
  office: 21,
  other: 18,
};
const THERMOSTAT_HYSTERESIS_DEGREES = 0.5;
/** DE-2 1: lo que tarda la automatización en parar el equipo desde que se abre la ventana. */
const WINDOW_REACTION_SECONDS = 60;
/** MC-3 1: el programa enciende el equipo este tiempo antes del primer uso habitual de las zonas que sirve. */
const PROGRAM_PREHEAT_MINUTES = 30;
/** V-1a 3: la ventilación central sube el caudal cuando el CO₂ de alguna zona pasa de la consigna. */
const DEMAND_VENTILATION_SETPOINT_PPM = 700;
const DEMAND_VENTILATION_PPM_PER_AIR_CHANGE = 100;
const DEMAND_VENTILATION_MAX_AIR_CHANGES = 3;
const DEFAULT_RATED_POWER_WATTS: Partial<Record<Installation['type'], number>> = {
  split_ac: 900,
  ducted_ac: 2500,
  heat_pump: 2000,
  heating_emitter: 1500,
  lighting_circuit: 9,
  pv_inverter: 5000,
  battery: 3000,
  dhw_heater: 1500,
  ev_charger: 7400,
};
/** Termo de ACS: lo que se gasta en cada ducha y lo que pierde el depósito. */
const DHW_SHOWER_KWH = 1.2;
const DHW_STANDBY_LOSS_KWH_PER_HOUR = 0.05;
/** El termostato del termo arranca cuando falta tanto calor en el depósito. */
const DHW_RESTART_DEFICIT_KWH = 0.4;
/** Duchas: por la mañana y por la noche, si hay alguien en casa. */
const DHW_SHOWER_MINUTES = [7 * 60 + 15, 21 * 60 + 30] as const;
/** Vehículo eléctrico: llega a casa por la tarde en días laborables, y a veces el fin de semana. */
const EV_WORKDAY_ARRIVAL_MINUTE = 19 * 60;
const EV_ARRIVAL_JITTER_MINUTES = 45;
const EV_WEEKEND_SESSION_CHANCE = 0.4;
const EV_SESSION_KWH: [minimum: number, maximum: number] = [6, 14];
/** Capacidad útil de una batería doméstica (LUNA2000 de 10 kWh). */
const BATTERY_CAPACITY_KWH = 10;
const BATTERY_MIN_SOC_PERCENT = 10;
const BATTERY_MAX_SOC_PERCENT = 100;
/** E-3 1: carga desde la red de madrugada y descarga por la tarde, sin mirar la FV. */
const BATTERY_TIMED_CHARGE: MinuteRange = [2 * 60, 5 * 60];
const BATTERY_TIMED_DISCHARGE: MinuteRange = [18 * 60, 22 * 60];
const BATTERY_TIMED_WATTS = 1500;
/** Por debajo de esto, el excedente o la falta de FV no mueve la batería. */
const BATTERY_DEADBAND_WATTS = 50;

type HourRange = [startHour: number, endHour: number];
type MinuteRange = [startMinute: number, endMinute: number];

const OCCUPANCY_BY_USE: Record<ZoneUse, { workday: HourRange[]; weekend: HourRange[] }> = {
  living: {
    workday: [
      [14, 15.5],
      [20, 23.5],
    ],
    weekend: [
      [10.5, 13.5],
      [16, 23.5],
    ],
  },
  kitchen: {
    workday: [
      [7.5, 8],
      [13.5, 14.25],
      [20.5, 21.25],
    ],
    weekend: [
      [9.5, 10.25],
      [13.75, 14.75],
      [20.75, 21.5],
    ],
  },
  bedroom: {
    workday: [
      [7, 7.5],
      [22.5, 23.75],
    ],
    weekend: [
      [9, 9.75],
      [23, 23.9],
    ],
  },
  // Ratos cortos: la ducha de la mañana y la de la noche.
  bathroom: {
    workday: [
      [7.25, 7.75],
      [21.5, 22],
    ],
    weekend: [
      [9.5, 10],
      [21.75, 22.25],
    ],
  },
  office: {
    workday: [
      [9, 14],
      [16, 19],
    ],
    weekend: [[11, 12.5]],
  },
  other: { workday: [], weekend: [] },
};

interface ZoneState {
  use: ZoneUse;
  temperature: number;
  humidity: number;
  co2: number;
  occupied: boolean;
  windowOpenedAt: Timestamp | null;
  windowOpenUntil: Timestamp | null;
  illuminance: number;
}

interface ApplianceState {
  on: boolean;
  powerWatts: number;
  energyKwh: number;
}

interface HvacState extends ApplianceState {
  /** Encendido a mano o por el programa. `on` dice si además está calentando. */
  enabled: boolean;
  /** Zonas que calienta en este momento. */
  heatedZones: string[];
  /** H-1a 2: zonas cuyo termostato pide calor. */
  callingZones: Set<string>;
  /** MC-3 1: el tramo del día en que el programa lo enciende. */
  program: MinuteRange | null;
  /** MC-3 1: alguien lo apagó a mano durante el tramo. */
  switchedOffByHand: boolean;
}

interface LightState extends ApplianceState {
  brightnessPercent: number;
  switchOffAt: Timestamp | null;
}

interface WashingMachineState extends ApplianceState {
  cycleStartedAt: Timestamp | null;
}

interface DhwHeaterState extends ApplianceState {
  /** Calor que falta en el depósito para volver a la consigna. */
  deficitKwh: number;
}

interface EvChargerState extends ApplianceState {
  /** Llegada del vehículo hoy (minuto del día), o null si hoy no carga. */
  arrivalMinuteToday: number | null;
  /** Lo que le falta por cargar a la sesión en curso. */
  pendingKwh: number;
}

interface BatteryState {
  socPercent: number;
  /** Positivo al cargar. */
  powerWatts: number;
}

interface InverterState {
  pvWatts: number;
  loadWatts: number;
  gridWatts: number;
  energyKwh: number;
  /** Contadores del medidor de red: lo que entra (importación) y lo que sale (exportación). */
  gridImportKwh: number;
  gridExportKwh: number;
}

/** Temperatura exterior (°C) y radiación solar (W/m²). */
export interface OutdoorConditions {
  temperature: number;
  solarRadiation: number;
}

export interface BuildingSimulationOptions {
  profile: Profile;
  scenario: Scenario;
  /** Obligatorio si el escenario sigue el diario (`diary: true`). */
  diary?: readonly DiaryEntry[];
  startTime: Timestamp;
  seed?: number;
  climate?: Climate;
  /**
   * Tiempo exterior real (modo híbrido: Open-Meteo, D-28). Si devuelve
   * `undefined`, se usa el sintético.
   */
  outdoor?: () => OutdoorConditions | undefined;
}

export class BuildingSimulation {
  readonly profile: Profile;
  private readonly levels: Scenario['levels'];
  private readonly conditions: Scenario['conditions'];
  private readonly changes: Scenario['changes'];
  /** Filas del diario de este edificio; vacío si el escenario no lo sigue. */
  private readonly diary: readonly DiaryEntry[];
  /** Día de la simulación: el primero es 1. */
  private dayNumber = 0;
  private readonly random: Random;
  private readonly climate: Climate;
  private readonly realOutdoor: (() => OutdoorConditions | undefined) | undefined;
  private currentTime: Timestamp;
  private currentDate: string | null = null;
  private dayWeather: DayWeather | undefined;
  private outdoor = { temperature: 0, solarRadiation: 0 };
  private readonly occupancyTodayByZone = new Map<string, MinuteRange[]>();
  private readonly washStartMinuteToday = new Map<string, number | null>();
  private readonly zones = new Map<string, ZoneState>();
  private readonly hvacUnits = new Map<string, HvacState>();
  private readonly lights = new Map<string, LightState>();
  private readonly washingMachines = new Map<string, WashingMachineState>();
  private readonly inverters = new Map<string, InverterState>();
  private readonly batteries = new Map<string, BatteryState>();
  private readonly dhwHeaters = new Map<string, DhwHeaterState>();
  private readonly evChargers = new Map<string, EvChargerState>();

  constructor(options: BuildingSimulationOptions) {
    const { scenario } = options;
    if (scenario.diary && !options.diary) throw new Error(`El escenario ${scenario.id} sigue el diario y no lo recibe`);
    this.diary = scenario.diary
      ? (options.diary ?? []).filter((entry) => entry.building === options.profile.building)
      : [];
    rejectUnimplementedLevels(scenario, this.diary);
    this.profile = options.profile;
    this.levels = scenario.levels;
    this.conditions = scenario.conditions;
    this.changes = scenario.changes;
    this.random = createRandom(options.seed ?? options.scenario.seed);
    this.climate = options.climate ?? WINTER_MEDITERRANEAN;
    this.realOutdoor = options.outdoor;
    this.currentTime = options.startTime;
    const local = this.localNow();
    this.startDayIfNeeded(local);
    this.updateOutdoor(local);

    for (const zone of this.profile.zones) {
      if (zone.kind !== 'interior') continue;
      this.zones.set(zone.id, {
        use: zone.use ?? 'other',
        temperature: this.outdoor.temperature + INTERNAL_GAIN_DEGREES + this.random.normal(0, 0.5),
        humidity: 50 + this.random.normal(0, 3),
        co2: OUTDOOR_CO2_PPM + 100,
        occupied: false,
        windowOpenedAt: null,
        windowOpenUntil: null,
        illuminance: 0,
      });
    }
    for (const installation of this.profile.installations) {
      const id = installation.id;
      if (isHvac(installation.type)) {
        this.hvacUnits.set(id, {
          on: false,
          powerWatts: 0,
          energyKwh: 0,
          enabled: false,
          heatedZones: [],
          callingZones: new Set(),
          program: this.heatingProgram(installation),
          switchedOffByHand: false,
        });
      }
      if (installation.type === 'lighting_circuit') {
        this.lights.set(id, { on: false, powerWatts: 0, energyKwh: 0, brightnessPercent: 100, switchOffAt: null });
      }
      // Sin más información, un medidor de circuito simula una carga desplazable tipo lavadora.
      if (installation.type === 'circuit_meter') {
        this.washingMachines.set(id, { on: true, powerWatts: 0.5, energyKwh: 0, cycleStartedAt: null });
      }
      // Una instalación declarativa no tiene datos ni consumo que simular (el
      // termo solar de la vivienda, D-24): solo los equipos de la fase 4b la miran.
      const declarative = 'declarative' in installation && installation.declarative;
      if (installation.type === 'dhw_heater' && !declarative) {
        this.dhwHeaters.set(id, { on: false, powerWatts: 0, energyKwh: 0, deficitKwh: 0 });
      }
      if (installation.type === 'ev_charger' && !declarative) {
        this.evChargers.set(id, { on: false, powerWatts: 0, energyKwh: 0, arrivalMinuteToday: null, pendingKwh: 0 });
      }
      if (installation.type === 'battery' && !declarative) {
        this.batteries.set(id, { socPercent: 50, powerWatts: 0 });
      }
      if (installation.type === 'pv_inverter') {
        this.inverters.set(id, {
          pvWatts: 0,
          loadWatts: 0,
          gridWatts: 0,
          energyKwh: 0,
          gridImportKwh: 0,
          gridExportKwh: 0,
        });
      }
    }
    // El primer día se planificó antes de crear los cargadores.
    const today = this.localNow();
    this.planEvSessions(today.weekday === 0 || today.weekday === 6);
    this.step(0); // calcula el estado derivado (consumo, iluminancia…) del instante inicial
  }

  get time(): Timestamp {
    return this.currentTime;
  }

  step(stepSeconds: number): void {
    this.currentTime += stepSeconds * 1000;
    const local = this.localNow();
    this.startDayIfNeeded(local);
    this.updateOutdoor(local);
    this.updateOccupancyAndWindows(local, stepSeconds);
    this.updateHvacUnits(local, stepSeconds);
    this.updateLights(stepSeconds);
    this.updateWashingMachines(local, stepSeconds);
    this.updateDhwHeaters(local, stepSeconds);
    this.updateEvChargers(local, stepSeconds);
    this.updateZones(stepSeconds);
    this.updateInverters(local, stepSeconds);
  }

  /** En la unidad canónica de la métrica; `undefined` si la instalación no la da. */
  value(installationId: string, metric: Metric): number | undefined {
    const installation = this.installation(installationId);
    if (!installation) return undefined;
    switch (installation.type) {
      case 'environment_sensor': {
        const zone = this.zones.get(installation.zone);
        if (!zone) return undefined;
        return pick(metric, {
          temperature: zone.temperature,
          humidity: zone.humidity,
          co2: zone.co2,
          illuminance: zone.illuminance,
          occupancy: zone.occupied ? 1 : 0,
          contact: this.isWindowOpen(zone) ? 0 : 1,
        });
      }
      case 'lighting_circuit': {
        const light = this.lights.get(installation.id);
        if (!light) return undefined;
        return pick(metric, {
          state: light.on ? 1 : 0,
          brightness: light.brightnessPercent,
          power: light.powerWatts,
          energy: light.energyKwh,
        });
      }
      case 'circuit_meter': {
        const washingMachine = this.washingMachines.get(installation.id);
        if (!washingMachine) return undefined;
        return pick(metric, {
          state: washingMachine.on ? 1 : 0,
          power: washingMachine.powerWatts,
          energy: washingMachine.energyKwh,
        });
      }
      case 'pv_inverter': {
        const inverter = this.inverters.get(installation.id);
        if (!inverter) return undefined;
        return pick(metric, {
          pv_power: inverter.pvWatts,
          grid_power: inverter.gridWatts,
          load_power: inverter.loadWatts,
          energy: inverter.energyKwh,
          grid_import_energy: inverter.gridImportKwh,
          grid_export_energy: inverter.gridExportKwh,
        });
      }
      case 'dhw_heater': {
        const heater = this.dhwHeaters.get(installation.id);
        if (!heater) return undefined;
        // El relé del enchufe queda cerrado: el que para el termo es su termostato.
        return pick(metric, { state: 1, power: heater.powerWatts, energy: heater.energyKwh });
      }
      case 'ev_charger': {
        const charger = this.evChargers.get(installation.id);
        if (!charger) return undefined;
        return pick(metric, { state: charger.on ? 1 : 0, power: charger.powerWatts, energy: charger.energyKwh });
      }
      case 'battery': {
        const battery = this.batteries.get(installation.id);
        if (!battery) return undefined;
        return pick(metric, { battery_soc: battery.socPercent, battery_power: battery.powerWatts });
      }
      case 'weather_service':
        return pick(metric, { temperature: this.outdoor.temperature, solar_radiation: this.outdoor.solarRadiation });
      default: {
        const hvacUnit = this.hvacUnits.get(installation.id);
        if (!hvacUnit) return undefined;
        return pick(metric, { state: hvacUnit.on ? 1 : 0, power: hvacUnit.powerWatts, energy: hvacUnit.energyKwh });
      }
    }
  }

  private localNow(): LocalTime {
    return localTime(this.currentTime, this.profile.timezone);
  }

  private installation(id: string): Installation | undefined {
    return this.profile.installations.find((installation) => installation.id === id);
  }

  private isWindowOpen(zone: ZoneState): boolean {
    return zone.windowOpenUntil !== null && zone.windowOpenUntil > this.currentTime;
  }

  private startDayIfNeeded(local: LocalTime): void {
    if (local.date === this.currentDate) return;
    this.currentDate = local.date;
    this.dayNumber += 1;
    const sky = this.changes.findLast((change) => change.sky && change.fromDay <= this.dayNumber)?.sky;
    const climate = sky ? { ...this.climate, skyProbabilities: sky } : this.climate;
    this.dayWeather = nextDayWeather(this.dayWeather, climate, this.random);
    const isWeekend = local.weekday === 0 || local.weekday === 6;
    const { occupancyJitterMinutes, skippedRangeChance } = this.conditions;
    for (const zone of this.profile.zones) {
      const pattern = OCCUPANCY_BY_USE[zone.use ?? 'other'];
      const ranges: MinuteRange[] = [];
      for (const [startHour, endHour] of isWeekend ? pattern.weekend : pattern.workday) {
        if (this.random.chance(skippedRangeChance)) continue; // algunos días esa franja no se usa
        const startMinute = startHour * 60 + this.random.normal(0, occupancyJitterMinutes);
        const endMinute = endHour * 60 + this.random.normal(0, occupancyJitterMinutes);
        if (endMinute > startMinute + 5) ranges.push([Math.max(0, startMinute), Math.min(1439, endMinute)]);
      }
      this.occupancyTodayByZone.set(zone.id, ranges);
    }
    // E-4 0: la lavadora se pone a cualquier hora, sin mirar el sol. E-4 1: los
    // mismos días, pero programada para empezar a una hora fija con sol.
    for (const id of this.washingMachines.keys()) {
      const habitualStart = this.random.chance(0.55) ? this.random.between(10 * 60, 22 * 60) : null;
      const zone = this.installation(id)?.zone;
      const scheduled = habitualStart !== null && this.level('E-4', zone === undefined ? [] : [zone]) >= 1;
      this.washStartMinuteToday.set(id, scheduled ? SCHEDULED_WASH_START_MINUTE : habitualStart);
    }
    this.planEvSessions(isWeekend);
  }

  /** La llegada del vehículo hoy. Solo sortea si hay cargador: los demás edificios siguen con los mismos números. */
  private planEvSessions(isWeekend: boolean): void {
    for (const charger of this.evChargers.values()) {
      const charges = !isWeekend || this.random.chance(EV_WEEKEND_SESSION_CHANCE);
      const baseMinute = isWeekend ? 13 * 60 : EV_WORKDAY_ARRIVAL_MINUTE;
      charger.arrivalMinuteToday = charges
        ? Math.min(1430, Math.max(0, baseMinute + this.random.normal(0, EV_ARRIVAL_JITTER_MINUTES)))
        : null;
    }
  }

  private updateOutdoor(local: LocalTime): void {
    const real = this.realOutdoor?.();
    if (real) {
      this.outdoor = { ...real };
      return;
    }
    const day = this.dayWeather ?? { temperatureOffset: 0, cloudFactor: 1 };
    const { lat, lon } = this.profile.location;
    const radiation = solarRadiation(this.currentTime, lat, lon, local.dayOfYear, day);
    this.outdoor = {
      temperature: outdoorTemperature(solarHour(this.currentTime, lon), day, this.climate) + this.random.normal(0, 0.1),
      solarRadiation: Math.max(0, radiation * (1 + this.random.normal(0, 0.03))),
    };
  }

  private updateOccupancyAndWindows(local: LocalTime, stepSeconds: number): void {
    for (const [zoneId, zone] of this.zones) {
      const ranges = this.occupancyTodayByZone.get(zoneId) ?? [];
      const wasOccupied = zone.occupied;
      zone.occupied = ranges.some(([start, end]) => local.minuteOfDay >= start && local.minuteOfDay < end);
      if (zone.occupied && !this.isWindowOpen(zone) && this.random.chance(probabilityInStep(stepSeconds, 5 * 3600))) {
        zone.windowOpenedAt = this.currentTime;
        zone.windowOpenUntil = this.currentTime + this.random.between(5, 20) * 60_000;
      }
      const ventilationChance = VENTILATION_ON_LEAVING_CHANCE[zone.use];
      const leaving = wasOccupied && !zone.occupied;
      if (
        leaving &&
        ventilationChance !== undefined &&
        !this.isWindowOpen(zone) &&
        this.random.chance(ventilationChance)
      ) {
        zone.windowOpenedAt = this.currentTime;
        zone.windowOpenUntil = this.currentTime + this.random.between(5, 15) * 60_000;
      }
    }
  }

  /**
   * El del diario en la fecha de hoy y esas zonas, si lo hay; si no, el del
   * último cambio del escenario que ya ha empezado, y si no, el del escenario.
   */
  private level(serviceId: string, zones: readonly string[]): number {
    const fromDiary =
      this.diary.length > 0 && this.currentDate !== null
        ? diaryLevel(this.diary, { building: this.profile.building, date: this.currentDate, serviceId, zones })
        : undefined;
    const changed = this.changes.findLast(
      (change) => change.fromDay <= this.dayNumber && change.levels[serviceId] !== undefined,
    );
    return fromDiary ?? changed?.levels[serviceId] ?? this.levels[serviceId] ?? 0;
  }

  private servedZones(installation: Installation): readonly string[] {
    return installation.serves ?? [installation.zone];
  }

  /**
   * MC-3 1: el mismo programa todos los días, de un solo tramo: desde un poco
   * antes del primer uso habitual de las zonas que sirve, en un día laborable,
   * hasta el último. Dentro, el termostato de cada estancia regula (D-82).
   */
  private heatingProgram(installation: Installation): MinuteRange | null {
    const ranges = (installation.serves ?? []).flatMap(
      (zoneId) => OCCUPANCY_BY_USE[this.zones.get(zoneId)?.use ?? 'other'].workday,
    );
    if (ranges.length === 0) return null;
    const startMinute = Math.min(...ranges.map(([startHour]) => startHour)) * 60 - PROGRAM_PREHEAT_MINUTES;
    const endMinute = Math.max(...ranges.map(([, endHour]) => endHour)) * 60;
    return [Math.max(0, startMinute), endMinute];
  }

  /**
   * - Encendido: MC-3 0, a mano (al tener frío con la zona ocupada; se apaga al
   *   salir o con calor); MC-3 1, el programa (a mano solo se apaga con calor).
   * - Zonas que calienta: H-1a 0, todas las que sirve; H-1a 2, las que piden
   *   calor a su termostato. Si ninguna lo pide, para.
   * - DE-2 0, la ventana no lo para; DE-2 1, para mientras haya una ventana
   *   abierta en las zonas que sirve.
   */
  private updateHvacUnits(local: LocalTime, stepSeconds: number): void {
    for (const installation of this.profile.installations) {
      const hvacUnit = this.hvacUnits.get(installation.id);
      const zone = this.zones.get(installation.zone);
      if (!hvacUnit || !zone) continue;
      const levelZones = this.servedZones(installation);
      if (this.level('MC-3', levelZones) >= 1) {
        const [start, end] = hvacUnit.program ?? [0, 0];
        const inProgram = local.minuteOfDay >= start && local.minuteOfDay < end;
        // Con calor se apaga a mano, como en el nivel 0; el programa lo vuelve a encender en su siguiente tramo.
        if (!inProgram) hvacUnit.switchedOffByHand = false;
        else if (hvacUnit.enabled && zone.temperature > COMFORT_MAXIMUM_TEMPERATURE) {
          if (this.random.chance(probabilityInStep(stepSeconds, 5 * 60))) hvacUnit.switchedOffByHand = true;
        }
        hvacUnit.enabled = inProgram && !hvacUnit.switchedOffByHand;
      } else if (!hvacUnit.enabled && zone.occupied && zone.temperature < COMFORT_MINIMUM_TEMPERATURE) {
        if (this.random.chance(probabilityInStep(stepSeconds, 10 * 60))) hvacUnit.enabled = true;
      } else if (hvacUnit.enabled && !zone.occupied) {
        if (this.random.chance(probabilityInStep(stepSeconds, 25 * 60))) hvacUnit.enabled = false;
      } else if (hvacUnit.enabled && zone.temperature > COMFORT_MAXIMUM_TEMPERATURE) {
        if (this.random.chance(probabilityInStep(stepSeconds, 5 * 60))) hvacUnit.enabled = false;
      }

      const served = installation.serves ?? [];
      let heated = served;
      if (this.level('H-1a', levelZones) >= 2) {
        for (const zoneId of served) this.updateThermostat(hvacUnit.callingZones, zoneId);
        heated = served.filter((zoneId) => hvacUnit.callingZones.has(zoneId));
      }
      const windowStops =
        this.level('DE-2', levelZones) >= 1 &&
        served.some((zoneId) => {
          const servedZone = this.zones.get(zoneId);
          return (
            servedZone !== undefined &&
            this.isWindowOpen(servedZone) &&
            this.currentTime - (servedZone.windowOpenedAt ?? this.currentTime) >= WINDOW_REACTION_SECONDS * 1000
          );
        });
      hvacUnit.on = hvacUnit.enabled && !windowStops && heated.length > 0;
      hvacUnit.heatedZones = hvacUnit.on ? heated : [];

      // Con control por estancia, la potencia va con las zonas que calienta.
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS[installation.type] ?? 1000;
      const heatedShare = served.length > 0 ? heated.length / served.length : 1;
      hvacUnit.powerWatts = hvacUnit.on
        ? ratedPower * heatedShare * (0.9 + 0.1 * this.random.next())
        : 1 + this.random.next();
      hvacUnit.energyKwh += (hvacUnit.powerWatts * stepSeconds) / 3_600_000;
    }
  }

  /** H-1a 2: termostato de la zona, con histéresis alrededor de la consigna de su uso. */
  private updateThermostat(callingZones: Set<string>, zoneId: string): void {
    const zone = this.zones.get(zoneId);
    if (!zone) return;
    const setpoint = ROOM_SETPOINT_BY_USE[zone.use];
    if (zone.temperature < setpoint - THERMOSTAT_HYSTERESIS_DEGREES) callingZones.add(zoneId);
    else if (zone.temperature > setpoint + THERMOSTAT_HYSTERESIS_DEGREES) callingZones.delete(zoneId);
  }

  /**
   * - Encendido, si está oscuro: L-1a 0, a mano al cabo de un rato; L-1a 2, el
   *   detector, al entrar.
   * - Apagado: al salir, casi siempre enseguida, pero a veces se olvida
   *   encendida. Con L-1a 2, el detector la apaga a los 5 min como mucho.
   * - Brillo: L-2 0, siempre el máximo; L-2 3, lo que falte a la luz natural
   *   para llegar a la que da la lámpara a oscuras.
   */
  private updateLights(stepSeconds: number): void {
    const daylight = this.outdoor.solarRadiation * DAYLIGHT_LUX_PER_WATT_M2;
    for (const installation of this.profile.installations) {
      const light = this.lights.get(installation.id);
      const zone = this.zones.get(installation.zone);
      if (!light || !zone) continue;
      const automaticDetection = this.level('L-1a', [installation.zone]) >= 2;
      if (zone.occupied) {
        light.switchOffAt = null;
        if (!light.on && daylight < DARK_DAYLIGHT_LUX) {
          if (automaticDetection || this.random.chance(probabilityInStep(stepSeconds, 60))) light.on = true;
        }
      } else if (light.on && light.switchOffAt === null) {
        let delayMinutes = this.random.chance(0.75) ? this.random.between(0, 3) : this.random.between(30, 180);
        if (automaticDetection) delayMinutes = Math.min(delayMinutes, LIGHT_AUTO_OFF_MINUTES);
        light.switchOffAt = this.currentTime + delayMinutes * 60_000;
      }
      if (light.on && light.switchOffAt !== null && this.currentTime >= light.switchOffAt) {
        light.on = false;
        light.switchOffAt = null;
      }
      if (light.on && this.level('L-2', [installation.zone]) >= 3) {
        const missingPercent = (100 * (ARTIFICIAL_LIGHT_LUX - daylight)) / ARTIFICIAL_LIGHT_LUX;
        light.brightnessPercent = Math.min(100, Math.max(MINIMUM_DIMMING_PERCENT, missingPercent));
      }
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.lighting_circuit ?? 9;
      light.powerWatts = light.on ? ratedPower * (light.brightnessPercent / 100) : 0.3;
      light.energyKwh += (light.powerWatts * stepSeconds) / 3_600_000;
    }
  }

  // La lavadora empieza a la hora que tocó al empezar el día (E-4).
  private updateWashingMachines(local: LocalTime, stepSeconds: number): void {
    for (const [id, washingMachine] of this.washingMachines) {
      const startMinute = this.washStartMinuteToday.get(id);
      const isStartMinute =
        startMinute != null && local.minuteOfDay >= startMinute && local.minuteOfDay < startMinute + 1;
      if (isStartMinute && washingMachine.cycleStartedAt === null) washingMachine.cycleStartedAt = this.currentTime;

      const minutesIntoCycle =
        washingMachine.cycleStartedAt === null ? -1 : (this.currentTime - washingMachine.cycleStartedAt) / 60_000;
      let powerWatts = 0.5;
      if (minutesIntoCycle >= 0 && minutesIntoCycle < 15)
        powerWatts = 2000 + this.random.normal(0, 30); // calentar el agua
      else if (minutesIntoCycle >= 15 && minutesIntoCycle < 80)
        powerWatts = 150 + this.random.normal(0, 40); // lavar
      else if (minutesIntoCycle >= 80 && minutesIntoCycle < 95)
        powerWatts = 400 + this.random.normal(0, 60); // centrifugar
      else if (minutesIntoCycle >= 95) washingMachine.cycleStartedAt = null;

      washingMachine.powerWatts = Math.max(0.5, powerWatts);
      washingMachine.energyKwh += (washingMachine.powerWatts * stepSeconds) / 3_600_000;
    }
  }

  /**
   * Termo eléctrico con termostato: cada ducha (si hay alguien en casa) y las
   * pérdidas del depósito dejan un déficit; a partir de un mínimo calienta a su
   * potencia hasta recuperarlo.
   */
  private updateDhwHeaters(local: LocalTime, stepSeconds: number): void {
    const someoneHome = [...this.zones.values()].some((zone) => zone.occupied);
    const stepMinutes = stepSeconds / 60;
    const showerNow = DHW_SHOWER_MINUTES.some(
      (minute) => local.minuteOfDay >= minute && local.minuteOfDay < minute + stepMinutes,
    );
    for (const installation of this.profile.installations) {
      const heater = this.dhwHeaters.get(installation.id);
      if (!heater) continue;
      heater.deficitKwh += (DHW_STANDBY_LOSS_KWH_PER_HOUR * stepSeconds) / 3600;
      if (showerNow && someoneHome) heater.deficitKwh += DHW_SHOWER_KWH;
      if (!heater.on && heater.deficitKwh >= DHW_RESTART_DEFICIT_KWH) heater.on = true;
      const ratedWatts = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.dhw_heater ?? 1500;
      const stepKwh = heater.on ? Math.min(heater.deficitKwh, (ratedWatts * stepSeconds) / 3_600_000) : 0;
      heater.deficitKwh -= stepKwh;
      heater.powerWatts = stepSeconds > 0 ? (stepKwh * 3_600_000) / stepSeconds : 0;
      heater.energyKwh += stepKwh;
      if (heater.deficitKwh <= 1e-9) heater.on = false;
    }
  }

  /** Cargador de VE: al llegar el vehículo, carga a su potencia lo que le falte a la batería. */
  private updateEvChargers(local: LocalTime, stepSeconds: number): void {
    const stepMinutes = stepSeconds / 60;
    for (const installation of this.profile.installations) {
      const charger = this.evChargers.get(installation.id);
      if (!charger) continue;
      const arrival = charger.arrivalMinuteToday;
      if (arrival !== null && local.minuteOfDay >= arrival && local.minuteOfDay < arrival + stepMinutes) {
        const [minimum, maximum] = EV_SESSION_KWH;
        charger.pendingKwh = this.random.between(minimum, maximum);
      }
      const ratedWatts = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.ev_charger ?? 7400;
      const stepKwh = Math.min(charger.pendingKwh, (ratedWatts * stepSeconds) / 3_600_000);
      charger.pendingKwh -= stepKwh;
      charger.on = stepKwh > 0;
      charger.powerWatts = stepSeconds > 0 ? (stepKwh * 3_600_000) / stepSeconds : 0;
      charger.energyKwh += stepKwh;
    }
  }

  private updateZones(stepSeconds: number): void {
    const stepHours = stepSeconds / 3600;
    const heatingByZone = new Map<string, number>();
    for (const hvacUnit of this.hvacUnits.values()) {
      for (const heatedZoneId of hvacUnit.heatedZones) {
        heatingByZone.set(heatedZoneId, (heatingByZone.get(heatedZoneId) ?? 0) + HVAC_HEATING_DEGREES);
      }
    }
    const ventilationAirChanges =
      this.level('V-1a', [...this.zones.keys()]) >= 3
        ? this.demandVentilationAirChanges()
        : AIR_CHANGES_PER_HOUR_CLOSED;
    const artificialLuxByZone = new Map<string, number>();
    for (const [id, light] of this.lights) {
      const zoneId = this.installation(id)?.zone;
      if (!light.on || zoneId === undefined) continue;
      const lux = ARTIFICIAL_LIGHT_LUX * (light.brightnessPercent / 100);
      artificialLuxByZone.set(zoneId, (artificialLuxByZone.get(zoneId) ?? 0) + lux);
    }
    const outdoorTemperature = this.outdoor.temperature;

    for (const [zoneId, zone] of this.zones) {
      const windowOpen = this.isWindowOpen(zone);
      const equilibrium = outdoorTemperature + INTERNAL_GAIN_DEGREES + (heatingByZone.get(zoneId) ?? 0);
      zone.temperature += ((equilibrium - zone.temperature) / THERMAL_TIME_CONSTANT_HOURS) * stepHours;
      if (windowOpen)
        zone.temperature += ((outdoorTemperature - zone.temperature) / OPEN_WINDOW_TIME_CONSTANT_HOURS) * stepHours;

      const people = zone.occupied ? 1 : 0;
      const airChanges = windowOpen ? AIR_CHANGES_PER_HOUR_OPEN : ventilationAirChanges;
      zone.co2 += (people * CO2_PPM_PER_PERSON_HOUR - airChanges * (zone.co2 - OUTDOOR_CO2_PPM)) * stepHours;

      zone.humidity += (0.2 * (50 - zone.humidity) + this.random.normal(0, 4)) * stepHours;
      zone.humidity = Math.min(75, Math.max(35, zone.humidity));

      zone.illuminance =
        this.outdoor.solarRadiation * DAYLIGHT_LUX_PER_WATT_M2 + (artificialLuxByZone.get(zoneId) ?? 0);
    }
  }

  /**
   * V-1a 3: ventilación central según la demanda. Un solo caudal para todas las
   * zonas, que sube con el CO₂ de la peor de ellas por encima de la consigna.
   */
  private demandVentilationAirChanges(): number {
    const worstCo2 = Math.max(...[...this.zones.values()].map((zone) => zone.co2));
    const extra = Math.max(0, worstCo2 - DEMAND_VENTILATION_SETPOINT_PPM) / DEMAND_VENTILATION_PPM_PER_AIR_CHANGE;
    return Math.min(DEMAND_VENTILATION_MAX_AIR_CHANGES, AIR_CHANGES_PER_HOUR_CLOSED + extra);
  }

  private updateInverters(local: LocalTime, stepSeconds: number): void {
    const someoneCooking = this.profile.zones.some(
      (zone) => zone.use === 'kitchen' && this.zones.get(zone.id)?.occupied,
    );
    const fridgeWatts = local.minuteOfDay % 40 < 15 ? 110 : 0;
    const appliances = [
      ...this.hvacUnits.values(),
      ...this.lights.values(),
      ...this.washingMachines.values(),
      ...this.dhwHeaters.values(),
      ...this.evChargers.values(),
    ];
    const loadWatts = Math.max(
      0,
      appliances.reduce((total, appliance) => total + appliance.powerWatts, 0) +
        180 +
        fridgeWatts +
        (someoneCooking ? 1200 : 0) +
        this.random.normal(0, 15),
    );
    const pvWatts = this.profile.installations.reduce((total, installation) => {
      if (!this.inverters.has(installation.id)) return total;
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.pv_inverter ?? 5000;
      return total + Math.min(ratedPower, (ratedPower * this.outdoor.solarRadiation * PV_SYSTEM_EFFICIENCY) / 1000);
    }, 0);
    const batteryWatts = this.updateBatteries(local, stepSeconds, pvWatts - loadWatts);
    for (const installation of this.profile.installations) {
      const inverter = this.inverters.get(installation.id);
      if (!inverter) continue;
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.pv_inverter ?? 5000;
      inverter.pvWatts = Math.min(ratedPower, (ratedPower * this.outdoor.solarRadiation * PV_SYSTEM_EFFICIENCY) / 1000);
      inverter.loadWatts = loadWatts;
      // El medidor de red ve también lo que carga (o da) la batería.
      inverter.gridWatts = loadWatts + batteryWatts - inverter.pvWatts;
      inverter.energyKwh += (inverter.pvWatts * stepSeconds) / 3_600_000;
      const gridKwh = (inverter.gridWatts * stepSeconds) / 3_600_000;
      if (gridKwh > 0) inverter.gridImportKwh += gridKwh;
      else inverter.gridExportKwh -= gridKwh;
    }
  }

  /**
   * E-3 3: carga con el excedente de la FV y descarga cuando falta (lo que
   * le pide la casa); con varias, se reparten lo que queda. E-3 1: a horas
   * fijas desde la red, sin mirar la FV. E-3 0: parada. Da la potencia total
   * de las baterías (positiva al cargar).
   */
  private updateBatteries(local: LocalTime, stepSeconds: number, surplusWatts: number): number {
    let totalWatts = 0;
    let remainingWatts = surplusWatts;
    for (const installation of this.profile.installations) {
      const battery = this.batteries.get(installation.id);
      if (!battery) continue;
      const maxWatts = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.battery ?? 3000;
      const level = this.level('E-3', [installation.zone]);
      let wanted: number;
      if (level === 0) {
        wanted = 0;
      } else if (level >= 3) {
        wanted = Math.abs(remainingWatts) < BATTERY_DEADBAND_WATTS ? 0 : remainingWatts;
      } else {
        const minute = local.minuteOfDay;
        const inRange = ([start, end]: MinuteRange) => minute >= start && minute < end;
        wanted = inRange(BATTERY_TIMED_CHARGE)
          ? BATTERY_TIMED_WATTS
          : inRange(BATTERY_TIMED_DISCHARGE)
            ? -BATTERY_TIMED_WATTS
            : 0;
      }
      // Lo que cabe en la batería en este paso, sin pasar de su potencia ni de sus límites de carga.
      const hours = stepSeconds / 3600;
      const roomKwh = ((BATTERY_MAX_SOC_PERCENT - battery.socPercent) / 100) * BATTERY_CAPACITY_KWH;
      const availableKwh = ((battery.socPercent - BATTERY_MIN_SOC_PERCENT) / 100) * BATTERY_CAPACITY_KWH;
      const limit = hours > 0 ? { charge: (roomKwh * 1000) / hours, discharge: (availableKwh * 1000) / hours } : null;
      const watts = Math.max(
        -Math.min(maxWatts, limit ? Math.max(0, limit.discharge) : maxWatts),
        Math.min(wanted, maxWatts, limit ? Math.max(0, limit.charge) : maxWatts),
      );
      battery.powerWatts = watts;
      battery.socPercent += ((watts * hours) / 1000 / BATTERY_CAPACITY_KWH) * 100;
      totalWatts += watts;
      remainingWatts -= watts;
    }
    return totalWatts;
  }
}

function pick(metric: Metric, values: Partial<Record<Metric, number>>): number | undefined {
  return values[metric];
}

function rejectUnimplementedLevels(scenario: Scenario, diary: readonly DiaryEntry[]): void {
  const fromDiary = diary.flatMap((entry) =>
    typeof entry.expected === 'number' ? [[entry.service, entry.expected] as const] : [],
  );
  const fromChanges = scenario.changes.flatMap((change) => Object.entries(change.levels));
  for (const [serviceId, level] of [...Object.entries(scenario.levels), ...fromChanges, ...fromDiary]) {
    const implemented = IMPLEMENTED_LEVELS[serviceId];
    if (!implemented) throw new Error(`El escenario ${scenario.id} usa ${serviceId}, que el simulador no simula`);
    if (!implemented.includes(level)) {
      throw new Error(
        `${scenario.id}: ${serviceId} nivel ${level} no está implementado en el simulador (hay: ${implemented.join(', ')})`,
      );
    }
  }
}
