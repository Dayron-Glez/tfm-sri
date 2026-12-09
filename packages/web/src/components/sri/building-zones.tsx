// «Zonas e instalaciones» (tablero «SecEdificio» del lienzo): una tarjeta por
// zona con sus instalaciones, su origen y las reglas que se evalúan en ella, o
// la misma información en una tabla. Los chips de origen atenúan lo que no
// coincide; las filas que sí, vuelven a entrar.
import type { BuildingDetail } from '@sri/shared/api';
import { LayoutDashboardIcon, Table2Icon } from 'lucide-react';
import { useState } from 'react';
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  INSTALLATION_ORIGINS,
  INSTALLATION_ORIGIN_LABELS,
  installationMeasures,
  originCounts,
  shortZoneNames,
  zoneContents,
  type InstallationOrigin,
  type ZoneCard,
} from '@/sections/building-view';
import { WHOLE_BUILDING_ID } from '@/sections/places';
import { INSTALLATION_TYPE_LABELS } from '@/format';
import { cn } from 'cn';
import { INSTALLATION_ICONS, ORIGIN_ICONS, ZONE_ICONS } from './building-icons';
import { CARD_TITLE, CardHeading } from './card-heading';
import { FilterChip } from './filter-chip';
import { InstallationOriginBadge } from './installation-origin-badge';
import { ServiceTag } from './service-tag';

type OriginFilter = InstallationOrigin | 'all';

/**
 * Lo que no coincide con el chip, atenuado sin bajar de AA (como las casillas
 * de la clasificación): el texto en muted-foreground y la insignia en neutro.
 */
const DIM = 'text-muted-foreground';

interface BuildingZonesProps {
  detail: BuildingDetail;
  origins: ReadonlyMap<string, InstallationOrigin>;
  cards: readonly ZoneCard[];
  /** El enlace a la evidencia de un servicio, en la página de Servicios. */
  serviceHref: (serviceId: string) => string;
}

export function BuildingZones({ detail, origins, cards, serviceHref }: BuildingZonesProps) {
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const [filter, setFilter] = useState<OriginFilter>('all');
  const counts = originCounts(origins);
  const total = detail.installations.length;
  const matches = (origin: InstallationOrigin) => filter === 'all' || origin === filter;

  return (
    <Card>
      <Tabs
        value={view}
        onValueChange={(value) => setView(value === 'table' ? 'table' : 'cards')}
        className="gap-(--card-spacing)"
      >
        <CardHeader className="items-center">
          <CardHeading
            title={
              <h2 id="building-zones" className={CARD_TITLE}>
                Zonas e instalaciones
              </h2>
            }
            meta={`${detail.zones.length} zonas · ${total} instalaciones`}
          />
          <CardAction className="row-span-1">
            <TabsList size="sm" aria-label="Ver las zonas como">
              <TabsTrigger value="cards">
                <LayoutDashboardIcon aria-hidden="true" />
                Zonas
              </TabsTrigger>
              <TabsTrigger value="table">
                <Table2Icon aria-hidden="true" />
                Tabla
              </TabsTrigger>
            </TabsList>
          </CardAction>
        </CardHeader>
        <CardContent className="gap-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Resaltar un origen">
            <FilterChip pressed={filter === 'all'} count={total} onClick={() => setFilter('all')}>
              Todas
            </FilterChip>
            {INSTALLATION_ORIGINS.filter((origin) => counts[origin] > 0).map((origin) => {
              const Icon = ORIGIN_ICONS[origin];
              return (
                <FilterChip
                  key={origin}
                  pressed={filter === origin}
                  count={counts[origin]}
                  onClick={() => setFilter(filter === origin ? 'all' : origin)}
                >
                  <Icon aria-hidden="true" />
                  {INSTALLATION_ORIGIN_LABELS[origin]}
                </FilterChip>
              );
            })}
          </div>

          <TabsContent value="cards">
            {/* Contenedor: la tarjeta ancha ocupa dos columnas solo si la rejilla las tiene (2 × 300 + 12 px). */}
            <div className="@container grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-3">
              {cards.map((card, index) => (
                <ZoneArticle
                  key={card.id}
                  card={card}
                  index={index}
                  filter={filter}
                  matches={matches}
                  serviceHref={serviceHref}
                />
              ))}
            </div>
          </TabsContent>
          <TabsContent value="table">
            <InstallationsTable detail={detail} origins={origins} filter={filter} matches={matches} />
          </TabsContent>
        </CardContent>
      </Tabs>
    </Card>
  );
}

interface ZoneArticleProps {
  card: ZoneCard;
  index: number;
  filter: OriginFilter;
  matches: (origin: InstallationOrigin) => boolean;
  serviceHref: (serviceId: string) => string;
}

function ZoneArticle({ card, index, filter, matches, serviceHref }: ZoneArticleProps) {
  const Icon = ZONE_ICONS[card.icon];
  // Una zona sin nada del origen elegido se atenúa entera, no fila a fila.
  const noMatch = filter !== 'all' && !card.rows.some((row) => matches(row.origin));
  return (
    <article
      aria-label={`${card.name}${card.floor ? `, ${card.floor}` : ''}: ${zoneContents(card)}`}
      className={cn(
        'flex animate-row-in flex-col overflow-hidden rounded-lg border bg-card transition-colors duration-200 motion-reduce:animate-none',
        card.wide && '@min-[612px]:col-span-2',
        noMatch && DIM,
      )}
      style={{ animationDelay: `${Math.min(index, 6) * 30}ms`, animationFillMode: 'backwards' }}
    >
      <div className="flex items-center gap-2.5 px-3.5 py-3">
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <CardHeading
          title={<h3 className="text-sm font-[590] tracking-[-0.011em]">{card.name}</h3>}
          meta={card.floor}
        />
      </div>
      <ul
        className={cn(
          'flex flex-1 flex-col border-t [&>li+li]:border-t [&>li+li]:border-border/70',
          card.wide &&
            '@min-[612px]:grid @min-[612px]:grid-cols-2 @min-[612px]:content-start @min-[612px]:[&>li+li]:border-t-0 @min-[612px]:[&>li:nth-child(even)]:border-l @min-[612px]:[&>li:nth-child(n+3)]:border-t',
        )}
      >
        {card.rows.length === 0 && (
          <li className="px-3.5 py-2.5 text-xs text-muted-foreground">Sin instalaciones en esta zona.</li>
        )}
        {card.rows.map((row, rowIndex) => {
          const TypeIcon = INSTALLATION_ICONS[row.installation.type];
          const dim = noMatch || !matches(row.origin);
          return (
            <li
              // Otra clave al cambiar el chip: las filas que coinciden vuelven a entrar.
              key={`${filter}|${row.installation.id}`}
              title={row.installation.id}
              className={cn(
                'grid grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-3 border-border/70 px-3.5 py-2.5 transition-colors duration-200',
                dim ? DIM : 'animate-row-in motion-reduce:animate-none',
              )}
              style={dim ? undefined : { animationDelay: `${Math.min(rowIndex, 6) * 25}ms` }}
            >
              <TypeIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-[13px] leading-tight font-[510]">{row.label}</p>
                <p className="mt-px text-xs leading-snug text-muted-foreground">{row.detail}</p>
              </div>
              <InstallationOriginBadge origin={row.origin} dimmed={dim} />
            </li>
          );
        })}
      </ul>
      <div className="flex min-h-10.25 flex-wrap items-center gap-1.5 border-t px-3.5 py-2 text-xs text-muted-foreground">
        {card.rules.length === 0 ? (
          'Sin reglas en esta zona'
        ) : (
          <>
            <span>Reglas</span>
            {card.rules.map((serviceId) => (
              <ServiceTag
                key={serviceId}
                render={<a href={serviceHref(serviceId)} aria-label={`Ver ${serviceId} en Servicios`} />}
              >
                {serviceId}
              </ServiceTag>
            ))}
          </>
        )}
      </div>
    </article>
  );
}

interface InstallationsTableProps {
  detail: BuildingDetail;
  origins: ReadonlyMap<string, InstallationOrigin>;
  filter: OriginFilter;
  matches: (origin: InstallationOrigin) => boolean;
}

function InstallationsTable({ detail, origins, filter, matches }: InstallationsTableProps) {
  const short = shortZoneNames(detail.zones);
  const zoneIds = new Set(detail.zones.map((zone) => zone.id));
  const buildingWide = detail.installations.filter((installation) => !zoneIds.has(installation.zone)).length;
  const nameOf = (id: string) => short.get(id) ?? id;
  return (
    <div className="flex flex-col">
      <Table label="Tabla de las instalaciones">
        <TableHeader>
          <TableRow>
            <TableHead>Instalación</TableHead>
            <TableHead>Qué mide</TableHead>
            <TableHead>Origen</TableHead>
            <TableHead>Está en</TableHead>
            <TableHead>Sirve a</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody key={filter}>
          {detail.installations.map((installation, index) => {
            const origin = origins.get(installation.id) ?? 'no_data';
            const Icon = INSTALLATION_ICONS[installation.type];
            const serves = installation.serves.filter((zone) => zone !== installation.zone).map(nameOf);
            const dim = !matches(origin);
            return (
              <TableRow
                key={installation.id}
                className={cn('transition-colors', dim ? DIM : 'animate-row-in motion-reduce:animate-none')}
                style={dim ? undefined : { animationDelay: `${Math.min(index, 6) * 25}ms` }}
              >
                <TableCell>
                  <span className="flex items-center gap-3">
                    <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-col">
                      <span className="font-[510]">{INSTALLATION_TYPE_LABELS[installation.type]}</span>
                      <span className="font-mono text-xs text-muted-foreground">{installation.id}</span>
                    </span>
                  </span>
                </TableCell>
                <TableCell className="min-w-44 whitespace-normal text-muted-foreground">
                  {installationMeasures(installation)}
                </TableCell>
                <TableCell>
                  <InstallationOriginBadge origin={origin} dimmed={dim} />
                </TableCell>
                <TableCell>
                  {installation.zone === WHOLE_BUILDING_ID ? 'Todo el edificio' : nameOf(installation.zone)}
                </TableCell>
                <TableCell>{serves.length > 0 ? serves.join(', ') : <NoValue />}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
        <p>
          {detail.installations.length} instalaciones en {detail.zones.length} zonas
          {buildingWide > 0 && ` (${buildingWide} de todo el edificio)`}
        </p>
        <p>
          «Sirve a» sale del campo <span className="font-mono">serves</span> del perfil: las zonas que climatiza un
          equipo.
        </p>
      </div>
    </div>
  );
}

function NoValue() {
  return (
    <>
      <span aria-hidden="true" className="text-muted-foreground">
        —
      </span>
      <span className="sr-only">ninguna otra zona</span>
    </>
  );
}
