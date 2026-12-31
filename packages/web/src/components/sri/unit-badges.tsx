// Las insignias de una unidad (tablero «Componentes» del lienzo): de dónde
// salen sus datos, su nivel y su confianza. Siempre con palabra, nunca solo
// con color o forma.
import type { Confidence, DataOriginView } from '@sri/shared/api';
import { ActivityIcon, CircleHelpIcon, FlaskConicalIcon, LayersIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from 'cn';

/**
 * Medido, simulado o mixto. Recibe el origen ya resuelto de la unidad
 * (`UnitRow.dataOrigin`), que tiene en cuenta la base y las series simuladas.
 */
export function OriginBadge({
  origin,
  size,
}: {
  origin: DataOriginView;
  /** md junto a controles de tarjeta; si no, el tamaño de texto. */
  size?: ComponentProps<typeof Badge>['size'];
}) {
  if (origin === 'simulated') {
    return (
      <Badge variant="simulated" size={size}>
        <FlaskConicalIcon aria-hidden="true" />
        simulado
      </Badge>
    );
  }
  if (origin === 'mixed') {
    return (
      <Badge variant="simulated" size={size} title="Parte de las series son simuladas">
        <LayersIcon aria-hidden="true" />
        simulado · mixto
      </Badge>
    );
  }
  return (
    <Badge variant="primary" size={size}>
      <ActivityIcon aria-hidden="true" />
      medido
    </Badge>
  );
}

/** «Desconocido»: la regla no llega a juzgar. No es un nivel 0: discontinuo y con su palabra. */
export function UnknownBadge() {
  return (
    <Badge variant="unknown">
      <CircleHelpIcon aria-hidden="true" />
      desconocido
    </Badge>
  );
}

/**
 * «3 de 4» con un punto por nivel, en neutros: lleno el alcanzado, hueco el
 * que no. «Desconocido», que no es un nivel 0, aparte.
 */
export function LevelDots({
  level,
  maxLevel,
  size = 'sm',
}: {
  level: number | null;
  maxLevel: number;
  size?: 'sm' | 'lg';
}) {
  if (level === null) return <UnknownBadge />;
  return (
    <span className="inline-flex items-center gap-2" aria-label={`Nivel ${level} de ${maxLevel}`}>
      <span aria-hidden="true" className={cn('font-semibold tabular-nums', size === 'lg' && 'text-2xl tracking-tight')}>
        {level}
        <span className={cn('ml-1 font-normal text-muted-foreground', size === 'lg' ? 'text-sm' : 'text-xs')}>
          de {maxLevel}
        </span>
      </span>
      <span aria-hidden="true" className="inline-flex gap-0.5">
        {Array.from({ length: maxLevel }, (_, index) => (
          <i
            key={index}
            className={cn(
              'block size-1.5 rounded-full',
              // El contorno del hueco, opaco: un objeto gráfico necesita 3:1 con el fondo.
              index < level ? 'bg-foreground' : 'ring-1 ring-muted-foreground ring-inset',
            )}
          />
        ))}
      </span>
    </span>
  );
}

const CONFIDENCE_BARS: Record<Confidence, number> = { baja: 1, media: 2, alta: 3 };

/** Como un semáforo, pero siempre con la palabra al lado. */
const CONFIDENCE_VARIANTS = {
  alta: 'success',
  media: 'warning',
  baja: 'destructive',
} as const satisfies Record<Confidence, ComponentProps<typeof Badge>['variant']>;

/** Tres barras de cobertura, como la señal de un móvil, en el color del texto: decorativas, la palabra va al lado. */
export function ConfidenceBars({ confidence }: { confidence: Confidence }) {
  const filled = CONFIDENCE_BARS[confidence];
  return (
    <span aria-hidden="true" className="inline-flex items-end gap-0.5">
      {[5, 8, 11].map((height, index) => (
        <i
          key={height}
          style={{ height }}
          className={cn('block w-[3px] rounded-[1px]', index < filled ? 'bg-current' : 'bg-current/25')}
        />
      ))}
    </span>
  );
}

/** La confianza con sus barras y su palabra. */
export function ConfidenceBadge({ confidence }: { confidence: Confidence }) {
  return (
    <Badge variant={CONFIDENCE_VARIANTS[confidence]}>
      <ConfidenceBars confidence={confidence} />
      {confidence}
    </Badge>
  );
}
