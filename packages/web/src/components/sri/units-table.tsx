// Las unidades evaluadas con regla: buscador, chips de filtro con su cuenta,
// columnas que se ordenan («desconocido» siempre al final) y una fila que abre
// su evidencia. Al filtrar, buscar u ordenar, el chip pulsado rebota y las
// filas vuelven a entrar en cascada. La fila entera responde al ratón; con el
// teclado, el botón de la última columna.
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  CalendarIcon,
  CalendarX2Icon,
  ChevronRightIcon,
  InfoIcon,
  SearchIcon,
  XIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatShare } from '@/format';
import {
  filterUnits,
  sortUnits,
  unitFilterCounts,
  type SortDirection,
  type UnitFilter,
  type UnitRow,
  type UnitSortKey,
} from '@/sections/summary-view';
import { cn } from 'cn';
import { ConfidenceBadge, LevelDots, OriginBadge } from './unit-badges';

const FILTER_LABELS: Record<UnitFilter, string> = {
  all: 'Todas',
  known: 'Con nivel',
  unknown: 'Desconocidas',
  simulated: 'Con datos simulados',
};

/** El título de la card, como los de las demás cards del resumen y las gráficas. */
const TITLE = 'text-[15px] font-[590] tracking-[-0.011em]';

interface Column {
  key: UnitSortKey | null;
  label: string;
  className?: string;
}

const COLUMNS: readonly Column[] = [
  { key: 'service', label: 'Servicio' },
  { key: 'place', label: 'Dónde' },
  { key: null, label: 'Datos' },
  { key: 'level', label: 'Nivel' },
  { key: 'confidence', label: 'Confianza' },
  { key: 'agreement', label: 'Acuerdo', className: 'text-right' },
];

interface UnitsTableProps {
  rows: readonly UnitRow[];
  /** El chip elegido; lo controla el resumen para que «Detalles a tener en cuenta» pueda cambiarlo. */
  filter: UnitFilter;
  onFilterChange: (filter: UnitFilter) => void;
  /** La fila cuya evidencia está abierta. */
  selectedKey: string | undefined;
  onOpen: (row: UnitRow) => void;
  /** Sin unidades en una ventana elegida, vuelve a los últimos 7 días. */
  onResetPeriod?: () => void;
}

export function UnitsTable({ rows, filter, onFilterChange, selectedKey, onOpen, onResetPeriod }: UnitsTableProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: UnitSortKey; direction: SortDirection }>({ key: 'level', direction: 'desc' });
  const counts = useMemo(() => unitFilterCounts(rows), [rows]);
  const visible = useMemo(
    () => sortUnits(filterUnits(rows, filter, query), sort.key, sort.direction),
    [rows, filter, query, sort],
  );
  const services = new Set(rows.map((row) => row.serviceId)).size;

  const toggleSort = (key: UnitSortKey) =>
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'desc' ? 'asc' : 'desc',
    }));

  // Ninguna unidad con regla en la ventana: se dice, en vez de quitar la tabla.
  if (rows.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className={TITLE}>Servicios evaluados con regla</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center">
            <CalendarX2Icon aria-hidden="true" className="size-8 text-muted-foreground" />
            <p className="font-medium">Sin mediciones en este periodo</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Ningún servicio con regla tiene datos en esta ventana: la estimación sale solo de los servicios
              declarados.
            </p>
            {onResetPeriod && (
              <Button variant="outline" size="sm" onClick={onResetPeriod}>
                <CalendarIcon />
                Ver los últimos 7 días
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className={TITLE}>Servicios evaluados con regla</CardTitle>
        <CardDescription>
          {rows.length} unidades en {services} servicios · pulsa una fila para ver su evidencia
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar las unidades">
            {(Object.keys(FILTER_LABELS) as UnitFilter[]).map((key) => (
              <Button
                key={key}
                size="sm"
                variant={filter === key ? 'secondary' : 'outline'}
                aria-pressed={filter === key}
                className={cn(
                  'motion-safe:aria-pressed:animate-chip-pop',
                  // En oscuro, neutro: el primario queda para la acción principal.
                  filter === key &&
                    'bg-primary/10 text-primary hover:bg-primary/15 dark:border-input dark:bg-muted dark:text-foreground dark:hover:bg-muted',
                )}
                onClick={() => onFilterChange(key)}
              >
                {FILTER_LABELS[key]}
                <span
                  className={cn(
                    'rounded-full bg-muted px-1.5 text-xs text-muted-foreground tabular-nums',
                    filter === key && 'dark:bg-input dark:text-foreground',
                  )}
                >
                  {counts[key]}
                </span>
              </Button>
            ))}
          </div>
          <InputGroup className="w-full sm:w-72">
            <InputGroupAddon>
              <SearchIcon aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              // Texto y no «search»: el navegador pondría su propia equis junto a la nuestra.
              type="text"
              inputMode="search"
              enterKeyHint="search"
              aria-label="Buscar servicio, zona o dominio"
              placeholder="Buscar servicio, zona o dominio…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Borrar la búsqueda" onClick={() => setQuery('')}>
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>

        {visible.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-10 text-center">
            <p className="font-medium">Ninguna unidad coincide</p>
            <p className="text-sm text-muted-foreground">Prueba con otro filtro o borra la búsqueda.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                onFilterChange('all');
                setQuery('');
              }}
            >
              <XIcon />
              Borrar filtros
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {COLUMNS.map((column) => (
                  <TableHead
                    key={column.label}
                    className={column.className}
                    aria-sort={
                      column.key === null || sort.key !== column.key
                        ? undefined
                        : sort.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                    }
                  >
                    {column.key === null ? (
                      column.label
                    ) : (
                      <SortButton
                        label={column.label}
                        active={sort.key === column.key}
                        direction={sort.direction}
                        onClick={() => toggleSort(column.key!)}
                      />
                    )}
                  </TableHead>
                ))}
                <TableHead>
                  <span className="sr-only">Evidencia</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            {/* Otra clave al cambiar el filtro, la búsqueda o el orden: las filas vuelven a entrar en cascada. */}
            <TableBody key={`${filter}|${query}|${sort.key}|${sort.direction}`}>
              {visible.map((row, index) => (
                <TableRow
                  key={row.key}
                  data-state={row.key === selectedKey ? 'selected' : undefined}
                  className="animate-row-in cursor-pointer motion-reduce:animate-none"
                  style={{ animationDelay: `${Math.min(index, 6) * 25}ms` }}
                  onClick={() => onOpen(row)}
                >
                  {/* Los nombres oficiales son largos: aquí sí se parten en líneas, para que se vean el nivel y la confianza. */}
                  <TableCell className="min-w-56 whitespace-normal">
                    <div className="flex min-w-0 flex-col">
                      <span className="font-medium">{row.serviceName}</span>
                      <span className="text-xs text-muted-foreground">
                        {row.serviceId} · {row.domainName}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="min-w-36 whitespace-normal" title={row.unitId}>
                    {row.place.label}
                  </TableCell>
                  <TableCell>
                    <OriginBadge origin={row.dataOrigin} />
                  </TableCell>
                  <TableCell>
                    <LevelDots level={row.level} maxLevel={row.maxLevel} />
                  </TableCell>
                  {/* Una unidad desconocida no tiene confianza ni acuerdo que leer. */}
                  <TableCell>
                    {row.level === null ? <NoValue /> : <ConfidenceBadge confidence={row.confidence} />}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {row.level === null ? <NoValue /> : formatShare(row.agreement)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Ver la evidencia de ${row.serviceId} en ${row.place.label}`}
                      onClick={(event) => {
                        // La fila también abre: que no se abra dos veces.
                        event.stopPropagation();
                        onOpen(row);
                      }}
                    >
                      <ChevronRightIcon />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <p aria-live="polite">
            {visible.length === rows.length
              ? `Mostrando las ${rows.length} unidades`
              : `Mostrando ${visible.length} de ${rows.length} unidades`}
          </p>
          <p className="flex items-center gap-1.5">
            <InfoIcon aria-hidden="true" className="size-3.5 shrink-0" />
            «Desconocido» queda fuera del cálculo: no cuenta como 0.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function NoValue() {
  return (
    <>
      <span aria-hidden="true" className="text-muted-foreground">
        —
      </span>
      <span className="sr-only">sin valor</span>
    </>
  );
}

function SortButton({
  label,
  active,
  direction,
  onClick,
}: {
  label: string;
  active: boolean;
  direction: SortDirection;
  onClick: () => void;
}) {
  const Icon = !active ? ArrowUpDownIcon : direction === 'asc' ? ArrowUpIcon : ArrowDownIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        '-mx-1 inline-flex items-center gap-1 rounded-sm px-1 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      {label}
      <Icon aria-hidden="true" className="size-3.5" />
    </button>
  );
}
