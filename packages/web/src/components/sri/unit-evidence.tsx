// La evidencia de una unidad (tablero «Evidencia» del lienzo): su nivel con la
// confianza y el acuerdo, la escalera de niveles del catálogo con el inferido
// marcado, por qué (las evidencias en castellano de la regla) y las gráficas
// por días. Va en el panel del resumen y, con #145, en la página de Servicios.
import type { ServiceEvidence } from '@sri/shared/api';
import { CircleHelpIcon, MessageSquareTextIcon } from 'lucide-react';
import { addDays, formatDayShort, formatShare } from '@/format';
import { dailyChartGroups } from './charts/daily-chart-view';
import { cn } from 'cn';
import { DailyChart } from './charts/daily-chart';
import { ConfidenceBadge, LevelDots } from './unit-badges';

interface UnitEvidenceProps {
  evidence: ServiceEvidence;
  unitId: string;
}

export function UnitEvidence({ evidence, unitId }: UnitEvidenceProps) {
  const unit = evidence.units.find((item) => item.unit.id === unitId);
  if (!unit) {
    return (
      <p className="text-sm text-muted-foreground">
        Esta unidad no tiene evidencia en este periodo: la regla no la ha evaluado.
      </p>
    );
  }
  const maxLevel = Math.max(0, ...evidence.levels.map((level) => level.level));
  const level = typeof unit.level === 'number' ? unit.level : null;
  const groups = dailyChartGroups(unit.daily);

  return (
    <div className="flex flex-col gap-6">
      {level === null ? (
        <div className="flex gap-3 rounded-lg border border-dashed p-4">
          <CircleHelpIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Aún no se puede juzgar</p>
            <p className="text-sm text-muted-foreground">
              La regla no tiene bastantes datos o eventos en este periodo para decidir un nivel. «Desconocido» no es un
              nivel 0: no entra en la estimación. Lo que falta está en «Por qué».
            </p>
          </div>
        </div>
      ) : (
        <dl className="flex flex-wrap items-center gap-x-7 gap-y-4 rounded-lg bg-muted/50 px-4 py-3.5">
          <div className="flex flex-col gap-0.5">
            <dt className="text-xs font-semibold text-muted-foreground">Nivel inferido</dt>
            <dd>
              <LevelDots level={level} maxLevel={maxLevel} size="lg" />
            </dd>
          </div>
          <div className="flex flex-col gap-1.5">
            <dt className="text-xs font-semibold text-muted-foreground">Confianza</dt>
            <dd>
              <ConfidenceBadge confidence={unit.confidence} />
            </dd>
          </div>
          <div className="flex flex-col gap-1.5">
            <dt className="text-xs font-semibold text-muted-foreground">Acuerdo</dt>
            <dd className="text-sm">
              <b className="font-[590] tabular-nums">{formatShare(unit.agreement)}</b>{' '}
              <span className="text-muted-foreground">de las submuestras de días dan este nivel</span>
            </dd>
          </div>
        </dl>
      )}

      <section className="flex flex-col gap-2.5" aria-labelledby={`ladder-${unitId}`}>
        <h3 id={`ladder-${unitId}`} className="font-semibold">
          Escalera de niveles <span className="text-xs font-normal text-muted-foreground">del catálogo oficial</span>
        </h3>
        <ol className="flex flex-col gap-1">
          {evidence.levels.map((item) => {
            const current = item.level === level;
            return (
              <li
                key={item.level}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex items-start gap-3 rounded-md px-3 py-2 text-sm',
                  // El color de lo inferido, como en las gráficas; el primario queda para la acción principal.
                  current
                    ? 'bg-chart-2/9 font-[510] text-foreground ring-1 ring-chart-2/45 ring-inset'
                    : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full text-xs font-[590] tabular-nums',
                    current ? 'bg-chart-2 text-chart-2-ink' : 'bg-muted',
                  )}
                >
                  {item.level}
                </span>
                <span className="flex-1">{item.description}</span>
                {current && <span className="text-[11px] font-[590] whitespace-nowrap text-foreground">inferido</span>}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="flex flex-col gap-2.5" aria-labelledby={`why-${unitId}`}>
        <h3 id={`why-${unitId}`} className="font-semibold">
          Por qué
        </h3>
        {unit.evidence.length === 0 ? (
          <p className="text-sm text-muted-foreground">La regla no ha dejado evidencias para esta unidad.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {unit.evidence.map((item) => (
              <li key={item.kpi} className="flex gap-3 rounded-lg border p-3 text-sm">
                <MessageSquareTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                {item.explanation}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby={`daily-${unitId}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id={`daily-${unitId}`} className="font-semibold">
            Evidencia por días
          </h3>
          <span className="text-xs text-muted-foreground">
            {formatDayShort(evidence.from)} – {formatDayShort(addDays(evidence.to, -1))} · un valor al día
          </span>
        </div>
        {groups.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            Esta unidad no tiene series propias que dibujar.
          </p>
        ) : (
          groups.map((group) => <DailyChart key={group.key} group={group} databaseIsSimulation={evidence.simulation} />)
        )}
      </section>
    </div>
  );
}
