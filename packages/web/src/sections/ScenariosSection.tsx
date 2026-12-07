// Escenarios (PLAN §11, §9.5): lo inferido frente a lo esperado por semana de
// la campaña, con aciertos, matriz de confusión y la semana en que se detecta
// y se estabiliza cada cambio (D-93). La validación real va aparte de lo
// simulado y nunca se mezclan (D-28). La comparación tarda: la primera vez la
// web lo dice.
import type { ComparisonResponse } from '@sri/shared/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Selection } from '../api/client.ts';
import { comparisonQuery } from '../api/queries.ts';
import { LegacyCard } from '../components/legacy-card.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { CONFIDENCE_LABELS, formatDate, formatLevel, formatShare, placeLabel } from '../format.ts';
import { weekLabel } from './scenarios-view.ts';

interface ScenariosSectionProps {
  selection: Selection;
}

export function ScenariosSection({ selection }: ScenariosSectionProps) {
  const client = useQueryClient();
  const options = comparisonQuery(selection);
  const comparison = useQuery(options);
  return (
    <QueryView
      query={comparison}
      what="la comparación de la campaña"
      // La primera vez tarda un par de minutos: cronómetro y «Cancelar» en lugar del esqueleto.
      onCancel={() => void client.cancelQueries({ queryKey: options.queryKey })}
    >
      {(value) => (
        <LegacyCard>
          <Comparison comparison={value} />
        </LegacyCard>
      )}
    </QueryView>
  );
}

function Summary({
  title,
  summary,
  simulated,
}: {
  title: string;
  summary: ComparisonResponse['real'];
  simulated: boolean;
}) {
  if (summary.services.length === 0) return null;
  return (
    <>
      <h3>
        {title}
        {simulated && <SimulatedBadge />}
      </h3>
      <table>
        <thead>
          <tr>
            <th>Servicio</th>
            <th className="number">Semanas</th>
            <th className="number">Aciertos</th>
            <th>Matriz (esperado → inferido: semanas)</th>
          </tr>
        </thead>
        <tbody>
          {summary.services.map((service) => (
            <tr key={service.serviceId}>
              <td>{service.serviceId}</td>
              <td className="number">{service.compared}</td>
              <td className="number">
                {service.hits} ({formatShare(service.accuracy)})
              </td>
              <td>
                {service.confusion
                  .map((cell) => `${cell.expected} → ${formatLevel(cell.inferred)}: ${cell.count}`)
                  .join('; ')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {summary.changes.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Cambio</th>
              <th>Servicio</th>
              <th>Unidad</th>
              <th>Niveles</th>
              <th>Detección</th>
              <th>Estabilización</th>
            </tr>
          </thead>
          <tbody>
            {summary.changes.map((change) => (
              <tr key={`${change.periodFrom}|${change.serviceId}|${change.unitId}`}>
                <td>
                  {change.direction === 'up' ? 'Subida' : 'Bajada'} en {change.period}
                </td>
                <td>{change.serviceId}</td>
                <td>{placeLabel(change.unitId)}</td>
                <td>
                  {change.previous} → {change.current}
                </td>
                <td>{weekLabel(change.detectionWeek)}</td>
                <td>{weekLabel(change.stabilizationWeek)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Comparison({ comparison }: { comparison: ComparisonResponse }) {
  return (
    <>
      <p className="muted">
        Cada semana se infiere con los días desde que empieza su periodo (D-93).
        {comparison.pendingWeeks > 0 && ` ${comparison.pendingWeeks} semanas aún no han acabado.`}
      </p>
      {!comparison.simulation && <Summary title="Validación real" summary={comparison.real} simulated={false} />}
      <Summary
        title={comparison.simulation ? 'Simulación' : 'Con datos simulados (no entra en la validación real)'}
        summary={comparison.simulated}
        simulated
      />
      {comparison.rows.length === 0 ? (
        <p className="muted">Aún no hay semanas que comparar.</p>
      ) : (
        <WeekTable rows={comparison.rows} />
      )}
    </>
  );
}

function WeekTable({ rows }: { rows: ComparisonResponse['rows'] }) {
  return (
    <>
      <h3>Semana a semana</h3>
      <table>
        <thead>
          <tr>
            <th>Semana</th>
            <th>Servicio</th>
            <th>Unidad</th>
            <th className="number">Esperado</th>
            <th className="number">Inferido</th>
            <th>Confianza</th>
            <th>Acierto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.periodFrom}|${row.week}|${row.serviceId}|${row.unitId}`}>
              <td>
                {row.period}, semana {row.week}
                <span className="muted">
                  {' '}
                  ({formatDate(row.windowFirst)} a {formatDate(row.last)})
                </span>
              </td>
              <td>{row.serviceId}</td>
              <td>
                {placeLabel(row.unitId)}
                {row.simulated && <SimulatedBadge />}
              </td>
              <td className="number">{row.expected}</td>
              <td className="number">{formatLevel(row.inferred)}</td>
              <td>{CONFIDENCE_LABELS[row.confidence]}</td>
              <td className={row.hit ? 'hit' : 'miss'}>{row.hit ? 'sí' : 'no'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
