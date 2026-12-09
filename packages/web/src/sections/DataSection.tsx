// Datos (PLAN §11): el estado de la ingesta de las últimas 24 h, serie a serie:
// cuántos datos, el último, los huecos (y los ajenos por cortes de red, D-70),
// las muestras con señal débil (`linkquality` bajo de Zigbee) y el estado de la fuente.
import type { DataStatusResponse } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import type { Selection } from '../api/client.ts';
import { dataStatusQuery } from '../api/queries.ts';
import { LegacyCard } from '../components/legacy-card.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { SOURCE_STATE_LABELS, formatDateTime, formatNumber, isSimulated } from '../format.ts';
import { seriesHealth, type SeriesHealth } from './data-view.ts';

interface DataSectionProps {
  selection: Selection;
  timeZone: string;
}

const HEALTH_LABELS: Record<SeriesHealth, string> = {
  down: 'fuente caída',
  ok: 'bien',
  gaps: 'con huecos',
  external: 'huecos ajenos',
  empty: 'sin datos',
};

export function DataSection({ selection, timeZone }: DataSectionProps) {
  const status = useQuery(dataStatusQuery(selection));
  return (
    <QueryView query={status} what="el estado de los datos">
      {(value) => (
        <LegacyCard>
          <DataStatus status={value} timeZone={timeZone} />
        </LegacyCard>
      )}
    </QueryView>
  );
}

function DataStatus({ status, timeZone }: { status: DataStatusResponse; timeZone: string }) {
  return (
    <>
      <p className="muted">
        Últimas 24 h: del {formatDateTime(status.from, timeZone)} al {formatDateTime(status.to, timeZone)}.
      </p>
      {!status.sourceStates && (
        <p className="status-error">
          No hay registro de los cortes de red: todos los huecos salen como inesperados (D-70).
        </p>
      )}
      <table>
        <thead>
          <tr>
            <th>Serie</th>
            <th>Estado</th>
            <th className="number">Datos</th>
            <th>Último dato (a la hora)</th>
            <th className="number">Huecos</th>
            <th className="number">Mayor hueco</th>
            <th className="number">Señal débil</th>
            <th>Fuente</th>
          </tr>
        </thead>
        <tbody>
          {status.series.map((series) => {
            const health = seriesHealth(series);
            return (
              <tr key={`${series.installation}|${series.metric}`} className={`health-${health}`}>
                <td>
                  {series.installation} · {series.metric}
                  {isSimulated(status.database === 'sri_sim', series.origin) && <SimulatedBadge />}
                </td>
                <td>{HEALTH_LABELS[health]}</td>
                <td className="number">{series.samples}</td>
                <td>{series.lastAt === null ? '—' : formatDateTime(series.lastAt, timeZone)}</td>
                <td className="number">
                  {series.gaps}
                  {series.externalGaps > 0 && <span className="muted"> (+{series.externalGaps} ajenos)</span>}
                </td>
                <td className="number">
                  {series.largestGapSeconds === null ? '—' : `${formatNumber(series.largestGapSeconds / 60, 0)} min`}
                </td>
                <td className="number">{series.suspectSamples}</td>
                <td>{series.sourceState === null ? '—' : SOURCE_STATE_LABELS[series.sourceState]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
