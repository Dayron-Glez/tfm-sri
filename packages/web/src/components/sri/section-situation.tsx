// Los estados de una sección avisan a la cabecera de lo que enseñan (API
// apagada, error, cálculo cancelado…) para que «Recalcular» ceda la acción
// principal (recalc-view.ts). Cada estado se apunta al montarse y se borra al
// desmontarse, así que cambiar de sección o de resultado lo limpia solo.
import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useState } from 'react';
import type { SectionSituation } from './recalc-view';

type ReportSituation = (reporter: string, situation: SectionSituation | null) => void;

export const SectionSituationContext = createContext<ReportSituation | null>(null);

/** Para quien pinta la cabecera: las situaciones apuntadas y la función para apuntarlas. */
export function useSectionSituations(): [readonly SectionSituation[], ReportSituation] {
  const [reports, setReports] = useState<ReadonlyMap<string, SectionSituation>>(() => new Map());
  const report = useCallback<ReportSituation>((reporter, situation) => {
    setReports((previous) => {
      if (previous.get(reporter) === (situation ?? undefined)) return previous;
      const next = new Map(previous);
      if (situation === null) next.delete(reporter);
      else next.set(reporter, situation);
      return next;
    });
  }, []);
  const situations = useMemo(() => [...reports.values()], [reports]);
  return [situations, report];
}

/**
 * Apunta la situación mientras el componente esté montado; sin ella, nada.
 * Con useLayoutEffect la cabecera vuelve a pintarse antes del primer fotograma,
 * así que nunca se ven a la vez dos acciones principales.
 */
export function useReportSectionSituation(situation: SectionSituation | undefined): void {
  const report = useContext(SectionSituationContext);
  const reporter = useId();
  useLayoutEffect(() => {
    if (report === null || situation === undefined) return;
    report(reporter, situation);
    return () => report(reporter, null);
  }, [report, reporter, situation]);
}
