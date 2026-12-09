// El id de un servicio como tag: mono, con borde y radio 4. En violeta, con lo
// simulado (D-28); con `render`, un enlace a su evidencia, que se marca al pasar.
import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';

const serviceTagVariants = cva(
  'inline-flex h-5.5 shrink-0 items-center rounded-sm border px-2 font-mono text-xs font-[510] tracking-[-0.01em] whitespace-nowrap focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring [a]:transition-colors',
  {
    variants: {
      variant: {
        default: 'border-border text-foreground [a]:hover:border-muted-foreground [a]:hover:bg-muted',
        simulated: 'border-simulated/30 bg-simulated/10 text-simulated',
      },
      size: {
        md: '',
        sm: 'h-5 px-1.5 text-[11.5px]',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

export function ServiceTag({
  className,
  variant = 'default',
  size = 'md',
  render,
  ...props
}: useRender.ComponentProps<'span'> & VariantProps<typeof serviceTagVariants>) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>({ className: cn(serviceTagVariants({ variant, size }), className) }, props),
    render,
  });
}
