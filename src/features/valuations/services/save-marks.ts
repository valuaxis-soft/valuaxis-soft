/**
 * Two tabs, or two people, on the same valuation (QA of 30 Nov 2026: the last
 * save won, silently). Each part that is saved whole (the document, each
 * calculation) keeps a mark: how many times it was saved, and who saved it
 * last, when, and from which tab. A tab sends the mark it read with what it
 * saves; saved from another tab since, the server does not write it and says
 * by whom and when, so the appraiser decides.
 *
 * Pure: the mark and the decision. The marks live in the version's
 * JConfiguracionCalculo (save-marks.service.ts).
 */
export const SAVE_TAB_HEADER = "x-valuaxis-pestana";
export const SAVE_BASE_HEADER = "x-valuaxis-base";
/** The mark of what an answer carries. */
export const SAVE_MARK_HEADER = "x-valuaxis-marca";
export const STALE_SAVE_CODE = "STALE_SAVE";

/** Key of `JConfiguracionCalculo` that holds the marks. */
export const SAVE_MARKS_KEY = "guardados";

/** Who, by id: the name is read when it has to be said. */
export type SaveMark = { n: number; tab: string; userId: number; at: string };

/** What another tab saved since: what the dialog says, and the mark to save over it knowingly. */
export type SaveConflict = { key: string; mark: number; name: string; sameUser: boolean; at: string };

export const DOCUMENT_SAVE_KEY = "DOCUMENTO";

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

export function saveMarkOf(configuration: unknown, key: string): SaveMark | null {
  const mark = record(record(record(configuration)[SAVE_MARKS_KEY])[key]) as Partial<SaveMark>;
  return typeof mark.n === "number" && Number.isInteger(mark.n) && typeof mark.tab === "string" && typeof mark.userId === "number" && typeof mark.at === "string"
    ? { n: mark.n, tab: mark.tab, userId: mark.userId, at: mark.at }
    : null;
}

/**
 * Whether a save based on `base` would write over one the tab never saw. One
 * that says no base (a client of before, a script) writes as always; the tab's
 * own saves never conflict with each other.
 */
export function saveConflictOf(current: SaveMark | null, sent: { key: string; tab: string; base: number | null; userId: number }): Omit<SaveConflict, "name"> | null {
  if (!current || sent.base === null || current.n <= sent.base || current.tab === sent.tab) return null;
  return { key: sent.key, mark: current.n, sameUser: current.userId === sent.userId, at: current.at };
}

const PARTS: Array<[RegExp, string]> = [
  [/^DOCUMENTO$/, "el documento"],
  [/^COSTOS$/, "el enfoque de costos"],
  [/^INGRESOS$/, "el enfoque de ingresos"],
  [/^CONCLUSION$/, "la conclusión"],
  [/^MAQUINARIA$/, "el cálculo de maquinaria"],
  [/^MERCADO:/, "la configuración de un mercado"],
  [/^ESTADISTICO:/, "los métodos alternativos"],
];

/** What was saved, in the appraiser's words. */
export const savedPartName = (key: string) => PARTS.find(([pattern]) => pattern.test(key))?.[1] ?? "una parte del avalúo";

/** «Ana López guardó el documento hoy a las 10:52 a.m.», «Guardaste el documento en otra pestaña…». */
export function describeSaveConflict(conflict: SaveConflict, now = new Date()): string {
  const at = new Date(conflict.at);
  const day = (date: Date) => date.toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" });
  const hour = at.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).replace(/\.$/, "");
  const when = day(at) === day(now) ? `hoy a las ${hour}` : `el ${day(at)} a las ${hour}`;
  return conflict.sameUser
    ? `Guardaste ${savedPartName(conflict.key)} desde otra pestaña o equipo ${when}.`
    : `${conflict.name || "Otra persona"} guardó ${savedPartName(conflict.key)} ${when}.`;
}
