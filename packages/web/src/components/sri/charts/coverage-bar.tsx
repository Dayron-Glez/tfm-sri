// La cobertura de los servicios del catálogo en una barra por partes: un todo
// en partes, con los nombres en la leyenda y el detalle en el tooltip (también
// con el teclado). Tonos de una sola gama (ordinal), de lo que puntúa a lo que
// no; lo que queda fuera por el triaje, en gris.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatShare } from '@/format';
import type { CoverageKey, CoveragePart } from '@/sections/summary-view';
import { cn } from 'cn';
import { ChartFrame, type LegendItem } from './chart-frame';

/** Relleno y texto de cada parte; el texto cambia con el tema para seguir legible. */
const PART_STYLES: Record<CoverageKey, { fill: string; text: string; color: string }> = {
  inferred: { fill: 'bg-ordinal-1', text: 'text-background', color: 'var(--ordinal-1)' },
  declared: { fill: 'bg-ordinal-2', text: 'text-background', color: 'var(--ordinal-2)' },
  absentScoredZero: { fill: 'bg-ordinal-3', text: 'text-foreground', color: 'var(--ordinal-3)' },
  notEvaluable: { fill: 'bg-ordinal-4', text: 'text-foreground', color: 'var(--ordinal-4)' },
  excluded: { fill: 'bg-muted', text: 'text-muted-foreground', color: 'var(--muted)' },
};

interface CoverageBarProps {
  parts: readonly CoveragePart[];
  simulated: boolean;
}

export function CoverageBar({ parts, simulated }: CoverageBarProps) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const scoring = parts.filter((part) => part.scores).reduce((sum, part) => sum + part.count, 0);
  const visible = parts.filter((part) => part.count > 0);
  const legend: LegendItem[] = parts.map((part) => ({
    label: `${part.count} ${part.label}`,
    swatch: 'block',
    color: PART_STYLES[part.key].color,
  }));

  const chart = (
    <div className="flex flex-col gap-2">
      <p className="text-sm">
        <b className="text-2xl font-bold tabular-nums">{scoring}</b>{' '}
        <span className="text-muted-foreground">de {total} servicios puntúan</span>
      </p>
      <div
        className="flex h-8 w-full gap-0.5 overflow-hidden rounded-md"
        role="group"
        aria-label={`${total} servicios: ${parts.map((part) => `${part.count} ${part.label}`).join(', ')}`}
      >
        {visible.map((part) => (
          <Tooltip key={part.key}>
            <TooltipTrigger
              render={
                <div
                  tabIndex={0}
                  aria-label={`${part.count} ${part.label}, ${formatShare(part.count / total)}. ${part.description}`}
                  className={cn(
                    'grid min-w-6 place-items-center text-xs font-bold tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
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
              <b>
                {part.count} {part.label}
              </b>{' '}
              · {formatShare(part.count / total)}
              <br />
              {part.description}
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
    </div>
  );

  const table = (
    <Table>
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
            <TableCell>{part.label}</TableCell>
            <TableCell className="text-right tabular-nums">{part.count}</TableCell>
            <TableCell className="text-right tabular-nums">{formatShare(part.count / total)}</TableCell>
            <TableCell>{part.scores ? 'sí' : 'no'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartFrame
      title={`Cobertura de los ${total} servicios`}
      subtitle="solo puntúan los inferidos, los declarados y los ausentes"
      simulated={simulated}
      kind="bars"
      legend={legend}
      chart={chart}
      table={table}
    />
  );
}
