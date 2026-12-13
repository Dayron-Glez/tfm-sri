import { API_APPLICABILITY_STATES, SERVICE_STATUSES, SOURCE_STATES } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  APPLICABILITY_LABELS,
  SERVICE_STATUS_LABELS,
  SOURCE_STATE_LABELS,
  addDays,
  connectorLabel,
  dailyHeading,
  formatClock,
  formatDate,
  formatDayTime,
  formatDays,
  formatDayLong,
  formatDayShort,
  formatDateTime,
  formatDuration,
  formatInstantDay,
  formatSince,
  localDay,
  floorLabel,
  formatElapsed,
  formatLevel,
  formatPercent,
  formatShare,
  isSimulated,
  pageTitle,
  periodLabel,
  shortPeriodLabel,
  windowLabel,
} from './format.ts';

describe('formato de la web', () => {
  it('porcentajes y números con coma decimal', () => {
    expect(formatPercent(7.799)).toBe('7,8 %');
    expect(formatPercent(null)).toBe('—');
    expect(formatShare(0.8333)).toBe('83 %');
  });

  it('fechas en día/mes/año, y la hora en la zona del edificio', () => {
    expect(formatDate('2026-12-07')).toBe('7/12/2026');
    expect(formatDateTime('2026-12-04T10:40:00.000Z', 'Europe/Madrid')).toBe('4/12/2026, 11:40');
  });

  it('niveles', () => {
    expect(formatLevel(2)).toBe('2');
    expect(formatLevel('desconocido')).toBe('desconocido');
  });

  it('el texto de la ventana y qué se marca como simulado', () => {
    expect(windowLabel({ from: '2026-12-07', to: '2026-12-14', days: 7 })).toBe(
      'Del 7/12/2026 al 14/12/2026 (sin incluirlo), 7 días.',
    );
    expect(isSimulated(false, 'measured')).toBe(false);
    expect(isSimulated(false, 'mixed')).toBe(true);
    expect(isSimulated(true, 'measured')).toBe(true);
  });

  it('hay un texto para cada valor de los enumerados del contrato', () => {
    expect(Object.keys(APPLICABILITY_LABELS).sort()).toEqual([...API_APPLICABILITY_STATES].sort());
    expect(Object.keys(SERVICE_STATUS_LABELS).sort()).toEqual([...SERVICE_STATUSES].sort());
    expect(Object.keys(SOURCE_STATE_LABELS).sort()).toEqual([...SOURCE_STATES].sort());
  });
});

describe('título de la pestaña', () => {
  it('lleva la sección y el edificio; sin edificio todavía, solo la sección', () => {
    expect(pageTitle('Datos', 'Vivienda de Sevilla')).toBe('Datos · Vivienda de Sevilla · SRI');
    expect(pageTitle('Resumen', undefined)).toBe('Resumen · SRI');
  });
});

describe('periodo', () => {
  it('los días de la ventana concuerdan en número', () => {
    expect(formatDays(1)).toBe('1 día');
    expect(formatDays(7)).toBe('7 días');
    expect(formatDays(1, true)).toBe('1 día simulado');
    expect(formatDays(7, true)).toBe('7 días simulados');
    expect(windowLabel({ from: '2026-12-07', to: '2026-12-08', days: 1 })).toBe(
      'Del 7/12/2026 al 8/12/2026 (sin incluirlo), 1 día.',
    );
  });

  it('suma días cruzando meses, años y el cambio de hora', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26');
  });

  it('el día de hoy sale en la zona del edificio', () => {
    expect(localDay(new Date('2026-12-08T23:30:00Z'), 'Europe/Madrid')).toBe('2026-12-09');
    expect(localDay(new Date('2026-12-08T22:30:00Z'), 'Europe/Madrid')).toBe('2026-12-08');
  });

  it('el último día incluido, aunque la API pida el siguiente', () => {
    expect(periodLabel({ from: '2026-11-29', to: '2026-12-06' })).toBe('29/11/2026 – 5/12/2026');
    expect(periodLabel({ from: '2026-11-29' })).toBe('Desde el 29/11/2026');
    expect(periodLabel({ to: '2026-12-06' })).toBe('Hasta el 5/12/2026');
    expect(periodLabel({})).toBe('Últimos 7 días');
  });

  it('la ventana en corto, con el último día incluido', () => {
    expect(shortPeriodLabel({ from: '2026-11-29', to: '2026-12-06' })).toBe('29 nov – 5 dic');
    expect(shortPeriodLabel({ from: '2026-11-01', to: '2026-11-08' })).toBe('1 – 7 nov');
    expect(shortPeriodLabel({ from: '2026-12-31', to: '2027-01-02' })).toBe('31 dic – 1 ene');
    expect(shortPeriodLabel({ from: '2026-12-07', to: '2026-12-08' })).toBe('7 dic');
  });
});

describe('cronómetro', () => {
  it('minutos y segundos con dos cifras', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(37)).toBe('0:37');
    expect(formatElapsed(125.9)).toBe('2:05');
    expect(formatElapsed(3600)).toBe('60:00');
  });

  it('nunca negativo', () => {
    expect(formatElapsed(-3)).toBe('0:00');
  });
});

describe('días y series por días', () => {
  it('días cortos y largos, sin moverse con la zona horaria', () => {
    expect(formatDayShort('2026-11-30')).toBe('30 nov');
    expect(formatDayLong('2026-11-30')).toBe('lunes 30 nov');
    expect(formatDayLong('2027-01-01')).toBe('viernes 1 ene');
  });

  it('las medias llevan la métrica y su unidad', () => {
    expect(dailyHeading('mean', '°C', 'temperature')).toEqual({ title: 'Temperatura', meta: 'media diaria · °C' });
  });

  it('las horas activas dicen qué cuentan según la métrica', () => {
    expect(dailyHeading('hours_active', 'h', 'occupancy').title).toBe('Horas al día con la zona ocupada');
    expect(dailyHeading('hours_active', 'h', 'contact').title).toBe('Horas al día con la ventana abierta');
    expect(dailyHeading('hours_active', 'h', 'humidity')).toEqual({
      title: 'Horas al día con valor 1',
      meta: 'total del día · h',
    });
    expect(dailyHeading('daily_increase', 'kWh', 'energy')).toEqual({ title: 'Energía', meta: 'total del día · kWh' });
  });
});

describe('plantas', () => {
  it('planta baja, plantas y sótanos', () => {
    expect(floorLabel(0)).toBe('planta baja');
    expect(floorLabel(2)).toBe('planta 2');
    expect(floorLabel(-1)).toBe('sótano 1');
  });
});

describe('estado de la ingesta', () => {
  // Los espacios entre cifra y unidad son duros: aquí se escriben normales.
  const plain = (text: string) => text.replaceAll(' ', ' ');

  it('duraciones en corto, sin partir la cifra de su unidad', () => {
    expect(plain(formatDuration(30))).toBe('30 s');
    expect(plain(formatDuration(66.4))).toBe('1 min');
    expect(plain(formatDuration(2700))).toBe('45 min');
    expect(plain(formatDuration(6000))).toBe('1 h 40 min');
    expect(plain(formatDuration(86_400))).toBe('24 h');
    expect(formatDuration(6000)).not.toContain(' ');
  });

  it('días y horas en la zona del edificio', () => {
    expect(formatDayTime('2026-12-02T01:00:00.000Z', 'Europe/Madrid')).toBe('2 dic, 02:00');
    expect(formatInstantDay('2026-12-01T23:30:00.000Z', 'Europe/Madrid')).toBe('2 dic');
    expect(formatClock('2026-12-02T01:00:00.000Z', 'Europe/Madrid')).toBe('02:00');
  });

  it('cuánto hace del último dato, contado a la hora', () => {
    const now = '2026-12-05T23:03:00.000Z';
    expect(formatSince(null, now)).toBe('nunca');
    expect(plain(formatSince('2026-12-05T23:00:00.000Z', now))).toBe('en la última hora');
    expect(plain(formatSince('2026-12-05T22:00:00.000Z', now))).toBe('hace 1 h');
    expect(plain(formatSince('2026-12-05T00:00:00.000Z', now))).toBe('hace 23 h');
    expect(plain(formatSince('2026-12-04T23:00:00.000Z', now))).toBe('hace 1 día');
    expect(plain(formatSince('2026-12-02T01:00:00.000Z', now))).toBe('hace 3 días');
  });

  it('el nombre de cada conector, o su id si no se conoce', () => {
    expect(connectorLabel('mqtt-z2m')).toBe('Zigbee');
    expect(connectorLabel('modbus-tcp')).toBe('Modbus TCP');
    expect(connectorLabel('lorawan')).toBe('lorawan');
  });
});
