import ExcelJS from 'exceljs';
import { loadMaps, loadProfile, type ConnectedInstallation, type FileMap } from '@sri/shared';
import { describe, expect, it } from 'vitest';
import { fileImportReadings, parseExportSheet } from './file-import.ts';

// Una exportación de 5 minutos como la de FusionSolar (09/11/2026), recortada y
// sin el nombre de la planta ni el número de serie: tres filas de metadatos,
// la cabecera en la cuarta y una fila por intervalo.
const map: FileMap = loadMaps().fileById.get('fusionsolar')!;
const profile = loadProfile('seville-house');
const inverter = profile.installations.find((item) => item.id === 'inverter') as ConnectedInstallation;
const IMPORTED_AT = '2026-12-05T12:00:00.000Z';

type Cell = string | number | { italic: string | number };

function worksheet(header: string[], rows: Cell[][]): ExcelJS.Worksheet {
  const sheet = new ExcelJS.Workbook().addWorksheet('5 minutes');
  sheet.addRow(['Time range:', '2026-11-09 00:00:00 - 2026-11-09 23:59:59']);
  sheet.addRow(['Export time:', '2026-11-09 13:37:25']);
  sheet.addRow(['"N/A": Not available']);
  sheet.addRow(['Site Name', 'Management Domain', 'ManageObject', 'Start Time', ...header]);
  for (const cells of rows) {
    const row = sheet.addRow([
      'PLANTA',
      '/dominio',
      ...cells.map((cell) => (typeof cell === 'object' ? cell.italic : cell)),
    ]);
    cells.forEach((cell, index) => {
      if (typeof cell === 'object') row.getCell(index + 3).font = { italic: true, color: { argb: 'FF808080' } };
    });
  }
  return sheet;
}

const INVERTER_HEADER = ['Active power(kW)', 'Inverter status', 'Total yield(kWh)'];
const METER_HEADER = ['Active power(W)', 'Negative active energy(kWh)', 'Positive active energy(kWh)'];

const parse = (sheet: ExcelJS.Worksheet) =>
  parseExportSheet({
    map,
    worksheet: sheet,
    timeZone: profile.timezone,
    sourceName: 'prueba.xlsx',
    importedAt: IMPORTED_AT,
  });

describe('exportaciones de FusionSolar', () => {
  it('el inversor: kW a W y la hora local a UTC', () => {
    const parsed = parse(
      worksheet(INVERTER_HEADER, [
        ['SN0001', '2026-11-09 12:05:00', 1.353, 'Grid connected', 45594.43],
        ['SN0001', '2026-11-09 12:10:00', 1.4, 'Grid connected', 45594.55],
      ]),
    );
    expect(parsed.values).toEqual([
      { ts: '2026-11-09T11:05:00.000Z', metric: 'pv_power', value: 1353, source: 'prueba.xlsx#5' },
      { ts: '2026-11-09T11:05:00.000Z', metric: 'energy', value: 45594.43, source: 'prueba.xlsx#5' },
      { ts: '2026-11-09T11:10:00.000Z', metric: 'pv_power', value: 1400, source: 'prueba.xlsx#6' },
      { ts: '2026-11-09T11:10:00.000Z', metric: 'energy', value: 45594.55, source: 'prueba.xlsx#6' },
    ]);
    expect(parsed.raw).toHaveLength(2);
    expect(parsed.raw[0]).toMatchObject({ connector: 'file-import', source: 'prueba.xlsx#5', receivedAt: IMPORTED_AT });
    expect(parsed.raw[0]?.payload).toMatchObject({
      instant: '2026-11-09T11:05:00.000Z',
      cells: { 'Start Time': '2026-11-09 12:05:00', 'Active power(kW)': 1.353 },
    });
  });

  it('el medidor: negativo al importar pasa a positivo, y las energías a su sentido', () => {
    const parsed = parse(
      worksheet(METER_HEADER, [['SN0001/Power Sensor', '2026-11-09 12:05:00', -341, 24706.96, 23609.64]]),
    );
    expect(parsed.values).toEqual([
      { ts: '2026-11-09T11:05:00.000Z', metric: 'grid_power', value: 341, source: 'prueba.xlsx#5' },
      { ts: '2026-11-09T11:05:00.000Z', metric: 'grid_export_energy', value: 23609.64, source: 'prueba.xlsx#5' },
      { ts: '2026-11-09T11:05:00.000Z', metric: 'grid_import_energy', value: 24706.96, source: 'prueba.xlsx#5' },
    ]);
  });

  it('no inventa nada: «N/A», «-», cursiva y textos raros se cuentan y se saltan', () => {
    const parsed = parse(
      worksheet(INVERTER_HEADER, [
        ['SN0001', '2026-11-09 00:00:00', 'N/A', 'Standby', '-'],
        ['SN0001', '2026-11-09 00:05:00', { italic: 0.5 }, 'Standby', 'mucho'],
        ['OTRO/Battery', '2026-11-09 00:05:00', 1, 'x', 1],
        ['SN0001', 'ayer', 1, 'x', 1],
      ]),
    );
    expect(parsed.values).toEqual([]);
    expect(parsed.skips).toEqual({ missing: 2, italic: 1, invalid: 1, rows: 2 });
  });

  it('si al equipo le falta una columna del mapa, falla en lugar de importar a medias', () => {
    const sheet = worksheet(['Active power(kW)'], [['SN0001', '2026-11-09 12:05:00', 1]]);
    expect(() => parse(sheet)).toThrow('falta la columna «Total yield(kWh)»');
  });

  it('al atrasar el reloj, la hora repetida es primero la de verano y luego la de invierno', () => {
    const parsed = parse(
      worksheet(INVERTER_HEADER, [
        ['SN0001', '2026-10-25 02:00:00', 0, 'x', 1],
        ['SN0001', '2026-10-25 02:55:00', 0, 'x', 2],
        ['SN0001', '2026-10-25 02:00:00', 0, 'x', 3],
      ]),
    );
    expect(parsed.values.filter((value) => value.metric === 'energy').map((value) => value.ts)).toEqual([
      '2026-10-25T00:00:00.000Z',
      '2026-10-25T00:55:00.000Z',
      '2026-10-25T01:00:00.000Z',
    ]);
  });

  it('la hora como fecha de Excel también vale', () => {
    const parsed = parse(worksheet(INVERTER_HEADER, [['SN0001', '2026-11-09 12:05:00', 1, 'x', 2]]));
    const sheet = worksheet(INVERTER_HEADER, []);
    sheet.addRow(['PLANTA', '/dominio', 'SN0001', new Date('2026-11-09T12:05:00Z'), 1, 'x', 2]);
    expect(parse(sheet).values).toEqual(parsed.values);
  });
});

describe('lecturas de las exportaciones', () => {
  it('canónicas, con load_power solo donde están el inversor y el medidor', () => {
    const readings = fileImportReadings({
      building: profile.building,
      installation: inverter,
      map,
      values: [
        { ts: '2026-11-09T11:05:00.000Z', metric: 'grid_power', value: 341, source: 'prueba.xlsx#5' },
        { ts: '2026-11-09T11:05:00.000Z', metric: 'pv_power', value: 1353, source: 'prueba.xlsx#5' },
        { ts: '2026-11-09T11:10:00.000Z', metric: 'pv_power', value: 1400, source: 'prueba.xlsx#6' },
      ],
    });
    expect(readings.map((reading) => [reading.ts.slice(11, 16), reading.metric, reading.value])).toEqual([
      ['11:05', 'grid_power', 341],
      ['11:05', 'pv_power', 1353],
      ['11:05', 'load_power', 1694],
      ['11:10', 'pv_power', 1400],
    ]);
    expect(readings[0]).toMatchObject({ installation: 'inverter', origin: 'measured', unit: 'W', quality: 'ok' });
  });
});
