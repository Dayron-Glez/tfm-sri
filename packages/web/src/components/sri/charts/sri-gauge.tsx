// La cifra que abre el resumen: un medidor de 0 a 100 con la estimación del
// SRI, su clase y, debajo, la escala de las clases del catálogo como una regla
// de 0 a 100: cada tramo tan ancho como su intervalo, con los cortes debajo.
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
}

export function SriGauge({ total, steps }: SriGaugeProps) {
  const current = steps.find((step) => step.current);
  const value = total === null ? 0 : Math.min(100, Math.max(0, total));
  const boundaries = steps.slice(0, -1).map((step) => step.max);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
        <div className="relative w-56 shrink-0">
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
          </svg>
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-1 text-center text-4xl font-bold tracking-tight tabular-nums"
          >
            {formatPercent(total)}
          </span>
        </div>
        <div aria-hidden="true" className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">Clase del SRI</span>
          <span className="text-2xl font-semibold tabular-nums">
            {current ? `${current.position} de ${steps.length}` : '—'}
          </span>
          <span className="text-sm text-muted-foreground">{current ? current.name : 'sin clase: nada puntúa'}</span>
        </div>
      </div>
      <ClassRuler steps={steps} />
    </div>
  );
}

/**
 * Las clases en una regla de 0 a 100, con la de la estimación rellena. Debajo,
 * dónde empieza cada una: el 100 del final chocaría con el 90 en una tarjeta
 * estrecha y no dice nada que la regla no diga.
 */
function ClassRuler({ steps }: { steps: readonly SriClassStep[] }) {
  const ticks = steps.map((step) => step.min);
  return (
    <div className="flex flex-col gap-1.5">
      <ol className="flex h-6 gap-0.5" aria-label={`Las ${steps.length} clases del SRI`}>
        {steps.map((step) => (
          <li
            key={step.position}
            aria-current={step.current ? 'true' : undefined}
            title={`Clase ${step.position}: ${step.name}`}
            className={cn(
              'grid min-w-0 place-items-center text-xs font-semibold tabular-nums first:rounded-l-md last:rounded-r-md',
              step.current ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
            )}
            style={{ flex: step.max - step.min }}
          >
            <span aria-hidden="true">{step.position}</span>
            <span className="sr-only">
              Clase {step.position}: {step.name}
            </span>
          </li>
        ))}
      </ol>
      <div aria-hidden="true" className="relative h-4 text-[11px] text-muted-foreground tabular-nums">
        {ticks.map((tick) => (
          <span key={tick} className="absolute -translate-x-1/2 first:translate-x-0" style={{ left: `${tick}%` }}>
            {tick}
          </span>
        ))}
      </div>
    </div>
  );
}
