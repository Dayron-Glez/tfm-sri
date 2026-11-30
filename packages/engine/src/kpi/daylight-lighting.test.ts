import { describe, expect, it } from 'vitest';
import { daylightLightingKpis } from './daylight-lighting.ts';
import { dataset, every, thresholds, type SeriesSpec } from './test-series.ts';

const DAY = 24 * 60;
type Minutes = (minutes: number) => boolean;
const LUX_PER_WATT_M2 = 0.8;

/** Radiación de 7:00 a 19:00, con 600 W/m² a mediodía. */
const radiation = (minutes: number) => Math.max(0, 600 * Math.sin((Math.PI * (minutes - 420)) / 720));
const daylight = (minutes: number) => LUX_PER_WATT_M2 * radiation(minutes);

const outdoor = (scale = 1): SeriesSpec => ({
  installation: 'weather',
  installationType: 'weather_service',
  zone: 'exterior',
  metric: 'solar_radiation',
  samples: every(5, 0, DAY, (minutes) => scale * radiation(minutes)),
});
const indoor = (artificial: (minutes: number) => number): SeriesSpec => ({
  installation: 'living_room_environment',
  zone: 'living_room',
  metric: 'illuminance',
  samples: every(5, 0, DAY, (minutes) => daylight(minutes) + artificial(minutes)),
});
const presence = (isOccupied: Minutes): SeriesSpec => ({
  installation: 'living_room_environment',
  zone: 'living_room',
  metric: 'occupancy',
  samples: every(5, 0, DAY, (minutes) => (isOccupied(minutes) ? 1 : 0)),
});

/** De 6:00 a 12:00 y de 18:00 a 23:00. */
const occupied: Minutes = (minutes) => (minutes >= 360 && minutes < 720) || (minutes >= 1080 && minutes < 1380);
/** Interruptor: se enciende si está oscuro y se apaga al salir. */
const manual = (minutes: number) => (occupied(minutes) && daylight(minutes) < 80 ? 250 : 0);
/** Regulación: la artificial completa hasta 500 lux. */
const regulated = (minutes: number) => (occupied(minutes) ? Math.max(0, 500 - daylight(minutes)) : 0);

function kpis(specs: readonly SeriesSpec[]) {
  const data = dataset(specs);
  const find = (metric: string) => data.series.find((series) => series.point.metric === metric);
  const illuminance = find('illuminance');
  const outside = find('solar_radiation') ?? find('pv_power');
  if (!illuminance || !outside) throw new Error('Faltan series');
  return daylightLightingKpis(data, { illuminance, outdoor: outside, occupancy: find('occupancy') }, thresholds.kpi);
}

describe('KPIs de L-2', () => {
  it('con interruptor, la artificial no depende de la natural', () => {
    const result = kpis([outdoor(), indoor(manual), presence(occupied)]);
    expect(result.daylightFactor).toBeCloseTo(LUX_PER_WATT_M2);
    expect(result.litIntervals).toBeGreaterThan(50);
    expect(result.artificialSlope).toBeCloseTo(0);
    // La artificial vale siempre 250 lux: la correlación que quede es redondeo.
    expect(Math.abs(result.correlation ?? 0)).toBeLessThan(0.2);
  });

  it('regulada, la artificial baja lo que sube la natural', () => {
    const result = kpis([outdoor(), indoor(regulated), presence(occupied)]);
    expect(result.daylightFactor).toBeCloseTo(LUX_PER_WATT_M2);
    expect(result.artificialSlope).toBeCloseTo(-1);
    expect(result.correlation).toBeCloseTo(-1);
  });

  it('con la potencia FV en vez de la radiación, cambia el factor pero no la pendiente', () => {
    const pv: SeriesSpec = {
      ...outdoor(5),
      installation: 'inverter',
      installationType: 'pv_inverter',
      zone: '*',
      metric: 'pv_power',
    };
    const result = kpis([pv, indoor(regulated), presence(occupied)]);
    expect(result.daylightFactor).toBeCloseTo(LUX_PER_WATT_M2 / 5);
    expect(result.artificialSlope).toBeCloseTo(-1);
  });

  it('sin ocupación cuentan todos los intervalos, también la luz olvidada', () => {
    const forgotten = (minutes: number) => manual(minutes) + (minutes < 60 ? 250 : 0);
    const withPresence = kpis([outdoor(), indoor(forgotten), presence(occupied)]);
    const without = kpis([outdoor(), indoor(forgotten)]);
    expect(without.litIntervals - withPresence.litIntervals).toBe(12);
  });

  it('sin sol no se puede separar la luz natural', () => {
    expect(kpis([outdoor(0), indoor(manual), presence(occupied)])).toEqual({
      daylightFactor: null,
      litIntervals: 0,
      artificialSlope: null,
      correlation: null,
    });
  });
});
