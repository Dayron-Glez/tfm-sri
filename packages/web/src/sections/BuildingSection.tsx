// Edificio (PLAN §11): zonas por planta con sus instalaciones y su origen
// (medidas, virtuales, declarativas) y la clasificación de los 54 servicios,
// con lo que falta instalar para evaluar en real los que solo tienen datos
// simulados. Sale del perfil, no de la base: con la de simulación, los datos
// de todo lo que se ve aquí son simulados.
import type { BuildingDetail, InstallationView } from '@sri/shared/api';
import { useQuery } from '@tanstack/react-query';
import { buildingDetailQuery } from '../api/queries.ts';
import { LegacyCard } from '../components/legacy-card.tsx';
import { QueryView } from '../components/sri/query-view.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { APPLICABILITY_LABELS, ORIGIN_LABELS, placeLabel } from '../format.ts';
import { floorGroups, missingDescription } from './building-view.ts';

interface BuildingSectionProps {
  building: string;
  simulation: boolean;
}

export function BuildingSection({ building, simulation }: BuildingSectionProps) {
  const detail = useQuery(buildingDetailQuery(building));
  return (
    <QueryView query={detail} what="el edificio">
      {(value) => (
        <LegacyCard>
          {simulation && (
            <p className="muted">
              La base elegida es de simulación: todos sus datos son simulados, también los de las instalaciones que aquí
              salen como medidas <SimulatedBadge />
            </p>
          )}
          <Building detail={value} />
        </LegacyCard>
      )}
    </QueryView>
  );
}

function InstallationKind({ installation }: { installation: InstallationView }) {
  if (installation.connected && installation.origin === 'simulated') {
    return (
      <>
        virtual <SimulatedBadge />
      </>
    );
  }
  if (installation.connected) return <>medida</>;
  return <>{installation.declarative ? 'declarativa' : 'sin datos'}</>;
}

function Building({ detail }: { detail: BuildingDetail }) {
  const domainName = new Map(detail.domains.map((domain) => [domain.id, domain.name]));
  return (
    <>
      <h3>Zonas e instalaciones</h3>
      {floorGroups(detail).map((group) => (
        <div key={group.label} className="floor">
          <h4>{group.label}</h4>
          <table>
            <thead>
              <tr>
                <th>Zona</th>
                <th>Instalación</th>
                <th>Tipo</th>
                <th>Datos</th>
              </tr>
            </thead>
            <tbody>
              {group.rows.map(({ zone, installation }) => (
                <tr key={`${zone.id}|${installation?.id ?? ''}`}>
                  <td>{zone.id}</td>
                  <td>{installation?.id ?? <span className="muted">—</span>}</td>
                  <td>{installation?.type ?? ''}</td>
                  <td>{installation ? <InstallationKind installation={installation} /> : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <h3>Los 54 servicios</h3>
      <table>
        <thead>
          <tr>
            <th>Servicio</th>
            <th>Nombre</th>
            <th>Dominio</th>
            <th>Estado</th>
            <th>Detalle</th>
          </tr>
        </thead>
        <tbody>
          {detail.services.map((service) => (
            <tr key={service.serviceId}>
              <td>{service.serviceId}</td>
              <td>{service.name}</td>
              <td>{domainName.get(service.domain) ?? service.domain}</td>
              <td>{APPLICABILITY_LABELS[service.state]}</td>
              <td>
                {service.units.map((unit) => (
                  <div key={unit.id}>
                    {placeLabel(unit.id)}: datos {ORIGIN_LABELS[unit.origin]}
                    {unit.origin !== 'measured' && <SimulatedBadge />}
                  </div>
                ))}
                {service.state === 'declarative' && (
                  <span>
                    {service.declaredLevel === null ? 'falta la respuesta' : `nivel ${service.declaredLevel}`}
                  </span>
                )}
                {service.toInstall.length > 0 && (
                  <div className="muted">
                    Para evaluarlo en real: {service.toInstall.map(missingDescription).join(' o ')}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {detail.warnings.length > 0 && (
        <ul className="status-error">
          {detail.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </>
  );
}
