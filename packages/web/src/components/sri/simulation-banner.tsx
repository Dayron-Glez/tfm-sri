// Con la base de simulación, toda la página es simulada: una banda bajo la
// cabecera lo dice siempre, además de la etiqueta en cada dato (D-28). Va al
// principio del contenido y se va con el scroll: fija, en el móvil robaría
// unos 100 px de alto (D-120).
import { FlaskConicalIcon } from 'lucide-react';
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function SimulationBanner({ onLeave }: { onLeave: () => void }) {
  return (
    <Alert
      variant="simulated"
      role="status"
      // El botón no cabe en el hueco de un icono: en pantallas estrechas va debajo del texto.
      className="rounded-none border-x-0 border-t-0 has-data-[slot=alert-action]:pr-4 sm:has-data-[slot=alert-action]:pr-52"
    >
      <FlaskConicalIcon />
      <AlertTitle>Base de simulación</AlertTitle>
      <AlertDescription>
        Todo lo que ves en esta página es simulado y no entra en la validación con datos reales.
      </AlertDescription>
      <AlertAction className="static col-start-2 mt-2 sm:absolute sm:top-1/2 sm:mt-0 sm:-translate-y-1/2">
        <Button variant="outline" size="sm" onClick={onLeave}>
          Volver a la base real
        </Button>
      </AlertAction>
    </Alert>
  );
}
