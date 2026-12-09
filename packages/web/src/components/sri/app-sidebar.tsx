// Barra lateral (D-103): edificio arriba, secciones en medio y, en el pie, la
// base, el estado del motor y el tema. Plegable a iconos (Ctrl+B) y Sheet por
// debajo de 768 px; lo hace el Sidebar de shadcn.
import type { ApiDatabase, BuildingList } from '@sri/shared/api';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { formatHash, type HashRoute } from '@/routing/hash-route';
import { BuildingSwitcher } from './building-switcher';
import { DatabaseSwitch } from './database-switch';
import { EngineStatus, type EngineState } from './engine-status';
import { SECTIONS } from './sections';
import { ThemeToggle } from './theme-toggle';

type Building = BuildingList['buildings'][number];

interface AppSidebarProps {
  route: HashRoute;
  buildings: Building[] | undefined;
  current: Building | undefined;
  engine: EngineState;
  onNavigate: (route: HashRoute) => void;
}

export function AppSidebar({ route, buildings, current, engine, onNavigate }: AppSidebarProps) {
  const { isMobile, setOpenMobile } = useSidebar();
  /** En el móvil, la barra es un panel encima de la página: se cierra al elegir. */
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };
  // Cambiar de sección conserva el edificio, la base y la ventana.
  const sectionHref = (section: HashRoute['section']) =>
    formatHash({ section, database: route.database, building: route.building, from: route.from, to: route.to });

  return (
    <Sidebar collapsible="icon" aria-label="Navegación principal">
      <SidebarHeader>
        <BuildingSwitcher
          buildings={buildings}
          current={current}
          offline={engine === 'down'}
          onSelect={(building) => {
            // Las unidades son de cada edificio: un servicio abierto no tiene por qué existir en el otro.
            onNavigate({ ...route, building, serviceId: undefined, unitId: undefined });
            closeOnMobile();
          }}
        />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Análisis</SidebarGroupLabel>
          <SidebarGroupContent>
            <nav aria-label="Secciones">
              <SidebarMenu>
                {SECTIONS.map((section) => {
                  const active = route.section === section.id;
                  return (
                    <SidebarMenuItem key={section.id}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={section.title}
                        // Una raya de 2 px, porque el tinte solo no llega a 3:1: teal en claro; en oscuro, sobre
                        // fondo neutro, lima, el único fuera de la acción principal (D-105).
                        className="relative data-active:bg-primary/10 data-active:text-primary data-active:before:absolute data-active:before:inset-y-2 data-active:before:left-0 data-active:before:w-0.5 data-active:before:rounded-full data-active:before:bg-sidebar-primary dark:data-active:bg-muted dark:data-active:text-foreground"
                        render={
                          <a
                            href={sectionHref(section.id)}
                            aria-current={active ? 'page' : undefined}
                            onClick={closeOnMobile}
                          />
                        }
                      >
                        <section.icon />
                        <span>{section.title}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-3">
        <DatabaseSwitch
          database={route.database}
          onChange={(database: ApiDatabase) => {
            onNavigate({ ...route, database });
            closeOnMobile();
          }}
        />
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <EngineStatus state={engine} />
          <ThemeToggle />
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
