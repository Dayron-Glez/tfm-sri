// Comando del motor (PLAN §9.1). Por ahora, `applicability`: clasifica los 54
// servicios para un perfil y dice qué falta para evaluar las reglas en real.
//
//   pnpm sri applicability -- --building seville-house [--json]
import { parseArgs } from 'node:util';
import { expectedSeries } from '@sri/collector';
import { WHOLE_BUILDING, loadCatalog, loadMaps, loadProfile, type Catalog } from '@sri/shared';
import {
  APPLICABILITY_STATES,
  classifyServices,
  type Applicability,
  type ApplicabilityState,
  type DataOrigin,
  type MissingCapability,
  type ServiceApplicability,
} from './applicability.ts';
import { asList } from './capabilities.ts';

const COMMANDS = ['applicability'] as const;

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  allowPositionals: true,
  options: {
    building: { type: 'string', default: 'seville-house' },
    json: { type: 'boolean', default: false },
  },
});
const [command] = positionals;
if (!command || !(COMMANDS as readonly string[]).includes(command)) {
  throw new Error(`Indica un comando: ${COMMANDS.join(', ')}`);
}

const STATE_LABELS: Record<ApplicabilityState, string> = {
  not_applicable: 'no aplica',
  not_present: 'no presente',
  absent_scored_zero: 'ausente (cuenta 0)',
  declarative: 'declarativo',
  rule: 'con regla',
  missing_data: 'faltan datos',
  inferable_no_rule: 'inferible sin regla',
  partial: 'parcial',
};
const ORIGIN_LABELS: Record<DataOrigin, string> = { measured: 'medidos', simulated: 'simulados', mixed: 'mixtos' };

const catalog = loadCatalog();
const profile = loadProfile(options.building);
const result = classifyServices(profile, catalog, expectedSeries(profile, loadMaps()));
for (const warning of result.warnings) console.warn(`[sri] aviso: ${warning}`);

if (options.json) console.log(JSON.stringify(result, null, 2));
else printApplicability(result, catalog);

function printApplicability(applicability: Applicability, serviceCatalog: Catalog): void {
  const servicesById = new Map(serviceCatalog.services.map((service) => [service.id, service]));
  console.log(`Aplicabilidad de ${applicability.building} (${applicability.services.length} servicios)\n`);
  const rows = applicability.services.map((item) => {
    const service = servicesById.get(item.serviceId);
    return [
      item.serviceId,
      shorten(service?.name_es ?? '', 48),
      service?.tfm.class ?? '',
      STATE_LABELS[item.state],
      detail(item),
    ];
  });
  printTable(['Servicio', 'Nombre', 'Clase', 'Estado', 'Detalle'], rows);

  console.log('\nResumen por estado');
  for (const state of APPLICABILITY_STATES) {
    const ids = applicability.services.filter((item) => item.state === state).map((item) => item.serviceId);
    if (ids.length > 0)
      console.log(`  ${STATE_LABELS[state].padEnd(20)} ${String(ids.length).padStart(2)}  ${ids.join(', ')}`);
  }

  const withRule = applicability.services.filter(
    (item) => item.coverage && item.coverage.units.every((unit) => unit.origin !== 'measured'),
  );
  if (withRule.length > 0) {
    console.log('\nQué falta para evaluar con datos medidos («en real»)');
    for (const item of withRule) {
      const installOptions = item.coverage?.toInstall ?? [];
      if (installOptions.length === 0) {
        console.log(`  ${item.serviceId}: ninguna zona ni equipo del perfil puede tener sus capacidades`);
        continue;
      }
      const alternatives = installOptions.map((option) => option.missing.map(describeMissing).join(' + '));
      console.log(`  ${item.serviceId}: ${alternatives.join('  ó  ')}`);
    }
  }

  const unanswered = applicability.services.filter(
    (item) => item.state === 'declarative' && item.declaredLevel === null,
  );
  if (unanswered.length > 0) {
    console.log(
      `\nSin respuesta en «declarative:» (${unanswered.length}): ${unanswered.map((item) => item.serviceId).join(', ')}`,
    );
  }
}

function detail(item: ServiceApplicability): string {
  const fromProfile = item.presence.source === 'profile' ? ' [presence del perfil]' : '';
  switch (item.state) {
    case 'rule':
      return (item.coverage?.units ?? []).map((unit) => `${place(unit.id)} (${ORIGIN_LABELS[unit.origin]})`).join(', ');
    case 'missing_data':
      return 'ver qué falta';
    case 'declarative':
      return (item.declaredLevel === null ? 'falta la respuesta' : `nivel ${item.declaredLevel}`) + fromProfile;
    case 'not_present':
    case 'absent_scored_zero':
      return item.presence.source === 'profile' ? 'presence del perfil' : 'sin instalación de sus tipos';
    default:
      return fromProfile.trim();
  }
}

function place(id: string): string {
  return id === WHOLE_BUILDING ? 'edificio' : id;
}

function either(values: readonly string[]): string {
  return values.join(' o ');
}

function describeMissing(missing: MissingCapability): string {
  const what = `${either(asList(missing.capability.metric))} (${either(asList(missing.capability.installationType))})`;
  if (missing.zones.includes(WHOLE_BUILDING)) return `${what} en el edificio`;
  const where =
    missing.count >= missing.zones.length
      ? missing.zones.join(' y ')
      : `${missing.count} de ${missing.zones.join(', ')}`;
  return `${what} en ${where}`;
}

function shorten(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}

function printTable(header: string[], rows: string[][]): void {
  const widths = header.map((title, column) => Math.max(title.length, ...rows.map((row) => row[column]?.length ?? 0)));
  const line = (cells: string[]) =>
    cells
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join('  ')
      .trimEnd();
  console.log(line(header));
  console.log(line(widths.map((width) => '─'.repeat(width))));
  for (const row of rows) console.log(line(row));
}
