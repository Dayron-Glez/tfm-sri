import type { ComparisonResponse } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import type { Place } from './places.ts';
import {
  accuracyItems,
  accuracyWeekResults,
  campaignHeader,
  campaignInProgress,
  campaignRows,
  campaignStats,
  campaignSummary,
  campaignWeeks,
  changeRows,
  changesMeta,
  confusionFootnote,
  confusionMatrix,
  selectedAccuracyItem,
  levelAxisMax,
  localDay,
  noChangesText,
  scenariosState,
  simulatedRowsInReal,
  stabilitySlots,
  weekStrip,
} from './scenarios-view.ts';

type Row = ComparisonResponse['rows'][number];
type Level = Row['inferred'];
const U = 'desconocido';
const NBSP = ' ';
/** Quita los espacios duros para comparar los textos. */
const plain = (text: string) => text.replaceAll(NBSP, ' ');

// Las seis semanas de la campaña de la vivienda (D-93), como las da la API.
const WEEKS = [
  { period: 'Referencia', periodFrom: '2026-11-28', week: 1, first: '2026-11-28', last: '2026-12-04' },
  { period: 'Referencia', periodFrom: '2026-11-28', week: 2, first: '2026-12-05', last: '2026-12-11' },
  { period: 'Escenario 1', periodFrom: '2026-12-12', week: 1, first: '2026-12-12', last: '2026-12-18' },
  { period: 'Escenario 1', periodFrom: '2026-12-12', week: 2, first: '2026-12-19', last: '2026-12-25' },
  { period: 'Escenario 2', periodFrom: '2026-12-26', week: 1, first: '2026-12-26', last: '2027-01-01' },
  { period: 'Escenario 2', periodFrom: '2026-12-26', week: 2, first: '2027-01-02', last: '2027-01-08' },
];
const UNIT: Record<string, string> = {
  'MC-3': 'bathroom_f2_heater',
  'DE-2': 'bathroom_f2_heater',
  'L-1a': 'bedroom_f3',
  'E-4': '*',
};
const SHORT_NAMES = new Map([
  ['MC-3', 'Horario de la climatización'],
  ['DE-2', 'Ventanas y climatización'],
  ['L-1a', 'Luz según ocupación'],
  ['E-4', 'Autoconsumo solar'],
]);
const PLACES = new Map<string, Place>([
  ['bathroom_f2_heater', { label: 'Calefactor del baño · Baño, planta 2', kind: 'installation', icon: 'unknown' }],
  ['bedroom_f3', { label: 'Dormitorio · planta 3', kind: 'zone', icon: 'bedroom' }],
  ['*', { label: 'Todo el edificio', kind: 'building', icon: 'building' }],
]);

interface ServiceWeeks {
  expected: number[];
  inferred: Level[];
  confidence?: Row['confidence'][];
  coverage?: number[];
}

function rowsOf(services: Record<string, ServiceWeeks>, simulated: boolean): Row[] {
  return WEEKS.flatMap((week, index) =>
    Object.entries(services).flatMap(([serviceId, data]): Row[] => {
      const expected = data.expected[index];
      const inferred = data.inferred[index];
      if (expected === undefined || inferred === undefined) return [];
      return [
        {
          ...week,
          windowFirst: week.periodFrom,
          serviceId,
          unitId: UNIT[serviceId]!,
          expected,
          inferred,
          confidence: data.confidence?.[index] ?? 'alta',
          hit: inferred === expected,
          simulated,
          dataCoverage: data.coverage?.[index] ?? 1,
        },
      ];
    }),
  );
}

/** El resumen que haría el motor con esas filas. */
function summaryOf(rows: readonly Row[], changes: ComparisonResponse['real']['changes']): ComparisonResponse['real'] {
  const ids = [...new Set(rows.map((row) => row.serviceId))].sort();
  return {
    services: ids.map((serviceId) => {
      const own = rows.filter((row) => row.serviceId === serviceId);
      const cells = new Map<string, { expected: number; inferred: Level; count: number }>();
      for (const row of own) {
        const key = `${row.expected}|${row.inferred}`;
        const cell = cells.get(key) ?? { expected: row.expected, inferred: row.inferred, count: 0 };
        cell.count += 1;
        cells.set(key, cell);
      }
      const hits = own.filter((row) => row.hit).length;
      return { serviceId, compared: own.length, hits, accuracy: hits / own.length, confusion: [...cells.values()] };
    }),
    changes,
  };
}

const change = (
  period: string,
  periodFrom: string,
  serviceId: string,
  previous: number,
  current: number,
  detectionWeek: number | null,
  stabilizationWeek: number | null,
): ComparisonResponse['real']['changes'][number] => ({
  serviceId,
  unitId: UNIT[serviceId]!,
  previous,
  current,
  direction: current > previous ? 'up' : 'down',
  period,
  periodFrom,
  weeksCompared: 2,
  detectionWeek,
  stabilizationWeek,
});

// La campaña simulada con el diario con que se generó (D-101): 17 de 24 y 6 cambios.
const SIM_ROWS = rowsOf(
  {
    'MC-3': {
      expected: [0, 0, 1, 1, 0, 0],
      inferred: [U, 1, 1, 1, 0, 0],
      confidence: ['alta', 'baja', 'alta', 'alta', 'alta', 'alta'],
    },
    'DE-2': { expected: [0, 0, 0, 0, 1, 1], inferred: [U, 0, U, 0, 1, 1] },
    'L-1a': { expected: [0, 0, 0, 0, 2, 2], inferred: [0, 0, 0, 0, 2, 2] },
    'E-4': { expected: [0, 0, 1, 1, 0, 0], inferred: [U, 0, U, 1, U, 0] },
  },
  true,
);
const SIM_CHANGES = [
  change('Escenario 1', '2026-12-12', 'E-4', 0, 1, 2, 2),
  change('Escenario 1', '2026-12-12', 'MC-3', 0, 1, 1, 1),
  change('Escenario 2', '2026-12-26', 'DE-2', 0, 1, 1, 1),
  change('Escenario 2', '2026-12-26', 'E-4', 1, 0, 2, 2),
  change('Escenario 2', '2026-12-26', 'L-1a', 0, 2, 1, 1),
  change('Escenario 2', '2026-12-26', 'MC-3', 1, 0, 1, 1),
];
const SIM: ComparisonResponse = {
  building: 'seville-house',
  database: 'sri_sim',
  simulation: true,
  pending: [],
  rows: SIM_ROWS,
  real: { services: [], changes: [] },
  simulated: summaryOf(SIM_ROWS, SIM_CHANGES),
};

// La campaña real el 8 de diciembre: una semana comparada y cinco pendientes.
const REAL_ROWS = rowsOf(
  {
    'MC-3': { expected: [0], inferred: [0], confidence: ['baja'] },
    'DE-2': { expected: [0], inferred: [U] },
    'L-1a': { expected: [0], inferred: [U] },
    'E-4': { expected: [0], inferred: [0], coverage: [0.57] },
  },
  false,
);
const REAL: ComparisonResponse = {
  building: 'seville-house',
  database: 'sri_real',
  simulation: false,
  pending: WEEKS.slice(1).map((week) => ({
    period: week.period,
    periodFrom: week.periodFrom,
    week: week.week,
    first: week.first,
    last: week.last,
    comparedOn: nextDay(week.last),
  })),
  rows: REAL_ROWS,
  real: summaryOf(REAL_ROWS, []),
  simulated: { services: [], changes: [] },
};

function nextDay(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

const TODAY = '2026-12-08';

describe('qué se enseña', () => {
  it('sin filas ni semanas pendientes no hay diario; con pendientes, la campaña aún no ha cerrado ninguna', () => {
    const empty = { ...SIM, rows: [], simulated: { services: [], changes: [] } };
    expect(scenariosState(empty)).toBe('no-diary');
    expect(scenariosState({ ...REAL, rows: [], pending: REAL.pending })).toBe('pending');
    expect(scenariosState(REAL)).toBe('ready');
  });

  it('la campaña real sigue en marcha mientras le quedan semanas; la simulada, nunca', () => {
    expect(campaignInProgress(REAL)).toBe(true);
    expect(campaignInProgress({ ...REAL, rows: [] })).toBe(true);
    expect(campaignInProgress({ ...REAL, pending: [] })).toBe(false);
    expect(campaignInProgress({ ...SIM, pending: REAL.pending })).toBe(false);
  });

  it('en la base real, las filas con datos simulados no entran en la campaña (D-28)', () => {
    const mixed = { ...REAL, rows: [...REAL_ROWS, { ...REAL_ROWS[0]!, unitId: 'virtual_heater', simulated: true }] };
    expect(campaignRows(mixed)).toHaveLength(4);
    expect(campaignSummary(mixed)).toBe(mixed.real);
    expect(campaignRows(SIM)).toHaveLength(24);
    expect(campaignSummary(SIM)).toBe(SIM.simulated);
    expect(simulatedRowsInReal(mixed, SHORT_NAMES, PLACES)).toEqual([
      expect.objectContaining({ serviceId: 'MC-3', shortName: 'Horario de la climatización', hits: 1, compared: 1 }),
    ]);
    expect(simulatedRowsInReal(SIM, SHORT_NAMES, PLACES)).toEqual([]);
  });
});

describe('semanas de la campaña', () => {
  const weeks = campaignWeeks(REAL, TODAY);

  it('junta las comparadas y las pendientes en orden, con la semana en curso a medias', () => {
    expect(weeks.map((week) => `${week.period} S${week.week} ${week.state}`)).toEqual([
      'Referencia S1 compared',
      'Referencia S2 current',
      'Escenario 1 S1 pending',
      'Escenario 1 S2 pending',
      'Escenario 2 S1 pending',
      'Escenario 2 S2 pending',
    ]);
    // El 8 de diciembre es el cuarto día de la semana del 5 al 11.
    expect(weeks[1]!.progress).toBeCloseTo(4 / 7);
    expect(weeks[0]!.progress).toBe(1);
    expect(weeks[2]!.progress).toBe(0);
  });

  it('la tira agrupa por periodo y dice cuándo se compara cada semana', () => {
    const strip = weekStrip(weeks);
    expect(strip.map((group) => group.period)).toEqual(['Referencia', 'Escenario 1', 'Escenario 2']);
    expect(strip[0]!.items.map((week) => [week.label, week.state, plain(week.sub)])).toEqual([
      ['S1', 'comparada', '28 nov – 4 dic'],
      ['S2', 'en curso', 'se compara el 12 dic'],
    ]);
    expect(plain(strip[2]!.items[1]!.sub)).toBe('se compara el 9 ene');
    expect(plain(strip[0]!.items[1]!.aria)).toBe('Referencia, semana 2: en curso, se compara el 12 dic');
  });

  it('el día de hoy sale en la zona del edificio', () => {
    expect(localDay(new Date('2026-12-08T23:30:00Z'), 'Europe/Madrid')).toBe('2026-12-09');
    expect(localDay(new Date('2026-12-08T22:30:00Z'), 'Europe/Madrid')).toBe('2026-12-08');
  });
});

describe('tarjeta de la campaña', () => {
  it('real: el periodo, cuántas semanas van y cuándo se compara la siguiente', () => {
    const header = campaignHeader(REAL, campaignWeeks(REAL, TODAY));
    expect(header.title).toBe('Campaña real');
    expect(plain(header.meta)).toBe('28 nov – 8 ene · 1 de 6 semanas comparadas · la siguiente, el 12 dic');
  });

  it('simulada: todas comparadas', () => {
    const header = campaignHeader(SIM, campaignWeeks(SIM, TODAY));
    expect(header.title).toBe('Campaña simulada');
    expect(plain(header.meta)).toBe('28 nov – 8 ene · 6 de 6 semanas comparadas');
  });

  it('simulada: 70,8 %, 6 de 6 cambios, 1,3 semanas y ninguna comparación con huecos', () => {
    const stats = campaignStats(SIM_ROWS, SIM_CHANGES, []).map((stat) => ({
      ...stat,
      value: plain(stat.value),
      foot: plain(stat.foot),
    }));
    expect(stats).toEqual([
      { label: 'Acierto global', value: '70,8 %', foot: '17 de 24 comparaciones · 6 sin juzgar' },
      {
        label: 'Cambios detectados',
        value: '6',
        of: '/ 6',
        foot: 'estables desde la semana en que se detectan',
      },
      {
        label: 'Detección media',
        value: '1,3',
        of: 'semanas',
        foot: 'tras cambiar de escenario · 4 de 6 en la primera',
      },
      {
        label: 'Comparaciones con huecos',
        value: '0',
        of: '/ 24',
        foot: 'todas con al menos el 90 % de los datos',
      },
    ]);
  });

  it('real: «desconocido» no acierta pero se cuenta aparte; sin cambios todavía', () => {
    const pending = campaignWeeks(REAL, TODAY).filter((week) => week.state !== 'compared');
    const stats = campaignStats(REAL_ROWS, [], pending).map((stat) => ({
      ...stat,
      value: plain(stat.value),
      foot: plain(stat.foot),
    }));
    expect(stats[0]).toEqual({ label: 'Acierto global', value: '50,0 %', foot: '2 de 4 comparaciones · 2 sin juzgar' });
    expect(stats[1]).toEqual({
      label: 'Cambios detectados',
      value: '—',
      foot: 'el primero llega con el escenario 1 (12 dic)',
    });
    expect(stats[2]).toMatchObject({ value: '—', foot: 'sin cambios todavía' });
    expect(stats[3]).toEqual({
      label: 'Comparaciones con huecos',
      value: '1',
      of: '/ 4',
      foot: 'E-4 en Referencia S1: 57 % de los datos',
    });
  });

  it('un cambio sin detectar o que tarda en estabilizarse lo dice el pie', () => {
    const [stat] = campaignStats(
      SIM_ROWS,
      [
        change('Escenario 1', '2026-12-12', 'E-4', 0, 1, null, null),
        change('Escenario 1', '2026-12-12', 'MC-3', 0, 1, 1, 2),
      ],
      [],
    ).slice(1);
    expect(stat).toMatchObject({ value: '1', of: '/ 2', foot: '1 sin detectar y 1 se estabiliza más tarde' });
  });
});

describe('acierto por servicio', () => {
  it('de más a menos aciertos, con una marca por semana: acierta, falla y sin juzgar', () => {
    const items = accuracyItems(SIM_ROWS, 0, SHORT_NAMES, PLACES);
    expect(items.map((item) => `${item.serviceId} ${item.hits} de ${item.compared}`)).toEqual([
      'L-1a 6 de 6',
      'DE-2 4 de 6',
      'MC-3 4 de 6',
      'E-4 3 de 6',
    ]);
    const heater = items.find((item) => item.serviceId === 'MC-3')!;
    expect(heater.results).toEqual(['unjudged', 'miss', 'hit', 'hit', 'hit', 'hit']);
    expect(heater.unitLabel).toBeNull();
    expect(heater.aria).toBe('MC-3, Horario de la climatización: acierta 4 de 6 semanas, 1 falla y 1 sin juzgar');
    // Por defecto, el primero que falla un nivel: es lo que hay que mirar.
    expect(selectedAccuracyItem(items, undefined, undefined)?.serviceId).toBe('MC-3');
    expect(selectedAccuracyItem(items, 'L-1a', undefined)?.serviceId).toBe('L-1a');
    // Un servicio que no está en la campaña no deja la vista sin elegido.
    expect(selectedAccuracyItem(items, 'H-1a', undefined)?.serviceId).toBe('MC-3');
  });

  it('en la base real, detrás de lo comparado van las semanas pendientes', () => {
    const items = accuracyItems(REAL_ROWS, 5, SHORT_NAMES, PLACES);
    expect(items.map((item) => item.serviceId)).toEqual(['E-4', 'MC-3', 'DE-2', 'L-1a']);
    expect(items[2]!.results).toEqual(['unjudged', 'pending', 'pending', 'pending', 'pending', 'pending']);
    expect(items[2]!.aria).toBe('DE-2, Ventanas y climatización: acierta 0 de 1 semana, 1 sin juzgar y 5 pendientes');
  });

  it('un servicio con varias unidades lleva el lugar en cada una', () => {
    const lamp = { ...REAL_ROWS.find((row) => row.serviceId === 'L-1a')!, unitId: 'living_room' };
    const items = accuracyItems([...REAL_ROWS, lamp], 0, SHORT_NAMES, PLACES);
    expect(items.filter((item) => item.serviceId === 'L-1a').map((item) => item.unitLabel)).toEqual([
      'Dormitorio · planta 3',
      'living_room',
    ]);
    // La ruta elige la unidad: «Atrás» de una a otra cambia la gráfica, no solo la URL.
    expect(selectedAccuracyItem(items, 'L-1a', 'living_room')?.unitId).toBe('living_room');
    expect(selectedAccuracyItem(items, 'L-1a', 'bedroom_f3')?.unitId).toBe('bedroom_f3');
    expect(selectedAccuracyItem(items, 'L-1a', undefined)?.unitId).toBe('bedroom_f3');
  });
});

describe('estabilidad', () => {
  it('una ranura por semana; solo las comparadas llevan punto, sin confianza si es «desconocido»', () => {
    const weeks = campaignWeeks(REAL, TODAY);
    const item = accuracyItems(REAL_ROWS, 5, SHORT_NAMES, PLACES).find((entry) => entry.serviceId === 'DE-2')!;
    const slots = stabilitySlots(item, weeks);
    expect(slots).toHaveLength(6);
    expect(slots.filter((slot) => slot.point !== null)).toHaveLength(1);
    expect(slots[0]!.point).toMatchObject({ inferred: U, confidence: null, result: 'unjudged' });
    expect(plain(slots[0]!.point!.window)).toBe('28 nov – 4 dic');
  });

  it('la tabla del acierto da el resultado de cada semana y las que faltan, pendientes', () => {
    const weeks = campaignWeeks(REAL, TODAY);
    const item = accuracyItems(REAL_ROWS, 5, SHORT_NAMES, PLACES).find((entry) => entry.serviceId === 'DE-2')!;
    expect(accuracyWeekResults(item, weeks)).toEqual(['unjudged', ...Array<string>(5).fill('pending')]);
    // Una semana comparada en la que no estaba la unidad queda vacía, no pendiente.
    const compared = weeks.map((week) => ({ ...week, state: 'compared' as const }));
    expect(accuracyWeekResults(item, compared)).toEqual(['unjudged', ...Array<null>(5).fill(null)]);
  });

  it('el eje llega al nivel máximo del catálogo; sin él, al más alto que se ve', () => {
    const item = accuracyItems(SIM_ROWS, 0, SHORT_NAMES, PLACES).find((entry) => entry.serviceId === 'L-1a')!;
    const points = stabilitySlots(item, campaignWeeks(SIM, TODAY)).flatMap((slot) => (slot.point ? [slot.point] : []));
    expect(levelAxisMax(3, points)).toBe(3);
    expect(levelAxisMax(undefined, points)).toBe(2);
  });
});

describe('confusión de toda la campaña', () => {
  it('suma la de cada servicio y marca los niveles equivocados', () => {
    const matrix = confusionMatrix(SIM.simulated);
    expect(matrix.total).toBe(24);
    expect(matrix.levels).toEqual([0, 1, 2]);
    expect(matrix.hasUnknown).toBe(true);
    expect(matrix.rows.map((row) => [row.expected, row.cells.map((cell) => cell.count)])).toEqual([
      [0, [10, 1, 0, 5]],
      [1, [0, 5, 0, 1]],
      [2, [0, 0, 2, 0]],
    ]);
    expect(matrix.rows[0]!.cells[1]).toMatchObject({ wrong: true, hit: false, bucket: 1 });
    expect(matrix.rows[0]!.cells[0]).toMatchObject({ hit: true, bucket: 4 });
    expect(matrix.rows[0]!.cells[3]).toMatchObject({ wrong: false, bucket: 3 });
  });

  it('el pie dice de qué son los no aciertos', () => {
    expect(confusionFootnote(SIM_ROWS, 6)).toBe(
      'De los 7 no aciertos, 6 son «desconocido» (la regla no tiene evidencia suficiente para juzgar) y 1 es un ' +
        'nivel equivocado: MC-3 en Referencia S2 (1 en vez de 0, confianza baja).',
    );
    expect(confusionFootnote(REAL_ROWS, 1)).toBe(
      'Los 2 no aciertos son «desconocido»: con una semana aún no hay eventos suficientes para juzgar.',
    );
    expect(
      confusionFootnote(
        REAL_ROWS.filter((row) => row.hit),
        1,
      ),
    ).toBe('Todas las comparaciones aciertan.');
  });

  it('en la base real solo salen las columnas que aparecen', () => {
    const matrix = confusionMatrix(REAL.real);
    expect(matrix.levels).toEqual([0]);
    expect(matrix.rows).toEqual([expect.objectContaining({ expected: 0 })]);
    expect(matrix.rows[0]!.cells.map((cell) => cell.count)).toEqual([2, 2]);
  });
});

describe('cambios de nivel', () => {
  it('por periodo por defecto; se puede ordenar por cualquier columna', () => {
    const byPeriod = changeRows(SIM_CHANGES, PLACES, 'period', 'asc');
    expect(byPeriod.map((row) => `${row.period} ${row.serviceId}`).slice(0, 3)).toEqual([
      'Escenario 1 E-4',
      'Escenario 1 MC-3',
      'Escenario 2 DE-2',
    ]);
    expect(byPeriod[0]).toMatchObject({
      unit: 'Todo el edificio',
      direction: 'sube de 0 a 1',
      detection: 'semana 2',
      stabilization: 'semana 2',
    });
    const byDetection = changeRows(SIM_CHANGES, PLACES, 'detection', 'desc');
    expect(byDetection.slice(0, 2).map((row) => row.serviceId)).toEqual(['E-4', 'E-4']);
    expect(changeRows(SIM_CHANGES, PLACES, 'service', 'asc')[0]!.serviceId).toBe('DE-2');
  });

  it('lo que no se ve va al final y se dice', () => {
    const missed = change('Escenario 1', '2026-12-12', 'L-1a', 0, 1, null, null);
    for (const key of ['detection', 'stabilization'] as const) {
      for (const direction of ['asc', 'desc'] as const) {
        const rows = changeRows([missed, ...SIM_CHANGES], PLACES, key, direction);
        expect(rows.at(-1)).toMatchObject({ serviceId: 'L-1a', detection: null, stabilization: null });
      }
    }
    expect(changesMeta([missed, ...SIM_CHANGES])).toBe('6 de 7 detectados');
  });

  it('sin cambios todavía: cuándo empieza el escenario siguiente y cuándo se compara', () => {
    expect(changesMeta([])).toBe('ninguno todavía');
    const pending = campaignWeeks(REAL, TODAY).filter((week) => week.state !== 'compared');
    expect(plain(noChangesText(pending, REAL_ROWS))).toBe(
      'Aún no hay cambios de escenario: el escenario 1 empieza el 12 dic y su primera semana se compara el 19 dic.',
    );
  });
});
