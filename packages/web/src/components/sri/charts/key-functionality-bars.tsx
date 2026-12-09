// Las tres funcionalidades clave del SRI en barras horizontales de 0 a 100 %:
// una serie, un color, el valor en la línea del nombre. El carril gris es la
// escala entera, así que no hace falta rejilla ni eje. Las barras crecen al
// entrar. Con su tabla, como todas.
import { BatteryChargingIcon, GaugeIcon, SofaIcon, ZapIcon, type LucideIcon } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { KEY_FUNCTIONALITY_LABELS, formatPercent } from '@/format';
import { ChartFrame } from './chart-frame';

const ICONS: Record<string, LucideIcon> = {
  energy_performance_operation: ZapIcon,
  response_to_user_needs: SofaIcon,
  energy_flexibility: BatteryChargingIcon,
};

/** Qué mide cada una, para el tooltip. */
const HINTS: Record<string, string> = {
  energy_performance_operation: 'ahorro de energía y buen funcionamiento del edificio',
  response_to_user_needs: 'confort, comodidad, salud e información a los ocupantes',
  energy_flexibility: 'adaptar el consumo a la red y a la producción propia',
};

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
  const rows = ids.map((id) => ({
    id,
    label: KEY_FUNCTIONALITY_LABELS[id] ?? id,
    hint: HINTS[id],
    Icon: ICONS[id] ?? GaugeIcon,
    value: values[id] ?? null,
  }));

  const chart = (
    <ul className="flex flex-1 flex-col justify-center gap-5">
      {rows.map((row, index) => (
        <li key={row.id} className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="flex items-center gap-2 text-[13px]">
              <row.Icon aria-hidden="true" className="size-4 shrink-0 self-center text-muted-foreground" />
              {row.label}
            </span>
            <b className="text-[15px] font-[590] tracking-[-0.011em] whitespace-nowrap tabular-nums">
              {formatPercent(row.value)}
            </b>
          </div>
          <Tooltip>
            <TooltipTrigger
              render={
                <div
                  tabIndex={0}
                  role="img"
                  aria-label={`${row.label}: ${formatPercent(row.value)} de 100`}
                  className="h-2.5 rounded-full bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                />
              }
            >
              {/* Con 0 %, solo el carril: un relleno mínimo haría creer que hay algo. */}
              {row.value !== null && row.value > 0 && (
                <span
                  aria-hidden="true"
                  className="block h-full min-w-2.5 origin-left animate-grow-x rounded-full bg-chart-1 motion-reduce:animate-none"
                  style={{
                    width: `${Math.min(100, Math.max(0, row.value))}%`,
                    animationDelay: `${120 + index * 80}ms`,
                  }}
                />
              )}
            </TooltipTrigger>
            <TooltipContent>
              <b className="font-[590]">{formatPercent(row.value)}</b> de 100 · {row.hint ?? row.label}
            </TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  );

  const table = (
    <Table label="Tabla de las funcionalidades clave">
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

  return <ChartFrame title="Funcionalidades clave" simulated={simulated} kind="bars" chart={chart} table={table} />;
}
