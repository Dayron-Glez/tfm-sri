// La cifra que abre el resumen: la estimación del SRI sobre un arco de 0 a 100
// partido en las clases del catálogo, cada tramo tan largo como su intervalo.
// El arco se rellena hasta la cifra y el resto de su clase va tintado: una
// sola escala, sin leyendas aparte. Siempre «estimación del SRI», nunca
// puntuación ni certificado (D-47). SVG propio: es una sola cifra, sin series
// que necesiten Recharts.
import { formatPercent } from '@/format';
import { gaugeSegments, type SriClassStep } from '@/sections/summary-view';
import { cn } from 'cn';

const RADIUS = 100;
const STROKE = 18;
/** El semicírculo de izquierda a derecha; `pathLength` 100 hace que el trazo vaya en %. */
const ARC = `M0 ${RADIUS} A${RADIUS} ${RADIUS} 0 0 1 ${2 * RADIUS} ${RADIUS}`;
/** El SVG recortado al arco, con su grosor: nada de margen alrededor que lo descentre. */
const VIEW_BOX = `${-STROKE / 2} ${-STROKE / 2} ${2 * RADIUS + STROKE} ${RADIUS + STROKE / 2}`;
/** El hueco entre dos tramos, en puntos de la escala. */
const GAP = 1.2;

/** Un trozo del arco entre dos puntos de la escala. */
const dash = (from: number, to: number) => `0 ${from} ${Math.max(0, to - from)} 200`;

interface SriGaugeProps {
  total: number | null;
  steps: readonly SriClassStep[];
}

export function SriGauge({ total, steps }: SriGaugeProps) {
  const current = steps.find((step) => step.current);
  const segments = gaugeSegments(steps, total, GAP);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-64 max-w-full">
        <svg
          viewBox={VIEW_BOX}
          role="img"
          aria-label={
            total === null
              ? 'Sin estimación del SRI en este periodo'
              : `Estimación del SRI: ${formatPercent(total)} sobre 100${current ? `, clase ${current.position} de ${steps.length} (${current.name})` : ''}`
          }
          className="block w-full"
        >
          {segments.map((segment) => (
            <g key={segment.position}>
              <title>{`Clase ${segment.position}: ${segment.name}`}</title>
              <path
                d={ARC}
                fill="none"
                strokeWidth={STROKE}
                pathLength={100}
                strokeDasharray={dash(segment.start, segment.end)}
                className={segment.current ? 'stroke-primary/25' : 'stroke-muted-foreground/20'}
              />
              {segment.filledEnd > segment.start && (
                <path
                  d={ARC}
                  fill="none"
                  strokeWidth={STROKE}
                  pathLength={100}
                  strokeDasharray={dash(segment.start, segment.filledEnd)}
                  className="stroke-primary"
                />
              )}
            </g>
          ))}
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 text-center text-4xl leading-none font-bold tracking-tight tabular-nums"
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
