import { editorSnapshotEquals, type EditorSnapshot } from "./editor-history";

/**
 * Status once a save finished. Edits made while the request was in flight are
 * not in what was sent, so the document is still dirty.
 */
export function statusAfterSave(sent: EditorSnapshot, current: EditorSnapshot | null): "saved" | "dirty" {
  return current && !editorSnapshotEquals(sent, current) ? "dirty" : "saved";
}

/** Ctrl+S, or ⌘S on a Mac: save, as the "Guardar" button does. With Shift or Alt it is another shortcut. */
export function isSaveShortcut(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">) {
  return (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "s";
}

/**
 * Autosave only runs for editable, persisted valuations with pending changes,
 * and only while the appraiser has it on (`delayMs` null: «Desactivado» in Mi cuenta, NP-01).
 */
export function shouldAutosave(input: {
  saveStatus: string;
  canEdit: boolean;
  valuationId: string | null;
  sessionExpired: boolean;
  delayMs: number | null;
}) {
  return input.delayMs !== null && input.saveStatus === "dirty" && input.canEdit && Boolean(input.valuationId) && !input.sessionExpired;
}

/**
 * The dictamen and the calculation memory are drawn from what is saved: with
 * changes pending, or a save still on its way (whose result is not known),
 * the editor saves first, and only opens the document once that worked (V5.7-21).
 */
export const mustSaveBeforeDocument = (input: { saving: boolean; hasUnsavedChanges: boolean }) => input.saving || input.hasUnsavedChanges;

/** «… Código: G-7KX3QF.» → "G-7KX3QF": the reference the server logged a failed save with, to copy it. */
export const errorCodeOf = (message: string) => /Código: (G-[A-Z0-9]{6})/.exec(message)?.[1] ?? null;

/**
 * The comparables of a market changed since the editor last heard of it (one
 * added, deleted or reordered): the dictamen drawn from them is to be saved,
 * so «Cambios pendientes» shows (video 8.12, 10:48). The first report of a
 * market is the editor opening it: nothing changed then.
 */
export function comparablesChanged(previous: { comparables: ReadonlyArray<{ id: string }> } | undefined, next: { comparables: ReadonlyArray<{ id: string }> }) {
  if (!previous) return false;
  const ids = (calculation: { comparables: ReadonlyArray<{ id: string }> }) => calculation.comparables.map((comparable) => comparable.id).join(",");
  return ids(previous) !== ids(next);
}

/** What the save button says: there is work to save, it is being saved, or it is saved (with the hour). */
export type SaveState = "idle" | "pending" | "saving" | "saved";

/**
 * One state for everything the appraiser changes (video 8.16, 27:38): the
 * document (which waits for «Guardar cambios» or the autosave), the
 * calculations (each saved on its own, at once) and a field typed in and not
 * left yet. Work that is not saved comes first; nothing is saved in silence.
 */
export function saveStateOf(input: { saveStatus: string; unsentField: boolean; calculationSaving: boolean; savedAt: number | null }): SaveState {
  if (input.saveStatus === "saving") return "saving";
  if (input.saveStatus === "dirty" || input.saveStatus === "error" || input.unsentField) return "pending";
  if (input.calculationSaving) return "saving";
  return input.savedAt === null ? "idle" : "saved";
}

const SAVED_TIME = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", hour12: true });

/** «Guardado 10:52 a.m.» */
export const savedLabel = (savedAt: number) => `Guardado ${SAVED_TIME.format(savedAt)}`;
