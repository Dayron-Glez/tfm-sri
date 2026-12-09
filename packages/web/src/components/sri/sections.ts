// Las cinco secciones de la web (PLAN §11), en el orden de la barra lateral.
import {
  Building2Icon,
  DatabaseIcon,
  GitCompareIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  type LucideIcon,
} from 'lucide-react';
import { SECTION_IDS, type SectionId } from '@/routing/hash-route';

export interface SectionInfo {
  id: SectionId;
  title: string;
  /** La frase bajo el título de la página. */
  description: string;
  icon: LucideIcon;
  /** Lo que se ve en lugar del periodo en las secciones que no dependen de él. */
  scope?: string;
}

const INFO: Record<SectionId, Omit<SectionInfo, 'id'>> = {
  resumen: {
    title: 'Resumen',
    description: 'La estimación del SRI y lo que la explica',
    icon: LayoutDashboardIcon,
  },
  edificio: {
    title: 'Edificio',
    description: 'Zonas, instalaciones y los 54 servicios',
    icon: Building2Icon,
    scope: 'Perfil del edificio',
  },
  servicios: {
    title: 'Servicios',
    description: 'La evidencia de cada servicio con regla',
    icon: ListChecksIcon,
  },
  escenarios: {
    title: 'Escenarios',
    description: 'Inferido frente a esperado, semana a semana',
    icon: GitCompareIcon,
    scope: 'Toda la campaña',
  },
  datos: {
    title: 'Datos',
    description: 'Estado de la recogida por conector e instalación',
    icon: DatabaseIcon,
    scope: 'Últimas 24 h',
  },
};

export const SECTIONS: SectionInfo[] = SECTION_IDS.map((id) => ({ id, ...INFO[id] }));

export const sectionInfo = (id: SectionId): SectionInfo => ({ id, ...INFO[id] });
