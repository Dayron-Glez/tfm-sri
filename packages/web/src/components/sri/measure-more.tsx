// «Para medir más» (tablero «SecEdificio» del lienzo): qué sensor falta y
// dónde para evaluar cada servicio con datos medidos. Sale del `toInstall` de
// la API, que lo calcula con las capacidades del perfil; la web no lo inventa.
// Lista pulsable como «Detalles a tener en cuenta» del resumen.
import { ChevronRightIcon } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import type { MeasureItem } from '@/sections/building-view';
import { metricIcon } from './building-icons';
import { CARD_TITLE, CardHeading } from './card-heading';
import { ServiceTag } from './service-tag';

interface MeasureMoreProps {
  items: readonly MeasureItem[];
  /** El enlace a la evidencia de un servicio, en la página de Servicios. */
  serviceHref: (serviceId: string) => string;
}

const ROW = 'flex w-full items-center gap-3 rounded-md px-2.5 py-3 text-left';

export function MeasureMore({ items, serviceHref }: MeasureMoreProps) {
  return (
    <Card>
      <CardHeader>
        <CardHeading
          title={
            <h2 id="building-measure-more" className={CARD_TITLE}>
              Para medir más
            </h2>
          }
          meta={items.length === 1 ? '1 servicio' : `${items.length} servicios`}
        />
      </CardHeader>
      <CardContent>
        <ul className="-mx-2.5 flex flex-col divide-y" aria-labelledby="building-measure-more">
          {items.map((item) => {
            const Icon = metricIcon(item.metric);
            const content = (
              <>
                <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm leading-[1.4] font-[510] tracking-[-0.01em]">{item.what}</span>
                  <span className="text-[13px] leading-[1.45] text-muted-foreground">{item.text}</span>
                </span>
                <ServiceTag>{item.serviceId}</ServiceTag>
              </>
            );
            return (
              <li key={item.serviceId}>
                {item.link ? (
                  <a
                    href={serviceHref(item.serviceId)}
                    className={`${ROW} focus-visible:outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring`}
                  >
                    {content}
                    <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </a>
                ) : (
                  // Sin regla evaluada no hay evidencia que abrir: la fila no es un enlace.
                  <div className={`${ROW} pr-9.5`}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
