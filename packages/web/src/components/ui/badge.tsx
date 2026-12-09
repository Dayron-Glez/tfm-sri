import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

const badgeVariants = cva(
  'group/badge inline-flex w-fit shrink-0 items-center justify-center overflow-hidden rounded-sm border border-transparent font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground dark:bg-foreground dark:text-background [a]:hover:bg-primary/80 dark:[a]:hover:bg-foreground/80',
        secondary: 'bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80',
        destructive:
          'bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20',
        outline: 'border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground',
        ghost: 'hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50',
        link: 'text-primary underline-offset-4 hover:underline dark:text-foreground',
        // Del SRI: siempre con icono y palabra, nunca solo el color (D-103). En
        // oscuro, primary va en neutros: el lima no decora (D-105).
        primary: 'bg-primary/10 text-primary dark:border-muted-foreground/70 dark:bg-muted dark:text-foreground',
        simulated: 'border-simulated/40 border-dashed bg-simulated/10 text-simulated',
        success: 'bg-success/10 text-success',
        warning: 'bg-warning/10 text-warning',
        info: 'bg-info/10 text-info',
        unknown: 'border-muted-foreground/50 border-dashed text-muted-foreground',
      },
      size: {
        // En tablas y en texto corrido.
        default: 'h-5 gap-1 px-2 py-0.5 text-xs',
        // En una fila de controles de tarjeta: la altura de Button sm (#166).
        md: 'h-7 gap-1.5 px-2.5 text-[13px] [&>svg]:size-3.5!',
        // En la barra superior: la altura de sus botones (#166).
        lg: 'h-9 gap-1.5 px-3 text-[13px] [&>svg]:size-3.5!',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Badge({
  className,
  variant = 'default',
  size = 'default',
  render,
  ...props
}: useRender.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>(
      {
        className: cn(badgeVariants({ variant, size }), className),
      },
      props,
    ),
    render,
    state: {
      slot: 'badge',
      variant,
    },
  });
}

export { Badge, badgeVariants };
