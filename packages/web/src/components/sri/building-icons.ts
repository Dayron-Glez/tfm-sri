// Los iconos del edificio (tablero «Iconos» del lienzo): por el uso de la zona,
// el tipo de instalación, el dominio del catálogo, la métrica y el origen de
// los datos. Salen del modelo canónico, nunca de un nombre de zona o equipo.
import type { InstallationType, Metric } from '@sri/shared';
import {
  ActivityIcon,
  AirVentIcon,
  AppWindowIcon,
  BathIcon,
  BatteryChargingIcon,
  BedIcon,
  BlindsIcon,
  BriefcaseIcon,
  Building2Icon,
  CircleXIcon,
  ClipboardListIcon,
  CloudSunIcon,
  CookingPotIcon,
  DoorOpenIcon,
  DropletIcon,
  DropletsIcon,
  EuroIcon,
  EvChargerIcon,
  FanIcon,
  FlameIcon,
  FlaskConicalIcon,
  GaugeIcon,
  LightbulbIcon,
  PersonStandingIcon,
  PlugIcon,
  PowerIcon,
  SnowflakeIcon,
  SofaIcon,
  SunIcon,
  ThermometerIcon,
  WindIcon,
  ZapIcon,
  type LucideIcon,
} from 'lucide-react';
import type { InstallationOrigin, ZoneIcon } from '@/sections/building-view';

export const ZONE_ICONS: Record<ZoneIcon, LucideIcon> = {
  living: SofaIcon,
  kitchen: CookingPotIcon,
  bedroom: BedIcon,
  bathroom: BathIcon,
  office: BriefcaseIcon,
  other: DoorOpenIcon,
  exterior: CloudSunIcon,
  building: Building2Icon,
};

export const INSTALLATION_ICONS: Record<InstallationType, LucideIcon> = {
  environment_sensor: ThermometerIcon,
  heating_emitter: FlameIcon,
  split_ac: AirVentIcon,
  ducted_ac: AirVentIcon,
  heat_pump: FanIcon,
  dhw_heater: DropletsIcon,
  ventilation_unit: WindIcon,
  lighting_circuit: LightbulbIcon,
  pv_inverter: SunIcon,
  battery: BatteryChargingIcon,
  ev_charger: EvChargerIcon,
  circuit_meter: PlugIcon,
  weather_service: CloudSunIcon,
  grid_tariff: EuroIcon,
};

/** Los nueve dominios del método oficial; uno que no esté aquí lleva el genérico. */
const DOMAIN_ICONS: Readonly<Record<string, LucideIcon>> = {
  heating: FlameIcon,
  dhw: DropletsIcon,
  cooling: SnowflakeIcon,
  ventilation: WindIcon,
  lighting: LightbulbIcon,
  dynamic_envelope: BlindsIcon,
  electricity: ZapIcon,
  ev_charging: EvChargerIcon,
  monitoring_control: GaugeIcon,
};

export function domainIcon(domain: string): LucideIcon {
  return DOMAIN_ICONS[domain] ?? GaugeIcon;
}

const METRIC_ICONS: Partial<Record<Metric, LucideIcon>> = {
  temperature: ThermometerIcon,
  supply_temp: ThermometerIcon,
  return_temp: ThermometerIcon,
  setpoint: ThermometerIcon,
  humidity: DropletIcon,
  co2: WindIcon,
  illuminance: SunIcon,
  solar_radiation: SunIcon,
  pv_power: SunIcon,
  occupancy: PersonStandingIcon,
  contact: AppWindowIcon,
  state: PowerIcon,
  power: ZapIcon,
  energy: ZapIcon,
  grid_power: ZapIcon,
  load_power: ZapIcon,
  battery_soc: BatteryChargingIcon,
  battery_power: BatteryChargingIcon,
  price: EuroIcon,
};

export function metricIcon(metric: Metric): LucideIcon {
  return METRIC_ICONS[metric] ?? GaugeIcon;
}

export const ORIGIN_ICONS: Record<InstallationOrigin, LucideIcon> = {
  measured: ActivityIcon,
  simulated: FlaskConicalIcon,
  declarative: ClipboardListIcon,
  no_data: CircleXIcon,
};
