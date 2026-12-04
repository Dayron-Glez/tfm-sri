// Datos (PLAN §11): el estado de la ingesta de las últimas 24 h, serie a serie:
// cuántos datos, el último, los huecos (y los ajenos por cortes de red, D-70),
// las muestras dudosas por `linkquality` bajo y el estado de la fuente.
import { DataStatusResponseSchema, type DataStatusResponse } from '@sri/shared/api';
import { apiGet, type Selection } from '../api/client.ts';
import { useResource } from '../api/use-resource.ts';
import { ResourceView } from '../components/ResourceView.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { SOURCE_STATE_LABELS, formatDateTime, formatNumber, isSimulated } from '../format.ts';
import { seriesHealth, type SeriesHealth } from './data-view.ts';

interface DataSectionProps {
  selection: Selection;
  version: number;
  timeZone: string;
}

const HEALTH_LABELS: Record<SeriesHealth, string> = {
  ok: 'bien',
  gaps: 'con huecos',
  external: 'huecos ajenos',
  empty: 'sin datos',
};

export function DataSection({ selection, version, timeZone }: DataSectionProps) {
  const [status, reload] = useResource(
    (signal) =>
      apiGet(
        `/buildings/${selection.building}/data-status`,
        { database: selection.database },
        DataStatusResponseSchema,
        signal,
      ),
    [selection.building, selection.database, version],
  );
  return (
    <ResourceView resource={status} what="el estado de los datos" onRetry={reload}>
      {(value) => <DataStatus status={value} timeZone={timeZone} />}
    </ResourceView>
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
            <th className="number">Dudosos</th>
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
