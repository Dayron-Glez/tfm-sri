// Servicio (PLAN §11): la explicación en castellano de por qué cada unidad tiene
// su nivel, con sus evidencias y una gráfica por días de cada serie que usa la
// regla. Lo que sale de datos simulados lleva su etiqueta (D-28).
import type { DailySeries, ServiceEvidence } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import ReactECharts from 'echarts-for-react';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, serviceEvidenceQuery } from '../api/queries.ts';
import { LegacyCard } from '../components/legacy-card.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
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
  /** El servicio de la ruta; sin él, o si no tiene regla en este edificio, el primero que la tenga. */
  serviceId: string | undefined;
  onSelectService: (serviceId: string) => void;
}

export function ServiceSection({ selection, serviceId, onSelectService }: ServiceSectionProps) {
  const detail = useQuery(buildingDetailQuery(selection.building));
  return (
    <QueryView query={detail} what="los servicios del edificio">
      {(value) => {
        const ruleServiceIds = value.services
          .filter((service) => service.state === 'rule')
          .map((service) => service.serviceId);
        const selected = serviceId !== undefined && ruleServiceIds.includes(serviceId) ? serviceId : ruleServiceIds[0];
        return selected === undefined ? (
          <LegacyCard>
            <p className="muted">Este edificio no tiene servicios que se infieran con regla.</p>
          </LegacyCard>
        ) : (
          <ServiceEvidenceView
            selection={selection}
            serviceIds={ruleServiceIds}
            serviceId={selected}
            onSelectService={onSelectService}
          />
        );
      }}
    </QueryView>
  );
}

interface ServiceEvidenceViewProps {
  selection: Selection;
  serviceIds: readonly string[];
  serviceId: string;
  onSelectService: (serviceId: string) => void;
}

function ServiceEvidenceView({ selection, serviceIds, serviceId, onSelectService }: ServiceEvidenceViewProps) {
  const evidence = useQuery(serviceEvidenceQuery(selection, serviceId));
  return (
    <div className="flex flex-col gap-4">
      <LegacyCard>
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
      </LegacyCard>
      <QueryView query={evidence} what={`la evidencia de ${serviceId}`}>
        {(value) => (
          <LegacyCard>
            <Evidence evidence={value} />
          </LegacyCard>
        )}
      </QueryView>
    </div>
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
