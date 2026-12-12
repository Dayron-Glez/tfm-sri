// Gráfica por días de la evidencia (D-96), sobre el Chart de shadcn y
// Recharts: línea para las medias, que se dibuja al entrar, y columnas para las
// sumas del día. Un día con menos de la mitad de los datos es un hueco; uno
// incompleto (< 90 %) lleva el punto hueco o la columna clara y lo dice el
// tooltip; los días sin datos de ninguna serie se sombrean con «Sin datos», y
// en columnas, la serie que falta un día deja su sitio marcado. Con el
// teclado, la gráfica se enfoca y las flechas mueven el tooltip de día en día.
import type { DataOriginView } from '@sri/shared/api';
import { ShieldCheckIcon } from 'lucide-react';
import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceArea,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts';
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDayLong, formatDayShort, formatNumber, formatShare, isSimulated } from '@/format';
import { OriginBadge } from '../unit-badges';
import { ChartFrame, type LegendItem } from './chart-frame';
import {
  coverageText,
  dailyChartRows,
  isPartialDay,
  missingRanges,
  seriesGaps,
  seriesHeading,
  valueAxis,
  type DailyChartGroup,
  type DailyChartRow,
} from './daily-chart-view';

/** Colores de las series, en orden fijo y nunca repetidos (D-98); en claro, oscurecidos hasta 3:1. */
const SERIES_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)'];

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

interface DailyChartProps {
  group: DailyChartGroup;
  /** Con la base de simulación, todo es simulado. */
  databaseIsSimulation: boolean;
  /** El origen de la unidad: si es mixto, cada gráfica dice si la suya es medida o simulada. */
  unitOrigin?: DataOriginView;
  /** En card (el panel) o como figura sin card (la página). */
  framed?: boolean;
}

export function DailyChart({ group, databaseIsSimulation, unitOrigin, framed = true }: DailyChartProps) {
  const rows = useMemo(() => dailyChartRows(group.series.map((series) => series.source)), [group]);
  const gaps = missingRanges(rows);
  const seriesMissing = group.kind === 'columns' ? seriesGaps(rows) : [];
  const axis = useMemo(() => valueAxis(rows, group.kind, group.hoursOfDay), [rows, group]);
  const simulated = group.series.some((series) => isSimulated(databaseIsSimulation, series.source.origin));
  const colors = group.series.map((_, index) => SERIES_COLORS[index] ?? 'var(--series-5)');
  const config: ChartConfig = Object.fromEntries(
    group.series.map((series, index) => [series.key, { label: series.name, color: colors[index] }]),
  );
  const value = (number: number | null) =>
    number === null ? 'sin datos' : `${formatNumber(number, group.decimals)} ${group.unit}`;
  const first = rows[0]?.date;
  const last = rows.at(-1)?.date;
  const animate = !reducedMotion();

  const legend: LegendItem[] = [
    ...(group.series.length > 1
      ? group.series.map((series, index) => ({
          label: series.name,
          swatch: group.kind === 'line' ? ('line' as const) : ('block' as const),
          color: colors[index]!,
        }))
      : []),
    ...(gaps.length > 0 ? [{ label: 'Sin datos', swatch: 'band' as const, color: 'var(--muted-foreground)' }] : []),
    ...(group.hasPartialDays
      ? [
          group.kind === 'line'
            ? {
                label: 'Día incompleto (menos del 90 % de los datos)',
                swatch: 'hollow-dot' as const,
                color: 'var(--muted-foreground)',
              }
            : {
                label: 'Día incompleto (menos del 90 % de los datos)',
                swatch: 'block' as const,
                color: colors[0]!,
                faded: true,
              },
        ]
      : []),
    ...(seriesMissing.length > 0
      ? [{ label: 'Sin datos de esa serie', swatch: 'dashed' as const, color: 'var(--muted-foreground)' }]
      : []),
  ];

  const chart = (
    <ChartContainer
      config={config}
      // La superficie se enfoca con el teclado (Recharts); shadcn le quita el contorno, así que va en el marco.
      className="aspect-auto h-56 w-full rounded-md has-[.recharts-surface:focus-visible]:ring-2 has-[.recharts-surface:focus-visible]:ring-ring has-[.recharts-surface:focus-visible]:ring-offset-2 has-[.recharts-surface:focus-visible]:ring-offset-card"
      // Va dentro del <figure> de ChartFrame, que ya la nombra con su título: aquí, solo un grupo con cómo recorrerla.
      role="group"
      aria-label={`Gráfica${first && last ? ` del ${formatDayShort(first)} al ${formatDayShort(last)}` : ''}. Con el teclado, las flechas recorren los días; la tabla tiene los mismos datos.`}
    >
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} barGap={2} accessibilityLayer>
        <CartesianGrid vertical={false} />
        {gaps.map((gap) => (
          <ReferenceArea
            key={gap.from}
            x1={gap.from}
            x2={gap.to}
            fill="var(--muted)"
            fillOpacity={1}
            // El relleno apenas se separa del fondo: el contorno discontinuo es lo que marca la franja.
            stroke="var(--muted-foreground)"
            strokeDasharray="3 3"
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
          width={44}
          tickLine={false}
          axisLine={false}
          // Marcas redondas calculadas aquí (valueAxis): las horas van de 0 a 24, las sumas parten de cero
          // y una media se ajusta a su rango.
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
              isAnimationActive={animate}
              animationDuration={800}
              dot={({ cx, cy, index: day }: { cx?: number; cy?: number; index?: number }) => (
                <PartialDot key={day} cx={cx} cy={cy} row={rows[day ?? 0]} seriesIndex={index} color={colors[index]!} />
              )}
              activeDot={{ r: 6, strokeWidth: 2, stroke: 'var(--background)' }}
            />
          ) : (
            <Bar
              key={series.key}
              name={series.name}
              // Un hueco de una serie con otra que sí tiene datos va como 0, para dibujar su marca en la base.
              dataKey={(row: DailyChartRow) =>
                row.values[index] ?? (row.values.some((other) => other !== null) ? 0 : null)
              }
              fill={colors[index]}
              maxBarSize={20}
              isAnimationActive={animate}
              // `index` cuenta solo las columnas dibujadas: tras un día sin datos, apuntaría al día anterior.
              shape={(props: BarShapeProps) => (
                <DailyBar {...props} row={rows[props.originalDataIndex]} seriesIndex={index} />
              )}
            />
          ),
        )}
      </ComposedChart>
    </ChartContainer>
  );

  const table = (
    // Celdas con px-3: con tres series, el px-4 de las tablas desbordaba la evidencia a 1280 px (D-119).
    <Table label={`Tabla de ${group.title}`}>
      <TableHeader>
        <TableRow>
          <TableHead className="px-3">Día</TableHead>
          {group.series.map((series) => {
            const heading = seriesHeading(series.name);
            const fullName = `${series.name} (${group.unit})`;
            return (
              // En una línea, el nombre entero ensancharía la columna hasta sacar el scroll horizontal.
              <TableHead key={series.key} className="px-3 text-right whitespace-normal" title={fullName}>
                <span className="sr-only">{fullName}</span>
                <span aria-hidden="true" className="flex flex-col items-end py-1.5 leading-tight">
                  <span>{heading.installation}</span>
                  <span className="text-xs font-normal text-muted-foreground">
                    {heading.place ? `${heading.place} (${group.unit})` : `(${group.unit})`}
                  </span>
                </span>
              </TableHead>
            );
          })}
          <TableHead className="px-3 text-right">
            Datos del día
            {group.series.length > 1 && <span className="sr-only">, de cada serie en el orden de las columnas</span>}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow
            key={row.date}
            className="animate-row-in motion-reduce:animate-none"
            style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
          >
            <TableCell className="px-3">{formatDayLong(row.date)}</TableCell>
            {row.values.map((number, seriesIndex) => (
              <TableCell key={group.series[seriesIndex]!.key} className="px-3 text-right tabular-nums">
                {number === null ? 'sin datos' : formatNumber(number, group.decimals)}
              </TableCell>
            ))}
            <TableCell className="px-3 text-right tabular-nums">{coverageText(row)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  const badge = simulated ? (
    <OriginBadge origin="simulated" size="md" />
  ) : unitOrigin === 'mixed' ? (
    <OriginBadge origin="measured" size="md" />
  ) : undefined;

  return (
    <ChartFrame
      compact
      framed={framed}
      title={group.title}
      subtitle={group.meta}
      badge={badge}
      kind={group.kind}
      legend={legend}
      chart={chart}
      table={table}
      footnote={
        group.isOccupancy ? (
          <span className="flex items-center gap-1.5">
            <ShieldCheckIcon aria-hidden="true" className="size-3.5 shrink-0" />
            Horas al día: nunca a qué horas hubo alguien.
          </span>
        ) : undefined
      }
    />
  );
}

/** Una columna: clara si el día está incompleto; la marca discontinua si a esa serie le falta el día. */
function DailyBar({
  row,
  seriesIndex,
  x,
  y,
  width,
  height,
  fill,
}: BarShapeProps & { row: DailyChartRow | undefined; seriesIndex: number }) {
  const number = row?.values[seriesIndex] ?? null;
  if (number === null) {
    return (
      <rect
        x={x}
        y={y - 2}
        width={width}
        height={2}
        fill="none"
        stroke="var(--muted-foreground)"
        strokeDasharray="2 2"
      />
    );
  }
  return (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={height}
      fill={fill}
      radius={[4, 4, 0, 0]}
      // Un día incompleto va claro, con el contorno en su color para que se siga viendo.
      {...(isPartialDay(number, row?.coverages[seriesIndex] ?? 0)
        ? { fillOpacity: 0.35, stroke: fill, strokeWidth: 1.5 }
        : { fillOpacity: 1 })}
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
    <div className="grid min-w-40 gap-1.5 rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-xl">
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
