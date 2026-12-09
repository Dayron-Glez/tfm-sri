// La cifra que abre el resumen: la estimación del SRI sobre un arco de 0 a 100
// partido en las clases del catálogo, cada tramo tan largo como su intervalo y
// con los extremos redondeados. El arco se rellena hasta la cifra y la clase
// actual va tintada: una sola escala, sin leyendas aparte. Al entrar, el arco
// se dibuja tramo a tramo. Siempre «estimación del SRI», nunca puntuación ni
// certificado (D-47). SVG propio: es una sola cifra, sin series que necesiten
// Recharts. Su tabla gemela da la escala de clases, que en el arco no se lee.
import type { CSSProperties } from 'react';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatPercent } from '@/format';
import { gaugeSegments, type SriClassStep } from '@/sections/summary-view';
import { cn } from 'cn';

const RADIUS = 100;
const STROKE = 14;
/** El semicírculo de izquierda a derecha; `pathLength` 100 hace que el trazo vaya en %. */
const ARC = `M30 130 A${RADIUS} ${RADIUS} 0 0 1 ${30 + 2 * RADIUS} 130`;
/** El hueco entre dos tramos, en puntos de la escala. */
const GAP = 2.4;
/** Lo que sobresale el remate redondo (medio grosor), en puntos de la escala: el arco mide π·r. */
const CAP = STROKE / 2 / ((Math.PI * RADIUS) / 100);

/**
 * Un trozo del arco de `length` puntos de la escala. Empieza en su sitio con
 * `strokeDashoffset`, no con un primer trazo de largo 0: con remate redondo,
 * ese trazo vacío se pintaría como un punto.
 */
const dash = (length: number) => `${Math.max(0, length).toFixed(2)} 200`;

interface SriGaugeProps {
  total: number | null;
  steps: readonly SriClassStep[];
}

export function SriGauge({ total, steps }: SriGaugeProps) {
  const current = steps.find((step) => step.current);
  const segments = gaugeSegments(steps, total, GAP, CAP);
  return (
    <div className="flex flex-col items-center gap-4.5">
      <div className="relative w-65 max-w-full">
        <svg
          viewBox="0 0 260 140"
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
                strokeLinecap="round"
                pathLength={100}
                strokeDasharray={dash(segment.end - segment.start)}
                strokeDashoffset={-segment.start}
                className={segment.current ? 'stroke-chart-1/25' : 'stroke-muted'}
              />
              {segment.filledEnd !== null && (
                <path
                  d={ARC}
                  fill="none"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray={dash(segment.filledEnd - segment.start)}
                  strokeDashoffset={-segment.start}
                  className="animate-arc stroke-chart-1 motion-reduce:animate-none"
                  // Cada tramo empieza a dibujarse cuando el anterior ya va lanzado.
                  style={
                    {
                      '--arc-from': dash(0),
                      '--arc-to': dash(segment.filledEnd - segment.start),
                      animationDelay: `${Math.round(120 + segment.start * 6)}ms`,
                    } as CSSProperties
                  }
                />
              )}
            </g>
          ))}
        </svg>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-1 text-center text-[32px] leading-none font-[590] tracking-[-0.022em] tabular-nums"
        >
          {formatPercent(total)}
        </span>
      </div>
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-[13px]',
          !current && 'text-muted-foreground',
        )}
      >
        {current ? (
          <>
            <b className="font-[590]">
              Clase {current.position} de {steps.length}
            </b>
            <span className="text-muted-foreground">· {current.name}</span>
          </>
        ) : (
          'Sin clase: nada puntúa'
        )}
      </span>
    </div>
  );
}

/** La tabla gemela del medidor: cada clase con su intervalo y, en la actual, la estimación. */
export function SriClassTable({ total, steps }: SriGaugeProps) {
  return (
    <Table label="Tabla de las clases del SRI">
      <TableCaption className="sr-only">Clases del SRI y en cuál cae la estimación</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Clase</TableHead>
          <TableHead>Intervalo</TableHead>
          <TableHead className="text-right">Actual</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {steps.map((step) => (
          <TableRow key={step.position} data-state={step.current ? 'selected' : undefined}>
            <TableCell className="tabular-nums">
              {step.position} de {steps.length}
            </TableCell>
            <TableCell>{step.name}</TableCell>
            <TableCell className="text-right font-[590] tabular-nums">
              {step.current ? formatPercent(total) : ''}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
