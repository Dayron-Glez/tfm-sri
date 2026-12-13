import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import { cn } from 'cn';
import type * as React from 'react';

function ScrollArea({
  className,
  children,
  viewportRef,
  viewportClassName,
  contentClassName,
  horizontal = false,
  ...props
}: ScrollAreaPrimitive.Root.Props & {
  viewportRef?: React.Ref<HTMLDivElement>;
  viewportClassName?: string;
  contentClassName?: string;
  /** Con contenido más ancho que el área (una tabla), también la barra horizontal. */
  horizontal?: boolean;
}) {
  return (
    <ScrollAreaPrimitive.Root data-slot="scroll-area" className={cn('relative', className)} {...props}>
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        data-slot="scroll-area-viewport"
        // Del SRI: el anillo de foco sólido de D-103, hacia dentro, porque el viewport llega al borde.
        className={cn(
          'size-full rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden focus-visible:ring-inset',
          viewportClassName,
        )}
      >
        {/* Content observa el alto de los hijos: sin él, el thumb y el tabIndex se quedan como al
            montar hasta el primer scroll. Su min-width: fit-content dejaría que una tabla ancha
            ensanchara todo el contenido, y por eso se anula. */}
        <ScrollAreaPrimitive.Content
          data-slot="scroll-area-content"
          className={contentClassName}
          style={{ minWidth: 0 }}
        >
          {children}
        </ScrollAreaPrimitive.Content>
      </ScrollAreaPrimitive.Viewport>
      <ScrollBar />
      {horizontal && <ScrollBar orientation="horizontal" />}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

function ScrollBar({ className, orientation = 'vertical', ...props }: ScrollAreaPrimitive.Scrollbar.Props) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        // Del SRI: la barra solo se ve al pasar el ratón por encima o mientras se desplaza (D-120).
        'flex touch-none p-px opacity-0 transition-opacity select-none data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-hovering:opacity-100 data-scrolling:opacity-100 data-vertical:h-full data-vertical:w-2.5 data-vertical:border-l data-vertical:border-l-transparent',
        className,
      )}
      {...props}
    >
      {/* Del SRI: en input, a 3:1 sobre el lienzo; border no se veía (D-114). */}
      <ScrollAreaPrimitive.Thumb data-slot="scroll-area-thumb" className="relative flex-1 rounded-full bg-input" />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export { ScrollArea, ScrollBar };
