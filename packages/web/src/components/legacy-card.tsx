// Provisional (#141–#148): el contenido de una sección anterior al rediseño,
// con sus estilos de legacy.css. Va solo alrededor de lo ya cargado: los
// estados nuevos (QueryView) quedan fuera, porque legacy.css no va en ninguna
// capa y ganaría a las utilidades de Tailwind. Cada sección reescrita deja de
// usarlo; #148 lo borra.
import type { ReactNode } from 'react';

export function LegacyCard({ children }: { children: ReactNode }) {
  return (
    <div className="legacy">
      <div className="section">{children}</div>
    </div>
  );
}
