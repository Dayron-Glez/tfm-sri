// La cabecera de una card en una línea: el título y, a su lado, su metadato en
// gris («7 zonas · 14 instalaciones»); si no caben, el metadato baja.
import type { ReactNode } from 'react';
import { cn } from 'cn';

/** El título de las cards, como los de las gráficas: 15 px y 590 (también en las `sm`). */
export const CARD_TITLE = 'text-[15px] font-[590] tracking-[-0.011em] group-data-[size=sm]/card:text-[15px]';

interface CardHeadingProps {
  /** El título ya con su elemento: `CardTitle` o un encabezado con `CARD_TITLE`. */
  title: ReactNode;
  meta?: ReactNode;
  className?: string;
}

export function CardHeading({ title, meta, className }: CardHeadingProps) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      {title}
      {meta !== undefined && <span className="text-[13px] whitespace-nowrap text-muted-foreground">{meta}</span>}
    </div>
  );
}
