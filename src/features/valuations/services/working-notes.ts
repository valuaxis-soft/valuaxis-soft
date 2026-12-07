/**
 * «Apuntes» of a section (video 9.16, 16:14): the images the appraiser keeps
 * to remember where a figure came from (a table of a method, a page of a
 * book, a screenshot). They are never printed in the dictamen; the
 * calculation memory shows them at its very end, section by section, after
 * the figures (print rules 6). Saved with the section (`workingNotes`), the
 * storage key of each image, not its file.
 */
import { extractStorageKey } from "./image-source";

export type WorkingNote = {
  id: string;
  /** The image: its storage key once saved, an address the browser can open once read. */
  src: string;
  /** What the appraiser wrote under it, if anything. */
  title?: string;
};

/** The most images one section keeps. */
export const WORKING_NOTES_MAX = 60;
/** The longest text under an image. */
export const WORKING_NOTE_TITLE_MAX = 200;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The notes saved with a section, the ones that can be read; none when there are none. */
export function readWorkingNotes(value: unknown): WorkingNote[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const notes = value.flatMap((item): WorkingNote[] => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || typeof item.src !== "string" || !item.src) return [];
    const title = typeof item.title === "string" ? item.title.trim().slice(0, WORKING_NOTE_TITLE_MAX) : "";
    return [{ id: item.id, src: item.src, ...(title ? { title } : {}) }];
  });
  return notes.length ? notes.slice(0, WORKING_NOTES_MAX) : undefined;
}

/** What is saved of the notes: the storage key of each image, so it can be signed again when read. */
export function workingNotesForSave(notes: WorkingNote[] | undefined): WorkingNote[] | undefined {
  if (!notes?.length) return undefined;
  return notes.map((note) => ({ ...note, src: extractStorageKey(note.src) }));
}

/** «Apuntes (2)»: the button says how many the section has. */
export const workingNotesLabel = (notes: WorkingNote[] | undefined) => (notes?.length ? `Apuntes (${notes.length})` : "Apuntes");

/** The sections that have notes, in their order, for the end of the calculation memory. */
export function sectionsWithWorkingNotes(sections: Array<{ id: string; title: string; removed?: boolean; workingNotes?: WorkingNote[] }>) {
  return sections
    .filter((section) => !section.removed && section.workingNotes?.length)
    .map((section) => ({ id: section.id, title: section.title, notes: section.workingNotes ?? [] }));
}

export type SectionWorkingNotes = ReturnType<typeof sectionsWithWorkingNotes>[number];
