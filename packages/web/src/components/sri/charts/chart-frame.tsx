// El marco de cada gráfica (tablero «Gráficas» del lienzo): título, «simulado»
// si lo es, leyenda, y un conmutador entre la gráfica y una tabla con los
// mismos datos. La tabla nunca es opcional: el tooltip no puede ser la única
// vía para leer un valor. La evidencia lo usa compacto (tablero «Evidencia»):
// la cabecera en una línea, con el metadato junto al título, y como card en el
// panel o como figura sin card, separada por filetes, en la página.
import { ChartBarIcon, ChartColumnIcon, ChartLineIcon, TableIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SimulatedBadge } from '../simulated-badge';

export type View = 'chart' | 'table';

export interface LegendItem {
  label: string;
  /**
   * Muestra de la leyenda: un trazo, un bloque, un punto hueco, un trazo
   * discontinuo o una franja (relleno muted con contorno discontinuo de su color).
   */
  swatch: 'line' | 'block' | 'hollow-dot' | 'dashed' | 'band';
  color: string;
  /** Más clara y con contorno, para los días incompletos de columnas. */
  faded?: boolean;
}

interface ChartFrameProps {
  title: string;
  subtitle?: string;
  simulated?: boolean;
  /** Sustituye a «simulado»: la insignia de origen de la evidencia, que también dice «medido». */
  badge?: ReactNode;
  /** El icono del botón «Gráfica». */
  kind: 'line' | 'columns' | 'bars';
  legend?: readonly LegendItem[];
  chart: ReactNode;
  table: ReactNode;
  footnote?: ReactNode;
  /** Cabecera en una línea y conmutador pequeño, como en la evidencia. */
  compact?: boolean;
  /** Compacto: en card (el panel) o como figura sin card (la página). */
  framed?: boolean;
}

function Swatch({ item }: { item: LegendItem }) {
  if (item.swatch === 'dashed') {
    return (
      <span
        aria-hidden="true"
        className="h-0 w-3 shrink-0 border-t border-dashed"
        style={{ borderColor: item.color }}
      />
    );
  }
  if (item.swatch === 'band') {
    return (
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-sm border border-dashed bg-muted"
        style={{ borderColor: item.color }}
      />
    );
  }
  if (item.faded) {
    return (
      <span
        aria-hidden="true"
        className="size-3 shrink-0 rounded-sm border-[1.5px]"
        style={{ borderColor: item.color, backgroundColor: `color-mix(in srgb, ${item.color} 35%, transparent)` }}
      />
    );
  }
  const style = { [item.swatch === 'hollow-dot' ? 'borderColor' : 'backgroundColor']: item.color };
  const shape =
    item.swatch === 'line'
      ? 'h-0.5 w-4 rounded-full'
      : item.swatch === 'block'
        ? 'size-3 rounded-sm'
        : 'size-2.5 rounded-full border-2 bg-background';
  return <span aria-hidden="true" className={`${shape} shrink-0`} style={style} />;
}

function Legend({ items }: { items: readonly LegendItem[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Leyenda">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <Swatch item={item} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function ViewToggle({
  title,
  kind,
  view,
  onChange,
  compact,
}: {
  title: string;
  kind: ChartFrameProps['kind'];
  view: View;
  onChange: (view: View) => void;
  compact: boolean;
}) {
  const ChartIcon = kind === 'line' ? ChartLineIcon : kind === 'bars' ? ChartBarIcon : ChartColumnIcon;
  const item = compact ? 'h-7 min-w-7 px-1.5' : undefined;
  return (
    <ToggleGroup
      aria-label={`Ver ${title} como`}
      variant="outline"
      size="sm"
      spacing={0}
      value={[view]}
      onValueChange={(value: string[]) => {
        const next = value[0];
        if (next === 'chart' || next === 'table') onChange(next);
      }}
    >
      <ToggleGroupItem value="chart" aria-label="Gráfica" title="Gráfica" className={item}>
        <ChartIcon />
      </ToggleGroupItem>
      <ToggleGroupItem value="table" aria-label="Tabla" title="Tabla" className={item}>
        <TableIcon />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}

export function ChartFrame({
  title,
  subtitle,
  simulated = false,
  badge,
  kind,
  legend = [],
  chart,
  table,
  footnote,
  compact = false,
  framed = true,
}: ChartFrameProps) {
  const [view, setView] = useState<View>('chart');
  const origin = badge ?? (simulated ? <SimulatedBadge /> : null);

  if (compact) {
    const figure = (
      <figure className="m-0 flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-2.5">
          <figcaption className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-[590] tracking-[-0.011em]">{title}</span>
            {subtitle && <span className="text-[13px] whitespace-nowrap text-muted-foreground">{subtitle}</span>}
          </figcaption>
          <div className="flex shrink-0 items-center gap-2">
            {origin}
            <ViewToggle title={title} kind={kind} view={view} onChange={setView} compact />
          </div>
        </div>
        {legend.length > 0 && view === 'chart' && <Legend items={legend} />}
        {view === 'chart' ? chart : table}
        {footnote && <div className="text-xs text-muted-foreground">{footnote}</div>}
      </figure>
    );
    return framed ? (
      <Card size="sm" className="min-w-0 px-3.5 py-3">
        {figure}
      </Card>
    ) : (
      figure
    );
  }

  return (
    <Card size="sm" className="min-w-0">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 font-[590] tracking-[-0.011em] group-data-[size=sm]/card:text-[15px]">
          {title}
          {origin}
        </CardTitle>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
        <CardAction>
          <ViewToggle title={title} kind={kind} view={view} onChange={setView} compact={false} />
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1">
        {legend.length > 0 && view === 'chart' && <Legend items={legend} />}
        {view === 'chart' ? chart : table}
      </CardContent>
      {footnote && <CardFooter className="text-xs text-muted-foreground">{footnote}</CardFooter>}
    </Card>
  );
}
