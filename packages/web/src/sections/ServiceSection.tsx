// Servicio (PLAN §11): la explicación en castellano de por qué cada unidad tiene
// su nivel, con sus evidencias y una gráfica por días de cada serie que usa la
// regla. Lo que sale de datos simulados lleva su etiqueta (D-28).
import type { ServiceEvidence } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import type { Selection } from '../api/client.ts';
import { buildingDetailQuery, serviceEvidenceQuery } from '../api/queries.ts';
import { LegacyCard } from '../components/legacy-card.tsx';
import { DailyChart } from '../components/sri/charts/daily-chart.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { CONFIDENCE_LABELS, ORIGIN_LABELS, formatLevel, formatShare, placeLabel, windowLabel } from '../format.ts';
import { dailyChartGroups } from '../components/sri/charts/daily-chart-view.ts';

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
        {(value) => <Evidence evidence={value} />}
      </QueryView>
    </div>
  );
}

// El texto de cada unidad sigue en la tarjeta anterior al rediseño (#145 la
// rehace); sus gráficas van debajo, fuera de .legacy.
function Evidence({ evidence }: { evidence: ServiceEvidence }) {
  return (
    <div className="flex flex-col gap-4">
      <LegacyCard>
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
        {evidence.units.length === 0 && (
          <p className="muted">Ninguna unidad del edificio tiene datos para esta regla.</p>
        )}
      </LegacyCard>
      {evidence.units.map((unit) => (
        <section key={unit.unit.id} aria-label={`Unidad ${placeLabel(unit.unit.id)}`} className="flex flex-col gap-4">
          <LegacyCard>
            <article className="unit">
              <h4>
                {placeLabel(unit.unit.id)}: nivel {formatLevel(unit.level)}
                {(evidence.simulation || unit.usesSimulatedData) && <SimulatedBadge />}
              </h4>
              <p className="muted">
                Confianza {CONFIDENCE_LABELS[unit.confidence]} ({formatShare(unit.agreement)} de las submuestras de días
                dan el mismo nivel). Datos {evidence.simulation ? 'simulados' : ORIGIN_LABELS[unit.unit.origin]}.
              </p>
              <ul>
                {unit.evidence.map((item) => (
                  <li key={item.kpi}>{item.explanation}</li>
                ))}
              </ul>
            </article>
          </LegacyCard>
          <UnitCharts unit={unit} databaseIsSimulation={evidence.simulation} />
        </section>
      ))}
    </div>
  );
}

/** Las gráficas por días de una unidad: de dos en dos en pantallas anchas; una sola, a todo lo ancho. */
function UnitCharts({
  unit,
  databaseIsSimulation,
}: {
  unit: ServiceEvidence['units'][number];
  databaseIsSimulation: boolean;
}) {
  const groups = dailyChartGroups(unit.daily);
  if (groups.length === 0) return null;
  return (
    <div className={groups.length > 1 ? 'grid gap-4 lg:grid-cols-2' : 'grid gap-4'}>
      {groups.map((group) => (
        <DailyChart key={group.key} group={group} databaseIsSimulation={databaseIsSimulation} />
      ))}
    </div>
  );
}
