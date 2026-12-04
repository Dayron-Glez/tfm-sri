// Servicio (PLAN §11): la explicación en castellano de por qué cada unidad tiene
// su nivel, con sus evidencias y una gráfica por días de cada serie que usa la
// regla. Lo que sale de datos simulados lleva su etiqueta (D-28).
import { ServiceEvidenceSchema, type DailySeries, type ServiceEvidence } from '@sri/shared/api';
import ReactECharts from 'echarts-for-react';
import { apiGet, windowParams, type Selection } from '../api/client.ts';
import { useResource } from '../api/use-resource.ts';
import { ResourceView } from '../components/ResourceView.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import {
  CONFIDENCE_LABELS,
  ORIGIN_LABELS,
  formatLevel,
  formatShare,
  isSimulated,
  placeLabel,
  windowLabel,
} from '../format.ts';
import { dailyChartOption, partialDayCount, seriesTitle } from './service-view.ts';

interface ServiceSectionProps {
  selection: Selection;
  version: number;
  /** Los servicios con regla del edificio, para el selector. */
  serviceIds: readonly string[];
  serviceId: string;
  onSelectService: (serviceId: string) => void;
}

export function ServiceSection({ selection, version, serviceIds, serviceId, onSelectService }: ServiceSectionProps) {
  const [evidence, reload] = useResource(
    (signal) =>
      apiGet(
        `/buildings/${selection.building}/services/${serviceId}`,
        windowParams(selection),
        ServiceEvidenceSchema,
        signal,
      ),
    [selection.building, selection.database, selection.from, selection.to, serviceId, version],
  );
  return (
    <>
      <label className="inline-label">
        Servicio
        <select value={serviceId} onChange={(event) => onSelectService(event.target.value)}>
          {serviceIds.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <ResourceView resource={evidence} what={`la evidencia de ${serviceId}`} onRetry={reload}>
        {(value) => <Evidence evidence={value} />}
      </ResourceView>
    </>
  );
}

function Evidence({ evidence }: { evidence: ServiceEvidence }) {
  return (
    <>
      <h3>
        {evidence.serviceId} · {evidence.name}
        {evidence.simulation && <SimulatedBadge title="Toda la base es de simulación (sri_sim)" />}
      </h3>
      <p className="muted">{windowLabel(evidence)}</p>
      <details>
        <summary>Niveles del catálogo</summary>
        <ol start={0} className="levels">
          {evidence.levels.map((level) => (
            <li key={level.level} value={level.level}>
              {level.description}
            </li>
          ))}
        </ol>
      </details>
      {evidence.units.length === 0 && <p className="muted">Ninguna unidad del edificio tiene datos para esta regla.</p>}
      {evidence.units.map((unit) => (
        <article key={unit.unit.id} className="unit">
          <h4>
            {placeLabel(unit.unit.id)}: nivel {formatLevel(unit.level)}
            {(evidence.simulation || unit.usesSimulatedData) && <SimulatedBadge />}
          </h4>
          <p className="muted">
            Confianza {CONFIDENCE_LABELS[unit.confidence]} ({formatShare(unit.agreement)} de las submuestras de días dan
            el mismo nivel). Datos {evidence.simulation ? 'simulados' : ORIGIN_LABELS[unit.unit.origin]}.
          </p>
          <ul>
            {unit.evidence.map((item) => (
              <li key={item.kpi}>{item.explanation}</li>
            ))}
          </ul>
          <div className="charts">
            {unit.daily.map((series) => (
              <DailyChart
                key={`${series.installation}|${series.metric}`}
                series={series}
                simulated={isSimulated(evidence.simulation, series.origin)}
              />
            ))}
          </div>
        </article>
      ))}
    </>
  );
}

function DailyChart({ series, simulated }: { series: DailySeries; simulated: boolean }) {
  const partialDays = partialDayCount(series);
  return (
    <figure className="chart">
      <figcaption>
        {seriesTitle(series)}
        {simulated && <SimulatedBadge />}
        {partialDays > 0 && <span className="muted"> · {partialDays} días con datos parciales (más claros)</span>}
      </figcaption>
      <ReactECharts option={dailyChartOption(series)} style={{ height: 220 }} notMerge />
    </figure>
  );
}
