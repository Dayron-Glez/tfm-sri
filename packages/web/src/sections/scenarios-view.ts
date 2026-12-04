// Textos de la sección de escenarios. Puro, con tests.

/** «semana 2», o «no» si el cambio no se ve en el periodo. */
export function weekLabel(week: number | null): string {
  return week === null ? 'no' : `semana ${week}`;
}
