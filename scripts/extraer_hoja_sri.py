"""Carga en config/catalogo.json los datos de la hoja de cálculo oficial del SRI.

Uso: python scripts/extraer_hoja_sri.py <ruta a SRI3_calculation-sheet_vX.Y.xlsx>

El .xlsx no se versiona (D-36): se pasa su ruta. El script lee la hoja celda a
celda y cita hoja y rango de cada dato. Escribe los códigos oficiales como id,
los impactos por nivel, el triaje, las ponderaciones de Europa del Sur
residencial y la escala de clases. Los nombres y los textos de nivel no los
toca: vienen de la tabla 72 y solo se contrastan. Las diferencias se imprimen
para documentarlas (D-69). Necesita openpyxl.
"""

import difflib
import json
import re
import sys
import warnings
from pathlib import Path

import openpyxl

CATALOG_PATH = Path(__file__).resolve().parent.parent / 'config' / 'catalogo.json'

CRITERION_BY_LABEL = {
    'Energy efficiency': 'energy_efficiency',
    'Energy flexibility and storage': 'energy_flexibility_storage',
    'Comfort': 'comfort',
    'Convenience': 'convenience',
    'Health, well-being and accessibility': 'health_wellbeing_accessibility',
    'Maintenance and fault prediction': 'maintenance_fault_prediction',
    'Information to occupants': 'information_to_occupants',
}
DOMAIN_BY_LABEL = {
    'Heating': 'heating',
    'Domestic hot water': 'dhw',
    'Cooling': 'cooling',
    'Ventilation': 'ventilation',
    'Lighting': 'lighting',
    'Dynamic building envelope': 'dynamic_envelope',
    'Electricity': 'electricity',
    'Electric vehicle charging': 'ev_charging',
    'Monitoring and control': 'monitoring_control',
}
DOMAIN_SHEETS = ['H', 'DHW', 'C', 'V', 'L', 'DE', 'E', 'EV', 'MC']
CLIMATE_ZONE_LABEL = 'South Europe'
BUILDING_TYPE_LABEL = 'residential'
LEVEL_COUNT = 5
SOURCE_MARK = ' Código, impactos y triaje:'
PRECONDITION_MARK = 'Precondición (hoja '
TABLE72_GAPS_NOTE = (
    'code: NO ENCONTRADO (la tabla 72 no da códigos de servicio). impacts: NO ENCONTRADO (el informe no publica '
    'las puntuaciones de impacto por nivel; solo las cita como contenido del catálogo). applies_to: NO ENCONTRADO '
    '(la tabla 72 no distingue residencial y no residencial).'
)


def fail(message):
    sys.exit(f'ERROR: {message}')


def normalized(text):
    return ' '.join(str(text).replace('_x000D_', ' ').split()).casefold()


def find_cell(sheet, value, column=None, first_row=1):
    for row in sheet.iter_rows(min_row=first_row):
        for cell in row:
            if cell.value == value and (column is None or cell.column == column):
                return cell
    fail(f'no se encuentra «{value}» en la hoja {sheet.title}')


def read_version(workbook):
    version_text = workbook['INFO']['A3'].value
    match = re.fullmatch(r'Version (\d+\.\d+)', str(version_text).strip())
    if not match:
        fail(f'INFO!A3 no tiene la versión esperada: {version_text!r}')
    return match.group(1)


def read_overview(workbook):
    """Servicios del método B en el orden de overview_of_services."""
    sheet = workbook['overview_of_services']
    if sheet['K1'].value is None or 'method B' not in sheet['K1'].value or 'TRIAGE' not in sheet['N1'].value:
        fail('overview_of_services: las columnas K (método B) o N (triaje) han cambiado')
    services = []
    for row in range(4, sheet.max_row + 1):
        code = sheet.cell(row, 2).value
        if sheet.cell(row, 11).value != 1 or not code:
            continue
        services.append(
            {
                'code': code,
                'domain': DOMAIN_BY_LABEL[sheet.cell(row, 1).value],
                'name_en': sheet.cell(row, 4).value,
                'counts_when_absent': sheet.cell(row, 14).value == 1,
                'precondition': (sheet.cell(row, 13).value or '').strip() if sheet.cell(row, 13).value != 0 else '',
                'range': f'overview_of_services!B{row}, N{row}',
            }
        )
    return services


def read_impacts(workbook, codes):
    """Impactos por nivel de cada servicio, de las hojas de dominio.

    Algunos servicios tienen un bloque propio del método B (columnas U:AA con la
    etiqueta «B»). Si existe, se lee ese bloque. Si no, E:K, que no depende del
    método elegido en «Building Information».
    """
    impacts_by_code = {}
    for sheet_name in DOMAIN_SHEETS:
        sheet = workbook[sheet_name]
        for row in range(1, sheet.max_row + 1):
            code = sheet.cell(row, 3).value
            if sheet.cell(row, 6).value != 'Service group:' or code not in codes:
                continue
            header_row = row + 3
            first_column = 21 if sheet.cell(header_row, 21).value == 'B' else 5
            criteria = [CRITERION_BY_LABEL[sheet.cell(header_row, 5 + offset).value] for offset in range(7)]
            levels = []
            for level in range(LEVEL_COUNT):
                level_row = header_row + 1 + level
                values = [sheet.cell(level_row, first_column + offset).value for offset in range(7)]
                description = sheet.cell(level_row, 4).value
                if description in (None, 0) or not all(isinstance(value, (int, float)) for value in values):
                    continue
                first_letter = 'U' if first_column == 21 else 'E'
                last_letter = 'AA' if first_column == 21 else 'K'
                levels.append(
                    {
                        'description_en': str(description),
                        'impacts': dict(zip(criteria, values)),
                        'range': f'{first_letter}{level_row}:{last_letter}{level_row}',
                    }
                )
            impacts_by_code[code] = {'sheet': sheet_name, 'levels': levels}
    missing = sorted(set(codes) - set(impacts_by_code))
    if missing:
        fail(f'sin bloque de impactos para {missing}')
    return impacts_by_code


def read_weightings(workbook):
    sheet = workbook['Weightings']
    building_type_cell = find_cell(sheet, BUILDING_TYPE_LABEL, column=1)
    domain_title = find_cell(sheet, 'DOMAIN WEIGHTINGS', column=1, first_row=building_type_cell.row)
    zone_cell = find_cell(sheet, CLIMATE_ZONE_LABEL, first_row=domain_title.row)
    first_column = zone_cell.column + 1
    header_row = zone_cell.row + 1
    criteria = [CRITERION_BY_LABEL[sheet.cell(header_row, first_column + offset).value] for offset in range(7)]

    domain_weights = {criterion: {} for criterion in criteria}
    row = header_row + 1
    for _ in DOMAIN_BY_LABEL:
        domain = DOMAIN_BY_LABEL[sheet.cell(row, zone_cell.column).value]
        for offset, criterion in enumerate(criteria):
            domain_weights[criterion][domain] = sheet.cell(row, first_column + offset).value
        row += 1
    last_domain_row = row - 1

    impact_title = find_cell(sheet, 'IMPACT WEIGHTINGS', column=zone_cell.column, first_row=last_domain_row)
    impact_header_row = impact_title.row + 1
    impact_row = impact_title.row + 2
    criterion_weights = {
        CRITERION_BY_LABEL[sheet.cell(impact_header_row, first_column + offset).value]: sheet.cell(
            impact_row, first_column + offset
        ).value
        for offset in range(7)
    }
    letter = openpyxl.utils.get_column_letter
    ranges = {
        'domain': f'Weightings!{letter(first_column)}{header_row + 1}:{letter(first_column + 6)}{last_domain_row}',
        'criterion': f'Weightings!{letter(first_column)}{impact_row}:{letter(first_column + 6)}{impact_row}',
    }
    return domain_weights, criterion_weights, ranges


def read_classes(workbook_with_formulas):
    """La escala de clases solo está en la fórmula de Results!J8."""
    formula = workbook_with_formulas['Results']['J8'].value
    matches = re.findall(r'AND\(F8>=(\d+)%,F8<=?(\d+)%\),"([^"]+)"', str(formula))
    if len(matches) < 2:
        fail(f'Results!J8 no tiene la escala de clases esperada: {formula!r}')
    return [{'class': label, 'min': int(minimum), 'max': int(maximum)} for minimum, maximum, label in matches]


def updated_service(service, official, impacts, version):
    if service['domain'] != official['domain']:
        fail(f'{service["id"]}: dominio {service["domain"]} frente a {official["domain"]} ({official["code"]})')
    similarity = difflib.SequenceMatcher(None, normalized(service['name_en']), normalized(official['name_en'])).ratio()
    if similarity < 0.9:
        fail(f'{service["id"]} no parece {official["code"]}: «{service["name_en"]}» / «{official["name_en"]}»')
    if len(impacts['levels']) != len(service['levels']):
        fail(f'{official["code"]}: {len(impacts["levels"])} niveles en la hoja y {len(service["levels"])} en el catálogo')

    differences = []
    if normalized(service['name_en']) != normalized(official['name_en']):
        differences.append(f'{official["code"]} nombre: hoja «{official["name_en"]}»')
    level_ranges = []
    for level, sheet_level in zip(service['levels'], impacts['levels']):
        level['impacts'] = {criterion: sheet_level['impacts'][criterion] for criterion in level['impacts']}
        level_ranges.append(sheet_level['range'])
        if normalized(level['description_en']) != normalized(sheet_level['description_en']):
            differences.append(f'{official["code"]} nivel {level["level"]}: hoja «{sheet_level["description_en"]}»')

    table72_source = service['source'].split(SOURCE_MARK)[0]
    notes = service['notes'].replace(TABLE72_GAPS_NOTE, '').split(PRECONDITION_MARK)[0].strip()
    if official['precondition']:
        notes = f'{notes} {PRECONDITION_MARK}v{version}): {official["precondition"]}'.strip()
    sheet_range = f'{impacts["sheet"]}!{level_ranges[0].split(":")[0]}:{level_ranges[-1].split(":")[1]}'
    updated = {
        'id': official['code'],
        'domain': service['domain'],
        'name_en': service['name_en'],
        'name_es': service['name_es'],
        'short_es': service['short_es'],
        'max_level': service['max_level'],
        'counts_when_absent': official['counts_when_absent'],
        'levels': service['levels'],
        'source': f'{table72_source}{SOURCE_MARK} hoja oficial v{version}, {sheet_range} y {official["range"]}.',
        'notes': notes,
        'tfm': service['tfm'],
    }
    return updated, differences


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    workbook_path = sys.argv[1]
    warnings.filterwarnings('ignore', category=UserWarning, module='openpyxl')
    workbook = openpyxl.load_workbook(workbook_path, data_only=True)
    workbook_with_formulas = openpyxl.load_workbook(workbook_path)

    version = read_version(workbook)
    official_services = read_overview(workbook)
    catalog = json.loads(CATALOG_PATH.read_text(encoding='utf-8'))
    if len(official_services) != len(catalog['services']):
        fail(f'{len(official_services)} servicios en la hoja y {len(catalog["services"])} en el catálogo')
    impacts_by_code = read_impacts(workbook, {service['code'] for service in official_services})

    # Mismo orden en la tabla 72 y en overview_of_services; updated_service
    # comprueba dominio y nombre de cada pareja.
    services, differences = [], []
    for service, official in zip(catalog['services'], official_services):
        updated, service_differences = updated_service(
            service, official, impacts_by_code[official['code']], version
        )
        services.append(updated)
        differences.extend(service_differences)
    catalog['services'] = services

    domain_weights, criterion_weights, ranges = read_weightings(workbook)
    criterion_order = [criterion['id'] for criterion in catalog['criteria']]
    domain_order = [domain['id'] for domain in catalog['domains']]
    domain_weights = {
        criterion: {domain: domain_weights[criterion][domain] for domain in domain_order} for criterion in criterion_order
    }
    criterion_weights = {criterion: criterion_weights[criterion] for criterion in criterion_order}
    catalog['weightings'] = {
        'climate_zone': 'south_europe',
        'building_type': 'residential',
        'domain_weights': domain_weights,
        'criterion_weights': criterion_weights,
        'source': (
            f'Hoja oficial v{version}, ponderaciones por defecto de {CLIMATE_ZONE_LABEL}, {BUILDING_TYPE_LABEL}: '
            f'dominios en {ranges["domain"]}; criterios en {ranges["criterion"]}. Método: Verbeke et al. (2020), '
            'pp. 108-113 y 128-131. España pertenece a Europa del Sur (p. 111).'
        ),
    }
    catalog['sri_classes'] = read_classes(workbook_with_formulas)

    CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'Hoja v{version}: {len(services)} servicios, {len(catalog["sri_classes"])} clases.')
    print(f'Diferencias de texto con la tabla 72 ({len(differences)}):')
    for difference in differences:
        print(f'  - {difference}')


if __name__ == '__main__':
    main()
