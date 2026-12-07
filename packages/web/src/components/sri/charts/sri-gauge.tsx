// La cifra que abre el resumen: un medidor de 0 a 100 con la estimación del
// SRI y, debajo, la escala de las clases del catálogo con la suya marcada.
// Siempre «estimación del SRI», nunca puntuación ni certificado (D-47). SVG
// propio: es una sola cifra, sin series que necesiten Recharts.
import { formatPercent } from '@/format';
import type { SriClassStep } from '@/sections/summary-view';
import { cn } from 'cn';

const RADIUS = 100;
const CENTER = { x: 130, y: 130 };
/** El semicírculo de izquierda a derecha; `pathLength` 100 hace que el trazo vaya en %. */
const ARC = `M${CENTER.x - RADIUS} ${CENTER.y} A${RADIUS} ${RADIUS} 0 0 1 ${CENTER.x + RADIUS} ${CENTER.y}`;

/** Las marcas de los cortes entre clases sobre el arco. */
function boundaryTick(percent: number) {
  const angle = Math.PI * (1 - percent / 100);
  const point = (radius: number) => ({
    x: CENTER.x + radius * Math.cos(angle),
    y: CENTER.y - radius * Math.sin(angle),
  });
  return { from: point(RADIUS - 12), to: point(RADIUS + 12) };
}

interface SriGaugeProps {
  total: number | null;
  steps: readonly SriClassStep[];
  /** Los cortes entre clases (el máximo de cada una menos la última). */
  boundaries: readonly number[];
}

export function SriGauge({ total, steps, boundaries }: SriGaugeProps) {
  const current = steps.find((step) => step.current);
  const value = total === null ? 0 : Math.min(100, Math.max(0, total));
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative w-56 shrink-0">
        <svg
          viewBox="0 0 260 150"
          role="img"
          aria-label={
            total === null
              ? 'Sin estimación del SRI en este periodo'
              : `Estimación del SRI: ${formatPercent(total)} sobre 100${current ? `, clase ${current.name}` : ''}`
          }
          className="block w-full"
        >
          <path d={ARC} fill="none" className="stroke-muted" strokeWidth={18} strokeLinecap="round" />
          {total !== null && (
            <path
              d={ARC}
              fill="none"
              className="stroke-primary"
              strokeWidth={18}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${value} 100`}
            />
          )}
          {boundaries.map((boundary) => {
            const tick = boundaryTick(boundary);
            return (
              <line
                key={boundary}
                x1={tick.from.x}
                y1={tick.from.y}
                x2={tick.to.x}
                y2={tick.to.y}
                className="stroke-card"
                strokeWidth={2.5}
              />
            );
          })}
          <text x={CENTER.x - RADIUS} y={148} textAnchor="middle" className="fill-muted-foreground text-[11px]">
            0
          </text>
          <text x={CENTER.x + RADIUS} y={148} textAnchor="middle" className="fill-muted-foreground text-[11px]">
            100
          </text>
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-2 text-center text-4xl font-bold tracking-tight tabular-nums"
        >
          {formatPercent(total)}
        </span>
      </div>
      <div className="flex min-w-52 flex-1 flex-col gap-2.5">
        <ol className="flex gap-1" aria-label="Clases del SRI">
          {steps.map((step) => (
            <li
              key={step.label}
              aria-current={step.current ? 'true' : undefined}
              title={step.name}
              className={cn(
                'grid h-7 flex-1 place-items-center rounded-md text-[11px] font-bold tabular-nums',
                step.current
                  ? 'bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-card'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {step.label}
            </li>
          ))}
        </ol>
        <span className="text-xs text-muted-foreground">
          {current ? `Clase «${current.name}» de las ${steps.length} del método oficial` : 'Sin clase: nada puntúa'}
        </span>
      </div>
    </div>
  );
}
