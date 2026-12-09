import type { DailySeries } from '@sri/shared/api';
import { describe, expect, it } from 'vitest';
import {
  canWiden,
  evidenceValue,
  ladderRungs,
  missingCount,
  missingDataNote,
  pendingJudgement,
  selectedUnit,
  serviceListGroups,
  serviceListMeta,
  unitMissesData,
  unitsMissingData,
  whyItems,
  widenedWindow,
} from './service-view.ts';
import type { UnitRow } from './summary-view.ts';

const row = (serviceId: string, unitId: string, level: number | null, overrides: Partial<UnitRow> = {}): UnitRow => ({
  key: `${serviceId}|${unitId}`,
  serviceId,
  serviceName: `Servicio ${serviceId}`,
  serviceShortName: `Corto ${serviceId}`,
  domainName: 'Iluminación',
  unitId,
  place: { label: `Lugar ${unitId}`, kind: 'zone', icon: 'room' },
  dataOrigin: 'measured',
  simulated: false,
  level,
  maxLevel: 4,
  confidence: 'alta',
  agreement: 1,
  ...overrides,
});

const rows = [
  row('L-1a', 'living_room', null, { simulated: true, dataOrigin: 'simulated' }),
  row('L-2', 'living_room', 3),
  row('L-1a', 'bedroom_f3', 0),
];

const series = (installation: string, coverages: number[]): DailySeries => ({
  installation,
  metric: 'pv_power',
  origin: 'measured',
  aggregate: 'mean',
  unit: 'W',
  points: coverages.map((coverage, index) => ({
    date: `2026-12-0${index + 1}`,
    value: coverage === 0 ? null : 800,
    coverage,
  })),
});

describe('lista de servicios con regla', () => {
  it('agrupa por servicio, cada uno una vez y con sus unidades', () => {
    const groups = serviceListGroups(rows, new Set());
    expect(groups.map((group) => [group.serviceId, group.items.map((item) => item.unitId)])).toEqual([
      ['L-1a', ['living_room', 'bedroom_f3']],
      ['L-2', ['living_room']],
    ]);
    expect(groups[0]!.label).toBe('L-1a, Corto L-1a: 2 unidades');
    expect(groups[1]!.label).toBe('L-2, Corto L-2: 1 unidad');
  });

  it('cada fila dice su nivel, si es simulada y si le faltan datos', () => {
    const [first] = serviceListGroups(rows, new Set(['L-1a|bedroom_f3']));
    expect(first!.items.map((item) => [item.missingData, item.label])).toEqual([
      [false, 'L-1a, Lugar living_room: desconocido, datos simulados'],
      [true, 'L-1a, Lugar bedroom_f3: nivel 0 de 4, faltan datos'],
    ]);
  });

  it('el metadato cuenta las unidades y las que quedan sin juzgar', () => {
    expect(serviceListMeta(rows)).toBe('3 unidades · 1 sin juzgar');
    expect(serviceListMeta([{ level: 2 }])).toBe('1 unidad · 0 sin juzgar');
  });

  it('abre la unidad de la ruta, la primera de su servicio o la primera de todas', () => {
    expect(selectedUnit(rows, 'L-1a', 'bedroom_f3')?.key).toBe('L-1a|bedroom_f3');
    expect(selectedUnit(rows, 'L-2', undefined)?.key).toBe('L-2|living_room');
    expect(selectedUnit(rows, 'L-2', 'garaje')?.key).toBe('L-2|living_room');
    expect(selectedUnit(rows, undefined, undefined)?.key).toBe('L-1a|living_room');
    expect(selectedUnit([], undefined, undefined)).toBeUndefined();
  });

  it('un servicio de la ruta sin unidades en la ventana no abre la evidencia de otro', () => {
    expect(selectedUnit(rows, 'E-4', undefined)).toBeUndefined();
    expect(selectedUnit(rows, 'E-4', '*')).toBeUndefined();
  });
});

describe('datos que faltan', () => {
  it('a una unidad le faltan datos si algún día tiene menos de la mitad', () => {
    expect(unitMissesData([series('inverter', [1, 0.6, 1])])).toBe(false);
    expect(unitMissesData([series('inverter', [1, 0.4, 1])])).toBe(true);
    expect(unitMissesData([])).toBe(false);
  });

  it('las claves de las unidades con huecos, de varias evidencias', () => {
    const unit = (id: string, daily: DailySeries[]) => ({ unit: { id }, daily });
    const evidences = [
      { serviceId: 'E-4', units: [unit('*', [series('inverter', [1, 0])])] },
      { serviceId: 'L-2', units: [unit('living_room', [series('lux', [1, 1])])] },
    ] as unknown as Parameters<typeof unitsMissingData>[0];
    expect([...unitsMissingData(evidences)]).toEqual(['E-4|*']);
  });

  it('la nota dice desde cuándo no envía datos y cuántos días tienen la mitad de los datos', () => {
    const note = missingDataNote(
      [series('meter', [1, 1, 1, 1, 1, 1, 1]), series('inverter', [1, 1, 1, 0.11, 0, 0, 0])],
      (id) => (id === 'inverter' ? 'Inversor fotovoltaico · edificio' : id),
    );
    expect(note).toEqual({
      title: 'Inversor fotovoltaico · edificio no envía datos desde el 4 dic.',
      text: '3 de los 7 días de producción fotovoltaica tienen al menos la mitad de los datos.',
    });
  });

  it('huecos por en medio o ningún dato', () => {
    expect(missingDataNote([series('inverter', [1, 0, 1])], (id) => id)?.title).toBe('inverter tiene días sin datos.');
    expect(missingDataNote([series('inverter', [1, 0, 0])], (id) => id)?.text).toBe(
      '1 de los 3 días de producción fotovoltaica tiene al menos la mitad de los datos.',
    );
    expect(missingDataNote([series('inverter', [0, 0])], (id) => id)?.title).toBe(
      'inverter no tiene datos en este periodo.',
    );
    expect(missingDataNote([series('inverter', [1, 1])], (id) => id)).toBeNull();
  });
});

describe('por qué', () => {
  it('el nombre del KPI con mayúscula y sin la unidad, y su cifra con ella', () => {
    expect(
      whyItems([
        {
          kpi: 'dispersión de la hora de arranque (min)',
          kind: 'quantity',
          unit: 'min',
          value: 19.05,
          explanation: 'Se enciende a mano.',
        },
      ]),
    ).toEqual([
      {
        key: 'dispersión de la hora de arranque (min)',
        label: 'Dispersión de la hora de arranque',
        value: '19 min',
        text: 'Se enciende a mano.',
      },
    ]);
  });

  it('el formato sale de kind y unit: las partes en %, las cantidades con su unidad y lo que hace falta al lado', () => {
    expect(evidenceValue({ kind: 'share', value: 0.6 })).toBe('60 %');
    expect(evidenceValue({ kind: 'share', value: 0.76 })).toBe('76 %');
    expect(evidenceValue({ kind: 'quantity', unit: 'h', value: 19.2 })).toBe('19 h');
    expect(evidenceValue({ kind: 'count', value: 4, required: 5 })).toBe('4 de 5');
    expect(evidenceValue({ kind: 'quantity', unit: 'h', value: 12, required: 24 })).toBe('12 de 24 h');
    expect(evidenceValue({ kind: 'quantity', value: -0.514 })).toBe('-0,51');
    expect(evidenceValue({ kind: 'count', value: null })).toBe('—');
    // El nombre del KPI ya no decide: una «parte» contada sigue siendo un recuento.
    expect(whyItems([{ kpi: 'parte de algo', kind: 'count', value: 3, explanation: '' }])[0]?.value).toBe('3');
    // Ya llega al mínimo: la regla no juzga por otro motivo, y no se pinta «20 de 12 h».
    expect(evidenceValue({ kind: 'quantity', unit: 'h', value: 20, required: 12 })).toBe('20 h');
  });
});

describe('aún no se puede juzgar', () => {
  it('lo que hace falta, con un tramo del medidor por cada uno', () => {
    const pending = pendingJudgement([
      { kpi: 'días con arranques', kind: 'count', value: 4, explanation: 'El equipo arranca en 4 días.', required: 5 },
    ]);
    expect(pending).toEqual({
      summary: '4 de 5 días con arranques',
      need: 5,
      have: 4,
      measure: 'días con arranques',
      segments: 5,
      reason: null,
    });
    expect(missingCount(pending)).toBe('Falta 1');
    expect(canWiden(pending)).toBe(true);
  });

  it('si el KPI ya llega al mínimo, el motivo y no la cantidad; ampliar no sirve', () => {
    const pending = pendingJudgement([
      {
        kpi: 'horas con luz artificial',
        kind: 'quantity',
        unit: 'h',
        value: 20,
        explanation: '20 h con luz artificial. La luz natural no cambia en esas horas.',
        required: 12,
      },
    ]);
    expect(pending).toMatchObject({
      need: null,
      reason: '20 h con luz artificial. La luz natural no cambia en esas horas.',
    });
    expect(canWiden(pending)).toBe(false);
    expect(canWiden({ need: 5, have: 5 })).toBe(false);
  });

  it('las horas, los kWh o muchos eventos van en un medidor continuo', () => {
    const hours = pendingJudgement([
      { kpi: 'horas con luz artificial', kind: 'quantity', unit: 'h', value: 3, explanation: '', required: 12 },
    ]);
    expect(hours).toMatchObject({ summary: '3 de 12 h · horas con luz artificial', segments: null });
    const kwh = pendingJudgement([
      { kpi: 'energía cargada (kWh)', kind: 'quantity', unit: 'kWh', value: 1.5, explanation: '', required: 5 },
    ]);
    expect(kwh).toMatchObject({ summary: '1,5 de 5 kWh · energía cargada', segments: null });
    expect(missingCount(kwh)).toBe('Faltan 3,5');
    const many = pendingJudgement([
      { kpi: 'ocupaciones largas', kind: 'count', value: 3, explanation: '', required: 20 },
    ]);
    expect(many.segments).toBeNull();
  });

  it('sin una cantidad que falte, el motivo de la regla', () => {
    expect(
      pendingJudgement([
        { kpi: 'serie del equipo', kind: 'count', value: null, explanation: 'No hay potencia ni estado del equipo.' },
      ]),
    ).toMatchObject({ summary: 'sin serie del equipo', need: null, reason: 'No hay potencia ni estado del equipo.' });
    expect(pendingJudgement([])).toMatchObject({ summary: 'sin evidencias', need: null });
  });

  it('ampliar a 14 días acaba donde acaba la ventana; si ya los tiene, nada', () => {
    expect(widenedWindow({ to: '2026-12-08', days: 7 })).toEqual({ from: '2026-11-24', to: '2026-12-08' });
    expect(widenedWindow({ to: '2026-12-08', days: 14 })).toBeNull();
  });
});

describe('escalera de niveles', () => {
  const levels = [
    { level: 2, description: 'Dos' },
    { level: 0, description: 'Cero' },
    { level: 1, description: 'Uno' },
  ];

  it('en orden, con el inferido, los alcanzados y los de encima', () => {
    expect(ladderRungs(levels, 1).map((rung) => [rung.level, rung.state])).toEqual([
      [0, 'met'],
      [1, 'current'],
      [2, 'above'],
    ]);
  });

  it('sin nivel inferido, ninguno alcanzado', () => {
    expect(ladderRungs(levels, null).every((rung) => rung.state === 'above')).toBe(true);
  });
});
