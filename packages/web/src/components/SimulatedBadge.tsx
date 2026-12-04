// La etiqueta «simulado» (PLAN §11, D-28): en cada servicio, gráfica y punto
// con datos virtuales, para que se distingan a simple vista de los medidos.
export function SimulatedBadge({ title = 'Datos simulados: no entran en la validación real (D-28)' }) {
  return (
    <span className="badge badge-simulated" title={title}>
      simulado
    </span>
  );
}
