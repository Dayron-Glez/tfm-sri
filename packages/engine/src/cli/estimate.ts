// `sri estimate`: la estimación del SRI de un edificio en una ventana de días
// (PLAN §9.4). Los niveles salen de `sri infer` y del perfil; el método es el
// oficial, pero el resultado es una estimación, nunca un certificado (D-47).
import { loadCatalog, type Catalog } from '@sri/shared';
import { estimateSri, type ServiceScore, type SriEstimate } from '../scoring/estimate.ts';
import { formatNumber } from '../rules/rule.ts';
import { loadInference, type InferOptions } from './infer.ts';
import { printTable } from './table.ts';

const KEY_FUNCTIONALITY_NAMES: Record<keyof SriEstimate['keyFunctionalities'], string> = {
  energy_performance_operation: 'Rendimiento energético y funcionamiento',
  response_to_user_needs: 'Respuesta a las necesidades de los usuarios',
  energy_flexibility: 'Flexibilidad energética',
};

const STATUS_NAMES: Record<ServiceScore['status'], string> = {
  inferred: 'inferido',
  declared: 'declarado',
  absent_scored_zero: 'ausente (nivel 0)',
  not_evaluable: 'no evaluable',
  excluded: 'fuera por el triaje',
};

export async function runEstimate(options: InferOptions): Promise<void> {
  const { applicability, inference, databaseName } = await loadInference(options);
  const catalog = loadCatalog();
  const estimate = estimateSri(catalog, applicability, inference.results);
  if (options.json) {
    console.log(
      JSON.stringify({ database: databaseName, from: inference.from, to: inference.to, ...estimate }, null, 2),
    );
    return;
  }
  console.log(
    `Estimación del SRI de ${estimate.building} en ${databaseName}, del ${options.from} al ${options.to} (sin incluirlo)`,
  );
  console.log('Método oficial, Sur de Europa, residencial. Es una estimación, no un certificado oficial (D-47).\n');
  console.log(`SRI estimado: ${percent(estimate.total)}${estimate.sriClass ? `, clase «${estimate.sriClass}»` : ''}\n`);
  printEstimate(catalog, estimate);
}

function percent(value: number | null): string {
  return value === null ? 'sin máximo' : `${formatNumber(value)} %`;
}

function printEstimate(catalog: Catalog, estimate: SriEstimate): void {
  printTable(
    ['Funcionalidad clave', 'Puntuación'],
    Object.entries(KEY_FUNCTIONALITY_NAMES).map(([key, name]) => [
      name,
      percent(estimate.keyFunctionalities[key as keyof typeof KEY_FUNCTIONALITY_NAMES]),
    ]),
  );
  console.log('');
  printTable(
    ['Criterio', 'Puntuación'],
    catalog.criteria.map((criterion) => [criterion.name_es, percent(estimate.criteria[criterion.id])]),
  );

  const scored = estimate.services.filter((service) => service.impacts !== null);
  console.log('');
  printTable(
    ['Servicio', 'Dominio', 'Origen', 'Nivel'],
    scored.map((service) => [
      `${service.serviceId}${service.usesSimulatedData ? ' *' : ''}`,
      catalog.domains.find((domain) => domain.id === service.domain)?.name_es ?? service.domain,
      STATUS_NAMES[service.status],
      service.levels.join(', '),
    ]),
  );
  if (estimate.coverage.simulated.length > 0) {
    console.log('\n* Usa datos simulados: no entra en la validación real (D-28).');
  }

  const { coverage } = estimate;
  const relevant = estimate.services.length - coverage.excluded.length;
  const scoredCount = relevant - coverage.notEvaluable.length;
  console.log(`\nCobertura: puntúan ${scoredCount} de los ${relevant} servicios relevantes (D-91)`);
  const lines: [string, string[]][] = [
    ['Inferidos', coverage.inferred],
    ['Declarados', coverage.declared],
    ['Ausentes con nivel 0', coverage.absentScoredZero],
    ['Con datos simulados', coverage.simulated],
    ['No evaluables (fuera del cálculo)', coverage.notEvaluable],
    ['Fuera por el triaje', coverage.excluded],
  ];
  for (const [label, ids] of lines) {
    if (ids.length > 0) console.log(`  ${label} (${ids.length}): ${ids.join(', ')}`);
  }
}
