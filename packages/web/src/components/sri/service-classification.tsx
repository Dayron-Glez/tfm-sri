// «Clasificación de los 54 servicios» (tablero «SecEdificio» del lienzo): un
// mosaico por dominio donde el estado lo dice el tipo de relleno de un solo
// azul, igual en claro y en oscuro, o la misma clasificación en una tabla.
// Solo las casillas con regla son enlaces a su evidencia en Servicios.
import type { BuildingDetail } from '@sri/shared/api';
import { LayoutDashboardIcon, Table2Icon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card';
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { APPLICABILITY_LABELS } from '@/format';
import {
  TILE_MARK_LEGEND,
  classificationList,
  classificationRows,
  declaredLevelNote,
  domainCount,
  domainDescription,
  rulesApplying,
  stateCounts,
  tileDescription,
  tileMarks,
  tileNotes,
  type ApplicabilityState,
  type InstallationOrigin,
  type ServiceTile,
  type StateFilter,
} from '@/sections/building-view';
import { cn } from 'cn';
import { domainIcon } from './building-icons';
import { CARD_TITLE, CardHeading } from './card-heading';
import { FilterChip } from './filter-chip';
import { OriginMark } from './origin-mark';

/**
 * El relleno de cada estado, de más evidencia a menos: sólido, tinte del 55 %,
 * rayado con contorno, contorno, contorno discontinuo, gris y tachado. Los
 * pares de contraste están en theme-contrast.test.ts.
 */
const STATE_FILL: Record<ApplicabilityState, string> = {
  rule: 'bg-cls text-cls-foreground',
  declarative: 'bg-[color-mix(in_srgb,var(--cls)_55%,var(--card))] text-foreground',
  partial: 'bg-stripes-cls text-foreground shadow-[inset_0_0_0_1.5px_var(--cls)]',
  inferable_no_rule: 'text-foreground shadow-[inset_0_0_0_1.5px_var(--cls)]',
  missing_data: 'text-foreground outline-[1.5px] -outline-offset-[1.5px] outline-cls outline-dashed',
  absent_scored_zero: 'bg-muted text-foreground shadow-[inset_0_0_0_1px_var(--muted-foreground)]',
  not_present: 'bg-muted text-muted-foreground',
  // El filo en input, a 3:1 sobre la tarjeta: en border (#2e3036 en oscuro) la casilla desaparecía. Sin relleno y
  // tachada, no se confunde con «ausente» ni con «no presente», que van sobre muted.
  not_applicable:
    'text-muted-foreground line-through decoration-muted-foreground/60 shadow-[inset_0_0_0_1px_var(--input)]',
};

/** Lo que no coincide con el chip: sin relleno, con borde fino y el texto en gris, que sigue pasando AA. */
const DIMMED_TILE = 'bg-transparent text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]';

/** La muestra de un estado en miniatura, para los chips y la tabla. */
function StateKey({ state }: { state: ApplicabilityState }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block h-2.5 w-3.5 shrink-0 rounded-[2px]',
        STATE_FILL[state],
        // En miniatura el gris no se vería sobre el chip: lleva su borde.
        state === 'not_present' && 'shadow-[inset_0_0_0_1px_var(--muted-foreground)]',
        state === 'missing_data' && 'outline-1 -outline-offset-1',
      )}
    />
  );
}

interface ServiceClassificationProps {
  detail: BuildingDetail;
  /** El origen de cada instalación: las que están sin datos dejan a sus reglas sin datos. */
  origins: ReadonlyMap<string, InstallationOrigin>;
  simulation: boolean;
  /** El enlace a la evidencia de un servicio, en la página de Servicios. */
  serviceHref: (serviceId: string) => string;
}

export function ServiceClassification({ detail, origins, simulation, serviceHref }: ServiceClassificationProps) {
  const [view, setView] = useState<'tiles' | 'table'>('tiles');
  const [filter, setFilter] = useState<StateFilter>('all');
  // Cuántas veces se ha cambiado de chip: la primera entrada es en cascada; después, un rebote.
  const [picks, setPicks] = useState(0);
  const rows = useMemo(() => classificationRows(detail, origins, simulation), [detail, origins, simulation]);
  const counts = stateCounts(detail.services);
  const marks = tileMarks(rows);
  const { applying, total } = rulesApplying(detail);
  const list = classificationList(detail, filter);
  const pick = (next: StateFilter) => {
    setFilter(next);
    setPicks((count) => count + 1);
  };

  return (
    <Card>
      <Tabs
        value={view}
        onValueChange={(value) => setView(value === 'table' ? 'table' : 'tiles')}
        className="gap-(--card-spacing)"
      >
        <CardHeader className="items-center">
          <CardHeading
            title={
              <h2 id="building-services" className={CARD_TITLE}>
                Clasificación de los {detail.services.length} servicios
              </h2>
            }
            meta={`${applying} de ${total} reglas aplican aquí`}
          />
          <CardAction className="row-span-1">
            <TabsList size="sm" aria-label="Ver los servicios como">
              <TabsTrigger value="tiles">
                <LayoutDashboardIcon aria-hidden="true" />
                Mosaico
              </TabsTrigger>
              <TabsTrigger value="table">
                <Table2Icon aria-hidden="true" />
                Tabla
              </TabsTrigger>
            </TabsList>
          </CardAction>
        </CardHeader>
        <CardContent className="gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Resaltar un estado">
              <FilterChip pressed={filter === 'all'} onClick={() => pick('all')}>
                Todos
              </FilterChip>
              {counts.map(([state, count]) => (
                <FilterChip
                  key={state}
                  pressed={filter === state}
                  count={count}
                  onClick={() => pick(filter === state ? 'all' : state)}
                >
                  <StateKey state={state} />
                  {APPLICABILITY_LABELS[state]}
                </FilterChip>
              ))}
            </div>
            {view === 'tiles' && marks.length > 0 && (
              <ul
                className="ml-auto flex flex-wrap gap-3 text-xs text-muted-foreground"
                aria-label="Leyenda de las marcas"
              >
                {marks.map((mark) => (
                  <li key={mark} className="flex items-center gap-1.5">
                    <OriginMark kind={mark} />
                    {TILE_MARK_LEGEND[mark]}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <TabsContent value="tiles">
            {/* Otra clave al cambiar de chip: las casillas que coinciden vuelven a entrar. */}
            <div key={filter} className="flex flex-col divide-y">
              {rows.map((row, rowIndex) => {
                const Icon = domainIcon(row.id);
                return (
                  <div
                    key={row.id}
                    className="grid gap-x-4 gap-y-2 py-2.5 sm:grid-cols-[210px_minmax(0,1fr)] sm:items-start"
                  >
                    <div className="flex min-h-9 items-center gap-2.5">
                      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="text-[13px] font-[510]">{row.name}</span>
                      <span className="ml-auto shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                        {domainCount(row, filter)}
                      </span>
                    </div>
                    <ul className="flex flex-wrap gap-1.5" aria-label={domainDescription(row)}>
                      {row.tiles.map((tile, column) => (
                        <li key={tile.service.serviceId}>
                          <Tile
                            tile={tile}
                            dimmed={filter !== 'all' && tile.service.state !== filter}
                            // La primera vez, en cascada por fila y columna; al cambiar de chip, solo por columna.
                            delay={picks === 0 ? rowIndex * 35 + column * 14 : column * 14}
                            entrance={picks === 0 ? 'animate-tile-in' : 'animate-chip-pop'}
                            href={serviceHref(tile.service.serviceId)}
                          />
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </TabsContent>
          <TabsContent value="table">
            <div
              className="@container/clasificacion max-h-130 overflow-auto rounded-md border focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              role="region"
              aria-label={`Tabla de los ${detail.services.length} servicios`}
            >
              {/* Sin el contenedor de Table: la cabecera fija necesita esta región como scroll. */}
              <table className="w-full caption-bottom text-sm">
                <TableHeader className="sticky top-0 z-10 bg-card">
                  <TableRow>
                    {/* Por debajo de 48 rem de tabla (móvil, o tableta con la barra lateral), el dominio va bajo el nombre: con su
                        columna, el servicio quedaba en 160 px. */}
                    <TableHead className="@max-3xl/clasificacion:w-3/5">Servicio</TableHead>
                    <TableHead className="hidden @3xl/clasificacion:table-cell">Dominio</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody key={filter}>
                  {list.map(({ service, domain }, index) => (
                    <TableRow
                      key={service.serviceId}
                      className="animate-row-in motion-reduce:animate-none"
                      style={{ animationDelay: `${Math.min(index, 8) * 20}ms` }}
                    >
                      <TableCell className="whitespace-normal">
                        {/* Los nombres oficiales llegan a 200 caracteres: en dos columnas, a tres líneas y entero en el title (D-123). */}
                        <span
                          className="@max-3xl/clasificacion:line-clamp-3"
                          title={`${service.serviceId} · ${service.name}`}
                        >
                          <span className="font-mono text-[13px] font-[590]">{service.serviceId}</span> · {service.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted-foreground @3xl/clasificacion:hidden">
                          {domain}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground @3xl/clasificacion:table-cell">
                        {domain}
                      </TableCell>
                      <TableCell className="whitespace-normal @3xl/clasificacion:whitespace-nowrap">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] @3xl/clasificacion:inline-flex @3xl/clasificacion:flex-nowrap">
                          {/* La muestra no se separa de su estado. En dos columnas la nota va en su línea, bajo la etiqueta. */}
                          <span className="flex items-center gap-2">
                            <StateKey state={service.state} />
                            {APPLICABILITY_LABELS[service.state]}
                          </span>
                          {declaredLevelNote(service) && (
                            <span className="text-muted-foreground @max-3xl/clasificacion:basis-full @max-3xl/clasificacion:pl-5.5">
                              <span className="@max-3xl/clasificacion:hidden">· </span>
                              {declaredLevelNote(service)}
                            </span>
                          )}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </table>
            </div>
            <p className="pt-3 text-xs text-muted-foreground">
              {list.length} de {detail.services.length} servicios
            </p>
          </TabsContent>
        </CardContent>
      </Tabs>
    </Card>
  );
}

interface TileProps {
  tile: ServiceTile;
  dimmed: boolean;
  delay: number;
  entrance: 'animate-tile-in' | 'animate-chip-pop';
  href: string;
}

function Tile({ tile, dimmed, delay, entrance, href }: TileProps) {
  const { serviceId, name, state } = tile.service;
  const className = cn(
    'relative grid h-9 w-18 place-items-center rounded-sm font-mono text-[11.5px] font-[510] tracking-[-0.01em] focus-visible:outline-hidden transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card motion-reduce:animate-none',
    dimmed ? DIMMED_TILE : STATE_FILL[state],
    // Lo atenuado no rebota: solo entra lo que coincide.
    !dimmed && entrance,
    tile.link && 'hover:ring-2 hover:ring-foreground hover:ring-offset-2 hover:ring-offset-card',
  );
  const style = dimmed ? undefined : { animationDelay: `${delay}ms` };
  const content = (
    <>
      {serviceId}
      {tile.mark && (
        // Sobre un disco del color de la card: sobre el azul sólido de «con regla», el matraz no se vería.
        <span
          aria-hidden="true"
          className="absolute top-0.5 right-0.5 grid size-3.5 place-items-center rounded-full bg-card"
        >
          <OriginMark kind={tile.mark} className="size-2.5" />
        </span>
      )}
    </>
  );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          tile.link ? (
            <a href={href} aria-label={tileDescription(tile)} className={className} style={style} />
          ) : (
            // No es interactiva: una imagen con nombre, fuera del orden de tabulación. La Tabla da lo mismo.
            <span role="img" aria-label={tileDescription(tile)} className={className} style={style} />
          )
        }
      >
        {content}
      </TooltipTrigger>
      <TooltipContent>
        <span>
          <b className="font-[590]">
            {serviceId} · {APPLICABILITY_LABELS[state]}
          </b>
          <br />
          {name}
          {tileNotes(tile).map((note) => ` · ${note}`)}
          {tile.link && '. Abrir en Servicios'}
        </span>
      </TooltipContent>
    </Tooltip>
  );
}
