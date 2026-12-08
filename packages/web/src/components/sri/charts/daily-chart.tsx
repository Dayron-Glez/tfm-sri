// Gráfica por días de la evidencia (D-96), sobre el Chart de shadcn y
// Recharts: línea para las medias y columnas para las sumas del día. Un día
// incompleto (< 90 % de datos) lleva el punto hueco o la columna clara y lo
// dice el tooltip; los días sin ningún dato se sombrean con «Sin datos». Con
// el teclado, la gráfica se enfoca y las flechas mueven el tooltip de día en día.
import { useMemo } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceArea, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDayLong, formatDayShort, formatNumber, formatShare, isSimulated } from '@/format';
import {
  dailyChartRows,
  isPartialDay,
  missingRanges,
  valueAxis,
  type DailyChartGroup,
  type DailyChartRow,
} from '@/sections/service-view';
import { ChartFrame, type LegendItem } from './chart-frame';

/** Colores de las series, en orden fijo y nunca repetidos (D-98). */
const SERIES_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface DailyChartProps {
  group: DailyChartGroup;
  /** Con la base de simulación, todo es simulado. */
  databaseIsSimulation: boolean;
}

export function DailyChart({ group, databaseIsSimulation }: DailyChartProps) {
  const rows = useMemo(() => dailyChartRows(group.series.map((series) => series.source)), [group]);
  const gaps = missingRanges(rows);
  const axis = useMemo(() => valueAxis(rows, group.kind), [rows, group.kind]);
  const simulated = group.series.some((series) => isSimulated(databaseIsSimulation, series.source.origin));
  const colors = group.series.map((_, index) => SERIES_COLORS[index] ?? 'var(--chart-5)');
  const config: ChartConfig = Object.fromEntries(
    group.series.map((series, index) => [series.key, { label: series.name, color: colors[index] }]),
  );
  const value = (number: number | null) =>
    number === null ? 'sin datos' : `${formatNumber(number, group.decimals)} ${group.unit}`;
  const first = rows[0]?.date;
  const last = rows.at(-1)?.date;

  const legend: LegendItem[] = [
    ...(group.series.length > 1
      ? group.series.map((series, index) => ({
          label: series.name,
          swatch: group.kind === 'line' ? ('line' as const) : ('block' as const),
          color: colors[index]!,
        }))
      : []),
    ...(group.hasPartialDays
      ? [
          group.kind === 'line'
            ? {
                label: 'Día incompleto (< 90 % de datos)',
                swatch: 'hollow-dot' as const,
                color: 'var(--muted-foreground)',
              }
            : { label: 'Día incompleto (< 90 % de datos)', swatch: 'block' as const, color: colors[0]!, faded: true },
        ]
      : []),
    ...(gaps.length > 0 ? [{ label: 'Sin datos', swatch: 'block' as const, color: 'var(--muted)' }] : []),
  ];

  const chart = (
    <ChartContainer
      config={config}
      // La superficie se enfoca con el teclado (Recharts); shadcn le quita el contorno, así que va en el marco.
      className="aspect-auto h-60 w-full rounded-md has-[.recharts-surface:focus-visible]:ring-2 has-[.recharts-surface:focus-visible]:ring-ring has-[.recharts-surface:focus-visible]:ring-offset-2"
      role="figure"
      aria-label={`${group.title}, ${group.subtitle}${first && last ? `, del ${formatDayShort(first)} al ${formatDayShort(last)}` : ''}. Con el teclado, las flechas recorren los días; la tabla tiene los mismos datos.`}
    >
      <ComposedChart data={rows} margin={{ top: 8, right: 20, bottom: 0, left: 0 }} barGap={2} accessibilityLayer>
        <CartesianGrid vertical={false} />
        {gaps.map((gap) => (
          <ReferenceArea
            key={gap.from}
            x1={gap.from}
            x2={gap.to}
            fill="var(--muted)"
            fillOpacity={1}
            ifOverflow="visible"
            label={<GapLabel days={gap.days} />}
          />
        ))}
        <XAxis
          dataKey="date"
          tickFormatter={formatDayShort}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          // Una semana cabe entera; con más días, Recharts salta marcas pero deja la primera y la última.
          interval={rows.length <= 8 ? 0 : 'preserveStartEnd'}
        />
        <YAxis
          width={48}
          tickLine={false}
          axisLine={false}
          // Marcas redondas calculadas aquí (valueAxis): las sumas parten de cero y una media se ajusta a su rango.
          domain={axis.domain}
          ticks={axis.ticks}
          tickFormatter={(tick: number) => formatNumber(tick, axis.tickDecimals)}
        />
        <ChartTooltip
          cursor={group.kind === 'line' ? { stroke: 'var(--border)' } : { fill: 'var(--muted)', opacity: 0.6 }}
          content={({ active, payload }) => {
            const row = payload?.[0]?.payload as DailyChartRow | undefined;
            return active && row ? <DailyTooltip group={group} row={row} colors={colors} value={value} /> : null;
          }}
        />
        {group.series.map((series, index) =>
          group.kind === 'line' ? (
            <Line
              key={series.key}
              name={series.name}
              dataKey={(row: DailyChartRow) => row.values[index]}
              stroke={colors[index]}
              strokeWidth={2}
              isAnimationActive={!reducedMotion()}
              dot={({ cx, cy, index: day }: { cx?: number; cy?: number; index?: number }) => (
                <PartialDot key={day} cx={cx} cy={cy} row={rows[day ?? 0]} seriesIndex={index} color={colors[index]!} />
              )}
              activeDot={{ r: 6, strokeWidth: 2, stroke: 'var(--background)' }}
            />
          ) : (
            <Bar
              key={series.key}
              name={series.name}
              dataKey={(row: DailyChartRow) => row.values[index]}
              fill={colors[index]}
              radius={[4, 4, 0, 0]}
              maxBarSize={20}
              isAnimationActive={!reducedMotion()}
            >
              {rows.map((row) => (
                <Cell
                  key={row.date}
                  fillOpacity={isPartialDay(row.values[index] ?? null, row.coverages[index] ?? 0) ? 0.35 : 1}
                />
              ))}
            </Bar>
          ),
        )}
      </ComposedChart>
    </ChartContainer>
  );

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Día</TableHead>
          {group.series.map((series) => (
            <TableHead key={series.key} className="text-right">
              {series.name} ({group.unit})
            </TableHead>
          ))}
          <TableHead className="text-right">Datos del día</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.date}>
            <TableCell>{formatDayLong(row.date)}</TableCell>
            {row.values.map((number, index) => (
              <TableCell key={group.series[index]!.key} className="text-right tabular-nums">
                {number === null ? 'sin datos' : formatNumber(number, group.decimals)}
              </TableCell>
            ))}
            <TableCell className="text-right tabular-nums">{formatShare(Math.max(...row.coverages))}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartFrame
      title={group.title}
      subtitle={`${group.subtitle}${group.hasPartialDays ? ' · con días incompletos' : ''}`}
      simulated={simulated}
      kind={group.kind}
      legend={legend}
      chart={chart}
      table={table}
      footnote={group.isOccupancy ? 'Solo horas al día: nunca a qué horas.' : undefined}
    />
  );
}

/** El punto de cada día: lleno si el día está completo, hueco si le faltan datos. */
interface PartialDotProps {
  cx: number | undefined;
  cy: number | undefined;
  row: DailyChartRow | undefined;
  seriesIndex: number;
  color: string;
}

function PartialDot({ cx, cy, row, seriesIndex, color }: PartialDotProps) {
  const number = row?.values[seriesIndex] ?? null;
  if (cx === undefined || cy === undefined || number === null || !row) return null;
  const partial = isPartialDay(number, row.coverages[seriesIndex] ?? 0);
  return (
    <circle
      cx={cx}
      cy={cy}
      r={4.5}
      strokeWidth={2}
      fill={partial ? 'var(--background)' : color}
      stroke={partial ? color : 'var(--background)'}
    />
  );
}

interface DailyTooltipProps {
  group: DailyChartGroup;
  row: DailyChartRow;
  colors: readonly string[];
  value: (number: number | null) => string;
}

function DailyTooltip({ group, row, colors, value }: DailyTooltipProps) {
  const partial = row.values
    .map((number, index) => (isPartialDay(number, row.coverages[index] ?? 0) ? (row.coverages[index] ?? 0) : null))
    .filter((coverage): coverage is number => coverage !== null);
  return (
    <div className="grid min-w-40 gap-1.5 rounded-lg border bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <div className="font-medium first-letter:uppercase">{formatDayLong(row.date)}</div>
      {group.series.map((series, index) => (
        <div key={series.key} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ backgroundColor: colors[index] }}
          />
          <span className="text-muted-foreground">{series.name}</span>
          <span className="ml-auto font-mono font-medium tabular-nums">{value(row.values[index] ?? null)}</span>
        </div>
      ))}
      {partial.length > 0 && (
        <div className="text-warning">Día incompleto: {formatShare(Math.min(...partial))} de los datos</div>
      )}
    </div>
  );
}

/** El rótulo de una franja sin datos, solo si cabe: los días también están en el tooltip y la tabla. */
function GapLabel({ days, viewBox }: { days: number; viewBox?: { x?: number; y?: number; width?: number } }) {
  const { x = 0, y = 0, width = 0 } = viewBox ?? {};
  const text = days === 1 ? 'Sin datos' : `Sin datos · ${days} días`;
  // Unos 6 px por letra a 11 px: si no cabe, se prueba sin los días y, si tampoco, nada.
  const fitting = [text, 'Sin datos'].find((candidate) => candidate.length * 6 + 8 <= width);
  if (!fitting) return null;
  return (
    <text x={x + width / 2} y={y + 14} textAnchor="middle" fontSize={11} fill="var(--muted-foreground)">
      {fitting}
    </text>
  );
}
