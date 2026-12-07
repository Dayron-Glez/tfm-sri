// La cifra que abre el resumen: la estimación del SRI sobre un arco de 0 a 100
// partido en las clases del catálogo, cada tramo tan largo como su intervalo.
// El tramo de la clase va relleno y un punto marca la cifra: una sola escala,
// sin leyendas aparte. Siempre «estimación del SRI», nunca puntuación ni
// certificado (D-47). SVG propio: es una sola cifra, sin series que necesiten
// Recharts.
import { formatPercent } from '@/format';
import type { SriClassStep } from '@/sections/summary-view';
import { cn } from 'cn';

const RADIUS = 100;
const CENTER = { x: 130, y: 130 };
const STROKE = 18;
/** El semicírculo de izquierda a derecha; `pathLength` 100 hace que el trazo vaya en %. */
const ARC = `M${CENTER.x - RADIUS} ${CENTER.y} A${RADIUS} ${RADIUS} 0 0 1 ${CENTER.x + RADIUS} ${CENTER.y}`;
/** El hueco entre dos tramos, en puntos de la escala. */
const GAP = 1.2;

/** El punto del arco que corresponde a un porcentaje. */
function arcPoint(percent: number) {
  const angle = Math.PI * (1 - percent / 100);
  return { x: CENTER.x + RADIUS * Math.cos(angle), y: CENTER.y - RADIUS * Math.sin(angle) };
}

interface SriGaugeProps {
  total: number | null;
  steps: readonly SriClassStep[];
}

export function SriGauge({ total, steps }: SriGaugeProps) {
  const current = steps.find((step) => step.current);
  const marker = total === null ? undefined : arcPoint(Math.min(100, Math.max(0, total)));
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative w-64 max-w-full">
        <svg
          viewBox="0 0 260 150"
          role="img"
          aria-label={
            total === null
              ? 'Sin estimación del SRI en este periodo'
              : `Estimación del SRI: ${formatPercent(total)} sobre 100${current ? `, clase ${current.position} de ${steps.length} (${current.name})` : ''}`
          }
          className="block w-full"
        >
          {steps.map((step) => (
            <path
              key={step.position}
              d={ARC}
              fill="none"
              strokeWidth={STROKE}
              pathLength={100}
              // Un trazo vacío hasta el inicio del tramo, el tramo y nada más.
              strokeDasharray={`0 ${step.min + GAP / 2} ${step.max - step.min - GAP} 200`}
              className={step.current ? 'stroke-primary' : 'stroke-muted-foreground/20'}
            >
              <title>{`Clase ${step.position}: ${step.name}`}</title>
            </path>
          ))}
          {marker && (
            <circle cx={marker.x} cy={marker.y} r={7} className="fill-card stroke-foreground" strokeWidth={3} />
          )}
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-1 text-center text-4xl font-bold tracking-tight tabular-nums"
        >
          {formatPercent(total)}
        </span>
      </div>
      <span aria-hidden="true" className={cn('text-sm', current ? 'text-foreground' : 'text-muted-foreground')}>
        {current ? (
          <>
            <b className="font-semibold">
              Clase {current.position} de {steps.length}
            </b>
            <span className="text-muted-foreground"> · {current.name}</span>
          </>
        ) : (
          'Sin clase: nada puntúa'
        )}
      </span>
    </div>
  );
}
