// Resumen (PLAN §11): la estimación del SRI de la ventana, su cobertura y los
// niveles de los servicios evaluados con su confianza. Cada fila lleva a la
// evidencia de su servicio. Nunca se llama puntuación ni certificado (D-47).
import { EstimateResponseSchema, type EstimateResponse } from '@sri/shared/api';
import { apiGet, windowParams, type Selection } from '../api/client.ts';
import { useResource } from '../api/use-resource.ts';
import type { SectionId } from '../components/Header.tsx';
import { ResourceView } from '../components/ResourceView.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import {
  CONFIDENCE_LABELS,
  KEY_FUNCTIONALITY_LABELS,
  ORIGIN_LABELS,
  SERVICE_STATUS_LABELS,
  formatLevel,
  formatPercent,
  formatShare,
  placeLabel,
  windowLabel,
} from '../format.ts';

/** La sección a la que lleva «Ver evidencia». */
const SECTION_ID: SectionId = 'servicio';

interface SummarySectionProps {
  selection: Selection;
  version: number;
  onOpenService: (serviceId: string) => void;
}

export function SummarySection({ selection, version, onOpenService }: SummarySectionProps) {
  const [estimate, reload] = useResource(
    (signal) =>
      apiGet(`/buildings/${selection.building}/estimate`, windowParams(selection), EstimateResponseSchema, signal),
    [selection.building, selection.database, selection.from, selection.to, version],
  );
  return (
    <ResourceView resource={estimate} what="la estimación" onRetry={reload}>
      {(value) => <Summary estimate={value} onOpenService={onOpenService} />}
    </ResourceView>
  );
}

function Summary({ estimate, onOpenService }: { estimate: EstimateResponse; onOpenService: (id: string) => void }) {
  const scored = estimate.services.filter((service) => service.status === 'inferred' || service.status === 'declared');
  return (
    <>
      <p className="muted">
        {windowLabel(estimate)}
        {estimate.simulation && <SimulatedBadge title="Toda la base es de simulación (sri_sim)" />}
      </p>
      <div className="headline">
        <span className="headline-value">{formatPercent(estimate.total)}</span>
        <span>
          Estimación del SRI{estimate.sriClass ? `, clase «${estimate.sriClass}»` : ''}
          <br />
          <span className="muted">Método oficial (Sur de Europa, residencial). No es un certificado oficial.</span>
        </span>
      </div>

      <h3>Funcionalidades clave</h3>
      <table>
        <tbody>
          {Object.entries(estimate.keyFunctionalities).map(([key, value]) => (
            <tr key={key}>
              <td>{KEY_FUNCTIONALITY_LABELS[key] ?? key}</td>
              <td className="number">{formatPercent(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Cobertura</h3>
      <ul className="coverage">
        <li>
          {estimate.coverage.inferred.length} inferidos con datos, {estimate.coverage.declared.length} declarados y{' '}
          {estimate.coverage.absentScoredZero.length} ausentes que cuentan con nivel 0.
        </li>
        <li>
          {estimate.coverage.notEvaluable.length} no evaluables (sin regla, sin datos o «desconocido»): quedan fuera del
          cálculo.
        </li>
        {estimate.coverage.simulated.length > 0 && (
          <li>
            Usan datos simulados: {estimate.coverage.simulated.join(', ')} <SimulatedBadge />
          </li>
        )}
      </ul>

      <h3>Niveles inferidos</h3>
      <table>
        <thead>
          <tr>
            <th>Servicio</th>
            <th>Unidad</th>
            <th>Datos</th>
            <th className="number">Nivel</th>
            <th>Confianza</th>
            <th>
              <span className="visually-hidden">Evidencia</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {estimate.results.map((result) => (
            <tr key={`${result.serviceId}|${result.unit.id}`}>
              <td>{result.serviceId}</td>
              <td>{placeLabel(result.unit.id)}</td>
              <td>
                {estimate.simulation ? 'simulados' : ORIGIN_LABELS[result.unit.origin]}
                {(estimate.simulation || result.usesSimulatedData) && <SimulatedBadge />}
              </td>
              <td className="number">{formatLevel(result.level)}</td>
              <td>
                {CONFIDENCE_LABELS[result.confidence]} ({formatShare(result.agreement)})
              </td>
              <td>
                <a
                  href={`#${SECTION_ID}`}
                  onClick={() => onOpenService(result.serviceId)}
                  aria-label={`Ver la evidencia de ${result.serviceId}`}
                >
                  Ver evidencia
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Servicios que puntúan</h3>
      <table>
        <thead>
          <tr>
            <th>Servicio</th>
            <th>Nombre</th>
            <th>Cómo</th>
            <th>Niveles</th>
          </tr>
        </thead>
        <tbody>
          {scored.map((service) => (
            <tr key={service.serviceId}>
              <td>{service.serviceId}</td>
              <td>{service.name}</td>
              <td>
                {SERVICE_STATUS_LABELS[service.status]}
                {(service.usesSimulatedData || (estimate.simulation && service.status === 'inferred')) && (
                  <SimulatedBadge />
                )}
              </td>
              <td>{service.levels.join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
