// La cobertura de los servicios del catálogo: la cifra que importa (cuántos
// puntúan) arriba, la barra partida en dos grupos con su llave («Puntúan» /
// «No puntúan») y la leyenda en dos columnas con el recuento de cada parte. Un
// todo en partes, en tonos de una sola gama (ordinal) de lo que puntúa a lo
// que no; los ausentes, que puntúan 0, en hueco. El detalle de cada parte, en
// el tooltip (también con el teclado). La barra crece al entrar.
import type { CSSProperties } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatShare } from '@/format';
import { coverageGroups, type CoverageKey, type CoveragePart } from '@/sections/summary-view';
import { cn } from 'cn';
import { ChartFrame } from './chart-frame';

/** Relleno y texto de cada parte; cada tono lleva su tinta, que cambia con el tema para llegar a 4,5:1. */
const PART_STYLES: Record<CoverageKey, { fill: string; text: string }> = {
  inferred: { fill: 'bg-ordinal-1', text: 'text-ordinal-ink-1' },
  declared: { fill: 'bg-ordinal-2', text: 'text-ordinal-ink-2' },
  // El contorno, opaco: un objeto gráfico necesita 3:1 con el fondo (WCAG 1.4.11).
  absentScoredZero: { fill: 'bg-transparent ring-1 ring-muted-foreground ring-inset', text: 'text-foreground' },
  notEvaluable: { fill: 'bg-ordinal-3', text: 'text-ordinal-ink-3' },
  excluded: { fill: 'bg-ordinal-4', text: 'text-ordinal-ink-4' },
};

interface CoverageBarProps {
  parts: readonly CoveragePart[];
  simulated: boolean;
}

export function CoverageBar({ parts, simulated }: CoverageBarProps) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const groups = coverageGroups(parts);
  const scoring = groups.find((group) => group.scores)?.count ?? 0;
  const scoringParts = parts.filter((part) => part.scores).length;
  const legendRows = Math.max(scoringParts, parts.length - scoringParts);
  const share = (count: number) => formatShare(total === 0 ? 0 : count / total);

  const chart = (
    <div className="flex flex-1 flex-col justify-center gap-3.5">
      <p className="flex items-baseline gap-2">
        <span className="text-[28px] leading-none font-[590] tracking-[-0.022em] tabular-nums">{scoring}</span>
        <span className="text-[13px] text-muted-foreground">
          de {total} servicios puntúan · {share(scoring)}
        </span>
      </p>

      <div
        className="flex w-full gap-1"
        role="group"
        aria-label={`${total} servicios: ${parts.map((part) => `${part.count} ${part.label}`).join(', ')}`}
      >
        {groups.map((group, groupIndex) => (
          <div key={group.label} className="flex min-w-0 flex-col gap-1.5" style={{ flex: group.count }}>
            {/* La llave sobre el grupo: qué parte de la barra entra en la estimación. */}
            <div aria-hidden="true" className="flex flex-col gap-1">
              <span className="truncate text-xs text-muted-foreground">
                {group.label} · <span className="tabular-nums">{group.count}</span>
              </span>
              <span className="h-1.5 rounded-t-[3px] border border-b-0 border-muted-foreground/50" />
            </div>
            <div
              className={cn(
                'flex h-8 origin-left animate-grow-x gap-0.5 overflow-hidden motion-reduce:animate-none',
                groupIndex === 0 && 'rounded-l-md',
                groupIndex === groups.length - 1 && 'rounded-r-md',
              )}
            >
              {group.parts.map((part) => (
                <Tooltip key={part.key}>
                  <TooltipTrigger
                    render={
                      // role=img: un div genérico no puede tener nombre (ARIA 1.2) y el lector leería solo la cifra.
                      // El foco, dos anillos por dentro: el grupo recorta lo que sale (overflow-hidden), y el
                      // de color card separa del relleno el de foreground, que contrasta en los dos temas.
                      <div
                        role="img"
                        tabIndex={0}
                        aria-label={`${part.count} ${part.label}, ${share(part.count)}. ${part.description}`}
                        className={cn(
                          'grid min-w-6 place-items-center text-xs font-[590] tabular-nums focus-visible:shadow-[inset_0_0_0_2px_var(--card),inset_0_0_0_4px_var(--foreground)] focus-visible:outline-hidden',
                          PART_STYLES[part.key].fill,
                          PART_STYLES[part.key].text,
                        )}
                        style={{ flex: part.count }}
                      />
                    }
                  >
                    {part.count}
                  </TooltipTrigger>
                  <TooltipContent>
                    <b className="font-[590]">
                      {part.count} {part.label}
                    </b>{' '}
                    · {share(part.count)}
                    <br />
                    {part.description}
                  </TooltipContent>
                </Tooltip>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Por columnas: a la izquierda lo que puntúa y a la derecha lo que no. En el móvil, en una sola: en dos se cortaba. */}
      <ul
        aria-label="Leyenda"
        className="grid gap-x-6 gap-y-1.5 text-[13px] sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-(--legend-rows)"
        style={{ '--legend-rows': `repeat(${legendRows}, auto)` } as CSSProperties}
      >
        {parts.map((part) => (
          <li key={part.key} className={cn('flex items-center gap-2', part.count === 0 && 'text-muted-foreground')}>
            <span aria-hidden="true" className={cn('size-3 shrink-0 rounded-[3px]', PART_STYLES[part.key].fill)} />
            <span className="min-w-0 flex-1">{part.legend}</span>
            <span className="font-[510] tabular-nums">{part.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );

  const table = (
    <Table label="Tabla de la cobertura">
      <TableHeader>
        <TableRow>
          <TableHead>Servicios</TableHead>
          <TableHead className="text-right">Cuántos</TableHead>
          <TableHead className="text-right">Parte</TableHead>
          <TableHead>Puntúan</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {parts.map((part) => (
          <TableRow key={part.key}>
            <TableCell>{part.legend}</TableCell>
            <TableCell className="text-right tabular-nums">{part.count}</TableCell>
            <TableCell className="text-right tabular-nums">{share(part.count)}</TableCell>
            <TableCell>{part.scores ? 'sí' : 'no'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartFrame
      title={`Cobertura de los ${total} servicios`}
      subtitle="cuáles entran en la estimación"
      simulated={simulated}
      kind="bars"
      chart={chart}
      table={table}
    />
  );
}
