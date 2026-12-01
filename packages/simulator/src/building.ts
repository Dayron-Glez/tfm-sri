// Modelo físico y de comportamiento de cualquier edificio, construido desde su
// perfil (PLAN §10.2, D-41). Solo usa el tipo de cada instalación, `serves` y
// el uso de cada zona. Determinista con la semilla: el mismo modelo sirve en
// tiempo real y en el backfill acelerado.
import {
  isHvac,
  localTime,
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

const IMPLEMENTED_LEVELS: Record<string, readonly number[]> = {
  'H-1a': [0],
  'MC-3': [0],
  'V-1a': [0],
  'L-1a': [0],
  'L-2': [0],
  'DE-2': [0],
  'E-3': [0],
  'E-4': [0],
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
const ARTIFICIAL_LIGHT_LUX = 250;
const PV_SYSTEM_EFFICIENCY = 0.82;
const COMFORT_MINIMUM_TEMPERATURE = 19;
const COMFORT_MAXIMUM_TEMPERATURE = 24;
/** Probabilidad de abrir la ventana unos minutos al salir de una zona, según su uso: el baño se ventila tras la ducha. */
const VENTILATION_ON_LEAVING_CHANCE: Partial<Record<ZoneUse, number>> = { bathroom: 0.5 };
const DEFAULT_RATED_POWER_WATTS: Partial<Record<Installation['type'], number>> = {
  split_ac: 900,
  ducted_ac: 2500,
  heat_pump: 2000,
  heating_emitter: 1500,
  lighting_circuit: 9,
  pv_inverter: 5000,
};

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
  windowOpenUntil: Timestamp | null;
  illuminance: number;
}

interface ApplianceState {
  on: boolean;
  powerWatts: number;
  energyKwh: number;
}

interface LightState extends ApplianceState {
  brightnessPercent: number;
  switchOffAt: Timestamp | null;
}

interface WashingMachineState extends ApplianceState {
  cycleStartedAt: Timestamp | null;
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
  private readonly hvacUnits = new Map<string, ApplianceState>();
  private readonly lights = new Map<string, LightState>();
  private readonly washingMachines = new Map<string, WashingMachineState>();
  private readonly inverters = new Map<string, InverterState>();

  constructor(options: BuildingSimulationOptions) {
    rejectUnimplementedLevels(options.scenario);
    this.profile = options.profile;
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
        windowOpenUntil: null,
        illuminance: 0,
      });
    }
    for (const installation of this.profile.installations) {
      const id = installation.id;
      if (isHvac(installation.type)) this.hvacUnits.set(id, { on: false, powerWatts: 0, energyKwh: 0 });
      if (installation.type === 'lighting_circuit') {
        this.lights.set(id, { on: false, powerWatts: 0, energyKwh: 0, brightnessPercent: 100, switchOffAt: null });
      }
      // Sin más información, un medidor de circuito simula una carga desplazable tipo lavadora.
      if (installation.type === 'circuit_meter') {
        this.washingMachines.set(id, { on: true, powerWatts: 0.5, energyKwh: 0, cycleStartedAt: null });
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
    this.updateHvacUnits(stepSeconds);
    this.updateLights(stepSeconds);
    this.updateWashingMachines(local, stepSeconds);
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
    this.dayWeather = nextDayWeather(this.dayWeather, this.climate, this.random);
    const isWeekend = local.weekday === 0 || local.weekday === 6;
    for (const zone of this.profile.zones) {
      const pattern = OCCUPANCY_BY_USE[zone.use ?? 'other'];
      const ranges: MinuteRange[] = [];
      for (const [startHour, endHour] of isWeekend ? pattern.weekend : pattern.workday) {
        if (this.random.chance(0.1)) continue; // algunos días esa franja no se usa
        const startMinute = startHour * 60 + this.random.normal(0, 20);
        const endMinute = endHour * 60 + this.random.normal(0, 20);
        if (endMinute > startMinute + 5) ranges.push([Math.max(0, startMinute), Math.min(1439, endMinute)]);
      }
      this.occupancyTodayByZone.set(zone.id, ranges);
    }
    for (const id of this.washingMachines.keys()) {
      this.washStartMinuteToday.set(id, this.random.chance(0.55) ? this.random.between(10 * 60, 22 * 60) : null);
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
        zone.windowOpenUntil = this.currentTime + this.random.between(5, 15) * 60_000;
      }
    }
  }

  // Nivel 0 de H-1a y MC-3: se enciende y se apaga a mano. DE-2 nivel 0: la ventana no lo para.
  private updateHvacUnits(stepSeconds: number): void {
    for (const installation of this.profile.installations) {
      const hvacUnit = this.hvacUnits.get(installation.id);
      const zone = this.zones.get(installation.zone);
      if (!hvacUnit || !zone) continue;
      if (!hvacUnit.on && zone.occupied && zone.temperature < COMFORT_MINIMUM_TEMPERATURE) {
        if (this.random.chance(probabilityInStep(stepSeconds, 10 * 60))) hvacUnit.on = true;
      } else if (hvacUnit.on && !zone.occupied) {
        if (this.random.chance(probabilityInStep(stepSeconds, 25 * 60))) hvacUnit.on = false;
      } else if (hvacUnit.on && zone.temperature > COMFORT_MAXIMUM_TEMPERATURE) {
        if (this.random.chance(probabilityInStep(stepSeconds, 5 * 60))) hvacUnit.on = false;
      }
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS[installation.type] ?? 1000;
      hvacUnit.powerWatts = hvacUnit.on ? ratedPower * (0.9 + 0.1 * this.random.next()) : 1 + this.random.next();
      hvacUnit.energyKwh += (hvacUnit.powerWatts * stepSeconds) / 3_600_000;
    }
  }

  // Nivel 0 de L-1a y L-2: interruptor manual y sin regulación.
  private updateLights(stepSeconds: number): void {
    const daylight = this.outdoor.solarRadiation * DAYLIGHT_LUX_PER_WATT_M2;
    for (const installation of this.profile.installations) {
      const light = this.lights.get(installation.id);
      const zone = this.zones.get(installation.zone);
      if (!light || !zone) continue;
      if (zone.occupied) {
        light.switchOffAt = null;
        if (!light.on && daylight < 80 && this.random.chance(probabilityInStep(stepSeconds, 60))) light.on = true;
      } else if (light.on && light.switchOffAt === null) {
        // Al salir casi siempre se apaga enseguida, pero a veces se olvida encendida.
        const delayMinutes = this.random.chance(0.75) ? this.random.between(0, 3) : this.random.between(30, 180);
        light.switchOffAt = this.currentTime + delayMinutes * 60_000;
      }
      if (light.on && light.switchOffAt !== null && this.currentTime >= light.switchOffAt) {
        light.on = false;
        light.switchOffAt = null;
      }
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.lighting_circuit ?? 9;
      light.powerWatts = light.on ? ratedPower * (light.brightnessPercent / 100) : 0.3;
      light.energyKwh += (light.powerWatts * stepSeconds) / 3_600_000;
    }
  }

  // Nivel 0 de E-4: la lavadora se pone a cualquier hora, sin mirar el sol.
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

  private updateZones(stepSeconds: number): void {
    const stepHours = stepSeconds / 3600;
    const heatingByZone = new Map<string, number>();
    for (const installation of this.profile.installations) {
      if (!this.hvacUnits.get(installation.id)?.on) continue;
      for (const servedZoneId of installation.serves ?? []) {
        heatingByZone.set(servedZoneId, (heatingByZone.get(servedZoneId) ?? 0) + HVAC_HEATING_DEGREES);
      }
    }
    const litZoneIds = new Set(
      [...this.lights].filter(([, light]) => light.on).map(([id]) => this.installation(id)?.zone),
    );
    const outdoorTemperature = this.outdoor.temperature;

    for (const [zoneId, zone] of this.zones) {
      const windowOpen = this.isWindowOpen(zone);
      const equilibrium = outdoorTemperature + INTERNAL_GAIN_DEGREES + (heatingByZone.get(zoneId) ?? 0);
      zone.temperature += ((equilibrium - zone.temperature) / THERMAL_TIME_CONSTANT_HOURS) * stepHours;
      if (windowOpen)
        zone.temperature += ((outdoorTemperature - zone.temperature) / OPEN_WINDOW_TIME_CONSTANT_HOURS) * stepHours;

      const people = zone.occupied ? 1 : 0;
      const airChanges = windowOpen ? AIR_CHANGES_PER_HOUR_OPEN : AIR_CHANGES_PER_HOUR_CLOSED;
      zone.co2 += (people * CO2_PPM_PER_PERSON_HOUR - airChanges * (zone.co2 - OUTDOOR_CO2_PPM)) * stepHours;

      zone.humidity += (0.2 * (50 - zone.humidity) + this.random.normal(0, 4)) * stepHours;
      zone.humidity = Math.min(75, Math.max(35, zone.humidity));

      zone.illuminance =
        this.outdoor.solarRadiation * DAYLIGHT_LUX_PER_WATT_M2 + (litZoneIds.has(zoneId) ? ARTIFICIAL_LIGHT_LUX : 0);
    }
  }

  private updateInverters(local: LocalTime, stepSeconds: number): void {
    const someoneCooking = this.profile.zones.some(
      (zone) => zone.use === 'kitchen' && this.zones.get(zone.id)?.occupied,
    );
    const fridgeWatts = local.minuteOfDay % 40 < 15 ? 110 : 0;
    const appliances = [...this.hvacUnits.values(), ...this.lights.values(), ...this.washingMachines.values()];
    const loadWatts = Math.max(
      0,
      appliances.reduce((total, appliance) => total + appliance.powerWatts, 0) +
        180 +
        fridgeWatts +
        (someoneCooking ? 1200 : 0) +
        this.random.normal(0, 15),
    );
    for (const installation of this.profile.installations) {
      const inverter = this.inverters.get(installation.id);
      if (!inverter) continue;
      const ratedPower = installation.ratedPower ?? DEFAULT_RATED_POWER_WATTS.pv_inverter ?? 5000;
      inverter.pvWatts = Math.min(ratedPower, (ratedPower * this.outdoor.solarRadiation * PV_SYSTEM_EFFICIENCY) / 1000);
      inverter.loadWatts = loadWatts;
      inverter.gridWatts = loadWatts - inverter.pvWatts;
      inverter.energyKwh += (inverter.pvWatts * stepSeconds) / 3_600_000;
      const gridKwh = (inverter.gridWatts * stepSeconds) / 3_600_000;
      if (gridKwh > 0) inverter.gridImportKwh += gridKwh;
      else inverter.gridExportKwh -= gridKwh;
    }
  }
}

function pick(metric: Metric, values: Partial<Record<Metric, number>>): number | undefined {
  return values[metric];
}

function rejectUnimplementedLevels(scenario: Scenario): void {
  for (const [serviceId, level] of Object.entries(scenario.levels)) {
    const implemented = IMPLEMENTED_LEVELS[serviceId];
    if (!implemented) throw new Error(`El escenario ${scenario.id} usa ${serviceId}, que el simulador no simula`);
    if (!implemented.includes(level)) {
      throw new Error(
        `${scenario.id}: ${serviceId} nivel ${level} no está implementado en el simulador (hay: ${implemented.join(', ')})`,
      );
    }
  }
}
