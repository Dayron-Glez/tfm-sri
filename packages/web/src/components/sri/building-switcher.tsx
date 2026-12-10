// Selector de edificio en la cabecera de la barra lateral. Los edificios salen
// de la API (config/edificios): ninguno está fijado en el código.
import type { BuildingList } from '@sri/shared/api';
import { Building2Icon, ChevronsUpDownIcon, UnplugIcon } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  useSidebar,
} from '@/components/ui/sidebar';

type Building = BuildingList['buildings'][number];

const buildingSummary = (building: Building) =>
  `${building.zones} ${building.zones === 1 ? 'zona' : 'zonas'} · ${building.installations} ${
    building.installations === 1 ? 'instalación' : 'instalaciones'
  }`;

interface BuildingSwitcherProps {
  /** Sin lista todavía (cargando o la API no responde). */
  buildings: Building[] | undefined;
  current: Building | undefined;
  /** La API del motor no responde: sin lista, se dice en lugar de enseñar un esqueleto que no acaba. */
  offline: boolean;
  onSelect: (buildingId: string) => void;
}

export function BuildingSwitcher({ buildings, current, offline, onSelect }: BuildingSwitcherProps) {
  const { isMobile } = useSidebar();
  if ((!buildings || !current) && offline) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <div className="flex h-12 items-center gap-2 overflow-hidden rounded-md p-2 text-sm text-muted-foreground group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:p-0">
            <span className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-md bg-muted">
              <UnplugIcon aria-hidden="true" className="size-4" />
            </span>
            <span className="truncate">Sin conexión con el motor</span>
          </div>
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }
  if (!buildings || !current) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <SidebarMenuSkeleton showIcon />
        </SidebarMenuItem>
      </SidebarMenu>
    );
  }
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                tooltip={current.name}
                aria-label={`Edificio: ${current.name}. Cambiar de edificio`}
                className="data-popup-open:bg-sidebar-accent"
              />
            }
          >
            <span className="flex aspect-square size-8 items-center justify-center rounded-md bg-primary text-primary-foreground dark:bg-muted dark:text-foreground dark:ring-1 dark:ring-muted-foreground/70 dark:ring-inset">
              <Building2Icon className="size-4" />
            </span>
            <span className="grid flex-1 text-left leading-tight">
              <span className="truncate font-semibold">{current.name}</span>
              <span className="truncate text-xs text-muted-foreground">{buildingSummary(current)}</span>
            </span>
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-64" side={isMobile ? 'bottom' : 'right'} align="start">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Edificios</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={current.id} onValueChange={(value: string) => onSelect(value)}>
                {buildings.map((building) => (
                  <DropdownMenuRadioItem key={building.id} value={building.id}>
                    <span className="grid leading-tight">
                      <span className="font-medium">{building.name}</span>
                      <span className="text-xs text-muted-foreground">{buildingSummary(building)}</span>
                    </span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
