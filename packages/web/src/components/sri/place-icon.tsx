// El dibujo de un lugar del edificio (places.ts): por el uso de la zona o el
// tipo de la instalación, nunca por su id. Decorativo: el nombre va al lado.
import {
  AirVentIcon,
  BathIcon,
  BatteryMediumIcon,
  BedDoubleIcon,
  BriefcaseIcon,
  Building2Icon,
  CloudSunIcon,
  CookingPotIcon,
  DoorOpenIcon,
  DropletsIcon,
  EvChargerIcon,
  FanIcon,
  GaugeIcon,
  HeaterIcon,
  LightbulbIcon,
  MapPinIcon,
  ReceiptEuroIcon,
  SofaIcon,
  SunIcon,
  ThermometerIcon,
  TreesIcon,
  WindIcon,
  type LucideIcon,
} from 'lucide-react';
import type { PlaceIcon as PlaceIconKey } from '@/sections/places';
import { cn } from 'cn';

const ICONS: Record<PlaceIconKey, LucideIcon> = {
  building: Building2Icon,
  exterior: TreesIcon,
  room: DoorOpenIcon,
  unknown: MapPinIcon,
  living: SofaIcon,
  kitchen: CookingPotIcon,
  bedroom: BedDoubleIcon,
  bathroom: BathIcon,
  office: BriefcaseIcon,
  other: DoorOpenIcon,
  environment_sensor: ThermometerIcon,
  heating_emitter: HeaterIcon,
  split_ac: AirVentIcon,
  ducted_ac: AirVentIcon,
  heat_pump: FanIcon,
  dhw_heater: DropletsIcon,
  ventilation_unit: WindIcon,
  lighting_circuit: LightbulbIcon,
  pv_inverter: SunIcon,
  battery: BatteryMediumIcon,
  ev_charger: EvChargerIcon,
  circuit_meter: GaugeIcon,
  weather_service: CloudSunIcon,
  grid_tariff: ReceiptEuroIcon,
};

export function PlaceIcon({ icon, className }: { icon: PlaceIconKey; className?: string }) {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" className={cn('size-4 shrink-0', className)} />;
}
