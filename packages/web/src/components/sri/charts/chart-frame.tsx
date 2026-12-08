// El marco de cada gráfica (tablero «Gráficas» del lienzo): título, «simulado»
// si lo es, leyenda, y un conmutador entre la gráfica y una tabla con los
// mismos datos. La tabla nunca es opcional: el tooltip no puede ser la única
// vía para leer un valor.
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

type View = 'chart' | 'table';

export interface LegendItem {
  label: string;
  /** Muestra de la leyenda: un trazo, un bloque o un punto hueco, con su color. */
  swatch: 'line' | 'block' | 'hollow-dot';
  color: string;
  /** Más clara, para los días incompletos de columnas. */
  faded?: boolean;
}

interface ChartFrameProps {
  title: string;
  subtitle?: string;
  simulated?: boolean;
  /** El icono del botón «Gráfica». */
  kind: 'line' | 'columns' | 'bars';
  legend?: readonly LegendItem[];
  chart: ReactNode;
  table: ReactNode;
  footnote?: ReactNode;
}

function Swatch({ item }: { item: LegendItem }) {
  const style = { [item.swatch === 'hollow-dot' ? 'borderColor' : 'backgroundColor']: item.color };
  const shape =
    item.swatch === 'line'
      ? 'h-0.5 w-4 rounded-full'
      : item.swatch === 'block'
        ? 'size-3 rounded-sm'
        : 'size-2.5 rounded-full border-2 bg-background';
  return <span aria-hidden="true" className={`${shape} shrink-0 ${item.faded ? 'opacity-35' : ''}`} style={style} />;
}

export function ChartFrame({
  title,
  subtitle,
  simulated = false,
  kind,
  legend = [],
  chart,
  table,
  footnote,
}: ChartFrameProps) {
  const [view, setView] = useState<View>('chart');
  const ChartIcon = kind === 'line' ? ChartLineIcon : kind === 'bars' ? ChartBarIcon : ChartColumnIcon;
  return (
    <Card size="sm" className="min-w-0">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 font-[590] tracking-[-0.011em] group-data-[size=sm]/card:text-[15px]">
          {title}
          {simulated && <SimulatedBadge />}
        </CardTitle>
        {subtitle && <CardDescription>{subtitle}</CardDescription>}
        <CardAction>
          <ToggleGroup
            aria-label={`Ver ${title} como`}
            variant="outline"
            size="sm"
            spacing={0}
            value={[view]}
            onValueChange={(value: string[]) => {
              const next = value[0];
              if (next === 'chart' || next === 'table') setView(next);
            }}
          >
            <ToggleGroupItem value="chart" aria-label="Gráfica">
              <ChartIcon />
            </ToggleGroupItem>
            <ToggleGroupItem value="table" aria-label="Tabla">
              <TableIcon />
            </ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1">
        {legend.length > 0 && view === 'chart' && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Leyenda">
            {legend.map((item) => (
              <li key={item.label} className="flex items-center gap-1.5">
                <Swatch item={item} />
                {item.label}
              </li>
            ))}
          </ul>
        )}
        {view === 'chart' ? chart : table}
      </CardContent>
      {footnote && <CardFooter className="text-xs text-muted-foreground">{footnote}</CardFooter>}
    </Card>
  );
}
