import type { EstimateResponse } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import type { Place } from './places.ts';
import {
  coverageGroups,
  coverageParts,
  estimateLead,
  filterUnits,
  gaugeSegments,
  onlyDeclared,
  simulatedNote,
  sortUnits,
  sriClassScale,
  summaryInsights,
  unitDataOrigin,
  unitFilterCounts,
  unitRows,
  type UnitRow,
} from './summary-view.ts';

const CLASSES: EstimateResponse['sriClasses'] = [
  { class: 'Above 90%', min: 90, max: 100 },
  { class: 'Lower than 20%', min: 0, max: 20 },
  { class: 'Between 20% and 35%', min: 20, max: 35 },
];

describe('escala de clases', () => {
  it('de menor a mayor, con la clase de la estimación marcada', () => {
    expect(sriClassScale(CLASSES, 10.9)).toEqual([
      { position: 1, min: 0, max: 20, name: 'menos del 20 %', current: true },
      { position: 2, min: 20, max: 35, name: 'del 20 al 35 %', current: false },
      { position: 3, min: 90, max: 100, name: 'más del 90 %', current: false },
    ]);
  });

  it('un corte va a la clase de arriba, y el 100 a la última', () => {
    expect(sriClassScale(CLASSES, 20).map((step) => step.current)).toEqual([false, true, false]);
    expect(sriClassScale(CLASSES, 100).map((step) => step.current)).toEqual([false, false, true]);
  });

  it('sin estimación, ninguna marcada', () => {
    expect(sriClassScale(CLASSES, null).some((step) => step.current)).toBe(false);
  });
});

describe('lectura de la cifra', () => {
  const real = { databaseIsSimulation: false, onlyDeclared: false };

  it('dice en qué clase cae y de qué sale', () => {
    expect(estimateLead(sriClassScale(CLASSES, 10.9), real)).toBe(
      'Con los datos de la ventana y lo declarado, el edificio está en la primera de las 3 clases del SRI.',
    );
    expect(estimateLead(sriClassScale(CLASSES, 95), { ...real, databaseIsSimulation: true })).toBe(
      'Con los datos simulados y lo declarado, el edificio está en la tercera de las 3 clases del SRI.',
    );
  });

  it('solo con lo declarado, avisa de que no dice cómo funciona', () => {
    expect(estimateLead(sriClassScale(CLASSES, 10.9), { ...real, onlyDeclared: true })).toMatch(/solo de lo declarado/);
  });

  it('sin clase, lo dice', () => {
    expect(estimateLead(sriClassScale(CLASSES, null), real)).toMatch(/no tiene clase/);
  });
});

describe('tramos del medidor', () => {
  const strokes = (total: number | null) =>
    gaugeSegments(sriClassScale(CLASSES, total), total, 2, 1).map((segment) => [
      segment.start,
      segment.filledEnd,
      segment.end,
    ]);

  it('cada clase con su hueco y acortada por el remate; el arco empieza en 0 y acaba en 100', () => {
    expect(strokes(10)).toEqual([
      [1, 9, 18],
      [22, null, 33],
      [92, null, 99],
    ]);
  });

  it('las clases superadas van enteras y la cifra no rellena el hueco', () => {
    expect(strokes(20)).toEqual([
      [1, 18, 18],
      [22, null, 33],
      [92, null, 99],
    ]);
  });

  it('una cifra justo pasado el hueco deja un punto al principio del tramo', () => {
    expect(strokes(21.5)[1]).toEqual([22, 22, 33]);
    expect(strokes(100)[2]).toEqual([92, 99, 99]);
  });

  it('sin estimación, nada relleno', () => {
    expect(strokes(null).every(([, filledEnd]) => filledEnd === null)).toBe(true);
  });
});

describe('cobertura', () => {
  const coverage: EstimateResponse['coverage'] = {
    inferred: ['L-2', 'MC-3'],
    declared: ['H-2'],
    absentScoredZero: [],
    notEvaluable: ['E-4'],
    excluded: ['C-1', 'C-2'],
    simulated: ['L-2'],
  };

  it('cinco partes en orden fijo, también las vacías', () => {
    expect(coverageParts(coverage).map((part) => [part.key, part.count, part.scores, part.legend])).toEqual([
      ['inferred', 2, true, 'Inferidos con datos'],
      ['declared', 1, true, 'Declarados'],
      ['absentScoredZero', 0, true, 'Ausentes (puntúan 0)'],
      ['notEvaluable', 1, false, 'No evaluables'],
      ['excluded', 2, false, 'Fuera por el triaje'],
    ]);
  });

  it('dos grupos con su recuento; en la barra, solo las partes con servicios', () => {
    const groups = coverageGroups(coverageParts(coverage));
    expect(groups.map((group) => [group.label, group.count, group.parts.map((part) => part.key)])).toEqual([
      ['Puntúan', 3, ['inferred', 'declared']],
      ['No puntúan', 3, ['notEvaluable', 'excluded']],
    ]);
  });

  it('si nada puntúa, solo el grupo de lo que no', () => {
    const nothing = { ...coverage, inferred: [], declared: [] };
    expect(coverageGroups(coverageParts(nothing)).map((group) => group.label)).toEqual(['No puntúan']);
  });
});

describe('nota de simulados', () => {
  it('cuántos inferidos usan datos simulados, con sus ids', () => {
    expect(simulatedNote({ inferred: ['H-1a', 'L-2', 'E-4'], simulated: ['H-1a', 'L-2'] }, false)).toEqual({
      text: '2 de los 3 servicios inferidos usan datos simulados',
      serviceIds: ['H-1a', 'L-2'],
    });
    expect(simulatedNote({ inferred: ['L-2', 'E-4'], simulated: ['L-2'] }, false)?.text).toBe(
      '1 de los 2 servicios inferidos usa datos simulados',
    );
  });

  it('en la base de simulación, lo dice para todos', () => {
    expect(simulatedNote({ inferred: ['L-2'], simulated: ['L-2'] }, true)?.text).toBe(
      'Base de simulación: todos los servicios inferidos son simulados',
    );
  });

  it('sin simulados, sin nota', () => {
    expect(simulatedNote({ inferred: ['E-4'], simulated: [] }, false)).toBeNull();
  });
});

const place = (label: string): Place => ({ label, kind: 'zone', icon: 'room' });

const estimate: Pick<EstimateResponse, 'results' | 'services' | 'simulation'> = {
  simulation: false,
  services: [
    {
      serviceId: 'L-2',
      name: 'Control de la luz artificial según la luz natural',
      shortName: 'Luz según la luz natural',
      domain: 'lighting',
      status: 'inferred',
      levels: [3],
      maxLevel: 4,
      usesSimulatedData: true,
    },
    {
      serviceId: 'MC-3',
      name: 'Gestión del horario de funcionamiento de la climatización',
      shortName: 'Horario de la climatización',
      domain: 'monitoring',
      status: 'not_evaluable',
      levels: [],
      maxLevel: 3,
      usesSimulatedData: false,
    },
  ],
  results: [
    {
      serviceId: 'L-2',
      unit: { id: 'living_room', zones: ['living_room'], origin: 'mixed' },
      level: 3,
      confidence: 'media',
      agreement: 0.7,
      usesSimulatedData: true,
    },
    {
      serviceId: 'MC-3',
      unit: { id: 'heater', zones: ['bathroom'], origin: 'measured' },
      level: 'desconocido',
      confidence: 'alta',
      agreement: 1,
      usesSimulatedData: false,
    },
  ],
};

const rows = unitRows(
  estimate,
  new Map([
    ['living_room', place('Salón · planta baja')],
    ['heater', place('Emisor de calor · Baño, planta 2')],
  ]),
  new Map([['lighting', 'Iluminación']]),
);

describe('filas de unidades', () => {
  it('juntan el resultado, el servicio, el lugar y el dominio', () => {
    expect(rows[0]).toMatchObject({
      key: 'L-2|living_room',
      serviceName: 'Control de la luz artificial según la luz natural',
      serviceShortName: 'Luz según la luz natural',
      domainName: 'Iluminación',
      place: { label: 'Salón · planta baja' },
      dataOrigin: 'mixed',
      simulated: true,
      level: 3,
      maxLevel: 4,
    });
  });

  it('«desconocido» es un nivel null; un dominio sin nombre, su id', () => {
    expect(rows[1]).toMatchObject({ level: null, simulated: false, domainName: 'monitoring' });
  });

  it('en la base de simulación todo es simulado', () => {
    const simulated = unitRows({ ...estimate, simulation: true }, new Map(), new Map());
    expect(simulated.every((row) => row.simulated && row.dataOrigin === 'simulated')).toBe(true);
  });

  it('una unidad medida con series simuladas no sale «medido» (D-28)', () => {
    const measuredWithSimulated = unitRows(
      {
        ...estimate,
        results: [{ ...estimate.results[1]!, usesSimulatedData: true }],
      },
      new Map(),
      new Map(),
    );
    expect(measuredWithSimulated[0]).toMatchObject({ dataOrigin: 'mixed', simulated: true });
  });
});

describe('solo lo declarado', () => {
  it('con estimación y ninguna unidad con nivel', () => {
    expect(onlyDeclared(12.5, [{ level: null }, { level: null }])).toBe(true);
  });

  it('también sin ninguna unidad con regla', () => {
    expect(onlyDeclared(12.5, [])).toBe(true);
  });

  it('no si alguna unidad tiene nivel o no hay estimación', () => {
    expect(onlyDeclared(12.5, [{ level: null }, { level: 0 }])).toBe(false);
    expect(onlyDeclared(null, [])).toBe(false);
  });
});

describe('origen de una unidad', () => {
  it('simulado en la base de simulación o si la unidad lo es', () => {
    expect(unitDataOrigin(true, 'measured', false)).toBe('simulated');
    expect(unitDataOrigin(false, 'simulated', false)).toBe('simulated');
  });

  it('mixto si la unidad lo es o si usa alguna serie simulada', () => {
    expect(unitDataOrigin(false, 'mixed', false)).toBe('mixed');
    expect(unitDataOrigin(false, 'measured', true)).toBe('mixed');
  });

  it('medido solo sin nada simulado', () => {
    expect(unitDataOrigin(false, 'measured', false)).toBe('measured');
  });
});

describe('filtro y búsqueda', () => {
  it('por chip', () => {
    expect(filterUnits(rows, 'unknown', '').map((row) => row.serviceId)).toEqual(['MC-3']);
    expect(filterUnits(rows, 'simulated', '').map((row) => row.serviceId)).toEqual(['L-2']);
    expect(unitFilterCounts(rows)).toEqual({ all: 2, known: 1, unknown: 1, simulated: 1 });
  });

  it('busca sin mayúsculas ni tildes, en el servicio, el lugar y el dominio', () => {
    expect(filterUnits(rows, 'all', 'salon').map((row) => row.serviceId)).toEqual(['L-2']);
    expect(filterUnits(rows, 'all', 'baño mc').map((row) => row.serviceId)).toEqual(['MC-3']);
    expect(filterUnits(rows, 'all', 'iluminacion')).toHaveLength(1);
    expect(filterUnits(rows, 'all', 'cocina')).toEqual([]);
  });

  it('busca en el nombre corto y en el largo (D-108)', () => {
    expect(filterUnits(rows, 'all', 'horario de la climatizacion').map((row) => row.serviceId)).toEqual(['MC-3']);
    expect(filterUnits(rows, 'all', 'luz artificial').map((row) => row.serviceId)).toEqual(['L-2']);
  });
});

describe('orden', () => {
  const row = (serviceId: string, level: number | null, agreement = 1): UnitRow => ({
    ...rows[0]!,
    key: `${serviceId}|${level}`,
    serviceId,
    level,
    agreement,
  });
  const levels = (sorted: UnitRow[]) => sorted.map((item) => item.level);

  it('«desconocido» al final en los dos sentidos', () => {
    const items = [row('A', null), row('B', 2), row('C', 0), row('D', null), row('E', 3)];
    expect(levels(sortUnits(items, 'level', 'desc'))).toEqual([3, 2, 0, null, null]);
    expect(levels(sortUnits(items, 'level', 'asc'))).toEqual([0, 2, 3, null, null]);
  });

  it('por confianza o acuerdo, las desconocidas también al final', () => {
    const items = [row('A', null, 1), row('B', 2, 0.5), row('C', 1, 0.9)];
    expect(sortUnits(items, 'agreement', 'desc').map((item) => item.serviceId)).toEqual(['C', 'B', 'A']);
    expect(sortUnits(items, 'agreement', 'asc').map((item) => item.serviceId)).toEqual(['B', 'C', 'A']);
    expect(sortUnits(items, 'confidence', 'asc').at(-1)!.serviceId).toBe('A');
  });

  it('estable: los empates conservan su orden', () => {
    const items = [row('B', 1, 0.5), row('A', 1, 0.5), row('C', 1, 0.9)];
    expect(sortUnits(items, 'agreement', 'asc').map((item) => item.serviceId)).toEqual(['B', 'A', 'C']);
  });

  it('por servicio, alfabético', () => {
    expect(sortUnits([row('MC-3', 1), row('E-4', 1)], 'service', 'asc').map((item) => item.serviceId)).toEqual([
      'E-4',
      'MC-3',
    ]);
  });
});

describe('detalles a tener en cuenta', () => {
  it('el mejor nivel y lo que queda sin juzgar; lo simulado de la base real lo dice la nota', () => {
    const insights = summaryInsights(rows, false);
    expect(insights.map((insight) => [insight.kind, insight.title])).toEqual([
      ['best', 'L-2 alcanza el nivel 3 de 4'],
      ['unknown', '1 unidad queda sin juzgar'],
    ]);
    expect(insights[0]!.text).toBe('Luz según la luz natural, en Salón · planta baja. Usa datos simulados.');
    expect(insights[0]!.keys).toEqual(['L-2|living_room']);
    expect(insights[1]!.keys).toEqual(rows.filter((row) => row.level === null).map((row) => row.key));
  });

  it('el recuento de unidades sin juzgar sale de las filas, con cuántas de cada servicio', () => {
    const unknownRow = (serviceId: string, unitId: string): UnitRow => ({
      ...rows[1]!,
      key: `${serviceId}|${unitId}`,
      serviceId,
      unitId,
    });
    const unknown = [
      unknownRow('MC-3', 'heater'),
      unknownRow('MC-3', 'ducted'),
      unknownRow('DE-2', 'heater'),
      unknownRow('L-1a', 'living_room'),
      unknownRow('L-1a', 'bedroom'),
    ];
    const insight = summaryInsights(unknown, false).find((item) => item.kind === 'unknown')!;
    expect(insight.title).toBe('5 unidades quedan sin juzgar');
    expect(insight.text).toBe('MC-3 (dos), DE-2 y L-1a (dos): faltan eventos o datos para que la regla decida.');
    expect(insight.keys).toEqual(['MC-3|heater', 'MC-3|ducted', 'DE-2|heater', 'L-1a|living_room', 'L-1a|bedroom']);
  });

  it('en la base de simulación, lo dice primero y una vez para todo', () => {
    const insights = summaryInsights(rows, true);
    expect(insights[0]!.title).toBe('Todo en esta base es simulado');
    expect(insights.filter((insight) => insight.kind === 'simulated')).toHaveLength(1);
  });

  it('sin unidades, nada que decir', () => {
    expect(summaryInsights([], false)).toEqual([]);
  });
});
