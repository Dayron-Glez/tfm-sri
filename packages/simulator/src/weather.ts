// Tiempo exterior sintético. En modo híbrido se sustituirá por Open-Meteo (D-28).
import type { Timestamp } from '@sri/shared';
import type { Random } from './random.ts';

export interface Climate {
  meanTemperature: number;
  /** Semiamplitud del ciclo día-noche. */
  dailyAmplitude: number;
  skyProbabilities: { clear: number; partlyCloudy: number; overcast: number };
}

/** Sevilla en invierno: mínimas ~6 °C, máximas ~17 °C (PLAN §10.2). */
export const WINTER_MEDITERRANEAN: Climate = {
  meanTemperature: 11.5,
  dailyAmplitude: 5.5,
  skyProbabilities: { clear: 0.55, partlyCloudy: 0.3, overcast: 0.15 },
};

export interface DayWeather {
  temperatureOffset: number;
  /** Fracción de la radiación de cielo despejado que llega (0-1). */
  cloudFactor: number;
}

/** Arrastra parte de la anomalía del día anterior: los días se parecen a sus vecinos. */
export function nextDayWeather(previous: DayWeather | undefined, climate: Climate, random: Random): DayWeather {
  const draw = random.next();
  const { clear, partlyCloudy } = climate.skyProbabilities;
  const cloudFactor = draw < clear ? 1 : draw < clear + partlyCloudy ? 0.6 : 0.2;
  const temperatureOffset = 0.6 * (previous?.temperatureOffset ?? 0) + random.normal(0, 1.2);
  return { temperatureOffset, cloudFactor };
}

/** Mínima hacia las 3 h solares y máxima hacia las 15 h; los días cubiertos oscilan menos. */
export function outdoorTemperature(solarHour: number, day: DayWeather, climate: Climate): number {
  const amplitude = climate.dailyAmplitude * (0.5 + 0.5 * day.cloudFactor);
  return climate.meanTemperature + day.temperatureOffset + amplitude * Math.sin((2 * Math.PI * (solarHour - 9)) / 24);
}

/** Radiación global horizontal en W/m², con el modelo de cielo despejado de Haurwitz. */
export function solarRadiation(
  timestamp: Timestamp,
  latitude: number,
  longitude: number,
  dayOfYear: number,
  day: DayWeather,
): number {
  const sinElevation = sunSinElevation(timestamp, latitude, longitude, dayOfYear);
  if (sinElevation <= 0) return 0;
  const clearSky = 1098 * sinElevation * Math.exp(-0.057 / sinElevation);
  return clearSky * day.cloudFactor;
}

export function solarHour(timestamp: Timestamp, longitude: number): number {
  const utcHour = (timestamp / 3_600_000) % 24;
  return (utcHour + longitude / 15 + 24) % 24;
}

function sunSinElevation(timestamp: Timestamp, latitude: number, longitude: number, dayOfYear: number): number {
  const toRadians = Math.PI / 180;
  const declination = 23.44 * toRadians * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const hourAngle = 15 * toRadians * (solarHour(timestamp, longitude) - 12);
  const latitudeRadians = latitude * toRadians;
  return (
    Math.sin(latitudeRadians) * Math.sin(declination) +
    Math.cos(latitudeRadians) * Math.cos(declination) * Math.cos(hourAngle)
  );
}
