/**
 * Two tabs, or two people, on the same valuation (QA of 30 Nov 2026: the last
 * save won, silently). Each part that is saved whole (the document, each
 * calculation) keeps a mark: a number that only grows, and who saved it last,
 * when, and from which tab. A tab sends the mark it read with what it saves;
 * saved from another tab since, the server does not write it and says by whom
 * and when, so the appraiser decides.
 *
 * Pure: the names and the words. The marks are rows of their own
 * (save-marks.service.ts).
 */
import { EDIT_TAB_HEADER } from "@/features/edit-lock/edit-lock";

/** The page that saves: the same the edit lock reads. */
export const SAVE_TAB_HEADER = EDIT_TAB_HEADER;
export const SAVE_BASE_HEADER = "x-valuaxis-base";
/** The mark of what an answer carries. */
export const SAVE_MARK_HEADER = "x-valuaxis-marca";
export const STALE_SAVE_CODE = "STALE_SAVE";

/** What another tab saved since: what the dialog says, and the mark to save over it knowingly. */
export type SaveConflict = { key: string; mark: number; name: string; sameUser: boolean; at: string };

export const DOCUMENT_SAVE_KEY = "DOCUMENTO";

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
