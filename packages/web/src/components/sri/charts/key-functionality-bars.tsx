// Las tres funcionalidades clave del SRI en barras horizontales de 0 a 100 %:
// una serie, un color, el valor a la derecha. Con su tabla, como todas.
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { KEY_FUNCTIONALITY_LABELS, formatPercent } from '@/format';
import { ChartFrame } from './chart-frame';

const GRID = [0, 25, 50, 75, 100];

interface KeyFunctionalityBarsProps {
  values: Record<string, number | null>;
  simulated: boolean;
}

export function KeyFunctionalityBars({ values, simulated }: KeyFunctionalityBarsProps) {
  // En el orden del método oficial; una que la API no conozca va detrás, con su id.
  const ids = [
    ...Object.keys(KEY_FUNCTIONALITY_LABELS).filter((id) => id in values),
    ...Object.keys(values).filter((id) => !(id in KEY_FUNCTIONALITY_LABELS)),
  ];
  const rows = ids.map((id) => ({ id, label: KEY_FUNCTIONALITY_LABELS[id] ?? id, value: values[id] ?? null }));

  const chart = (
    <div className="flex flex-col gap-3.5">
      {rows.map((row) => (
        <div key={row.id} className="flex flex-col gap-1.5">
          <div className="flex justify-between gap-2 text-sm">
            <span className="font-medium">{row.label}</span>
            <b className="whitespace-nowrap tabular-nums">{formatPercent(row.value)}</b>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <div
                  tabIndex={0}
                  role="img"
                  aria-label={`${row.label}: ${formatPercent(row.value)}`}
                  className="relative h-3.5 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              }
            >
              {GRID.map((line) => (
                <span
                  key={line}
                  aria-hidden="true"
                  className="absolute inset-y-0 w-px bg-border"
                  style={{ left: `${line}%` }}
                />
              ))}
              {row.value !== null && (
                <span
                  aria-hidden="true"
                  className="absolute top-px left-0 h-3 rounded-r-sm bg-chart-1"
                  style={{ width: `${Math.min(100, Math.max(0, row.value))}%` }}
                />
              )}
            </TooltipTrigger>
            <TooltipContent>
              <b>{formatPercent(row.value)}</b> · {row.label}
            </TooltipContent>
          </Tooltip>
        </div>
      ))}
      <div aria-hidden="true" className="flex justify-between text-xs text-muted-foreground tabular-nums">
        {GRID.map((line) => (
          <span key={line}>{line === 100 ? '100 %' : line}</span>
        ))}
      </div>
    </div>
  );

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Funcionalidad clave</TableHead>
          <TableHead className="text-right">Estimación</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>{row.label}</TableCell>
            <TableCell className="text-right tabular-nums">{formatPercent(row.value)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartFrame
      title="Funcionalidades clave"
      subtitle="el SRI las combina con sus ponderaciones"
      simulated={simulated}
      kind="bars"
      chart={chart}
      table={table}
    />
  );
}
