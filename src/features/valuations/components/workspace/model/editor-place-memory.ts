/**
 * The section and the place of the editor, kept in the tab while the
 * appraiser is in the dictamen or the calculation memory: «Volver al editor»
 * lands where he was instead of at the top of the carátula (FAL-44). Only a
 * return to the same valuation uses it.
 */
import type { EditorPlace } from "./editor-place";

const KEY = "valuaxis:lugar-editor";
/** Back after longer than this, the valuation opens as always. */
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type RememberedPlace = { valuationId: string; sectionId: string; place: EditorPlace | null; at: number };

/** What was kept, when it is of this valuation and recent. Pure. */
export function readEditorPlace(stored: string | null, valuationId: string, now: number): RememberedPlace | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Partial<RememberedPlace> | null;
    if (!value || value.valuationId !== valuationId || typeof value.sectionId !== "string" || typeof value.at !== "number") return null;
    if (now - value.at > MAX_AGE_MS || value.at > now + 60_000) return null;
    const place = value.place && typeof value.place.scrollTop === "number" ? value.place : null;
    return { valuationId, sectionId: value.sectionId, place, at: value.at };
  } catch {
    return null;
  }
}

export function rememberEditorPlace(place: RememberedPlace) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Without storage the editor opens at its first section, as before.
  }
}

export function rememberedEditorPlace(valuationId: string): RememberedPlace | null {
  try {
    return readEditorPlace(window.sessionStorage.getItem(KEY), valuationId, Date.now());
  } catch {
    return null;
  }
}

export function forgetEditorPlace() {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing kept.
  }
}
