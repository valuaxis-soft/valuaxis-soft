/**
 * What the appraiser had not saved when the page went away (F5, the browser's
 * Atrás to another site, a hang): kept in the tab (sessionStorage, gone when
 * it closes; the integral notice, 9.1, speaks of nothing that stays in the
 * device) and offered when the valuation is opened again in it, never put
 * back by itself (FAL-36). Keyed by the person and the valuation, deleted
 * when it is saved, discarded, restored and saved, or on signing out.
 */
import type { EditorSnapshot } from "./editor-history";

const PREFIX = "valuaxis:borrador:";
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Drafts of one valuation kept at most: the one being written and those still waiting for an answer. */
const DRAFTS_MAX = 3;
/** Clocks of the browser and of the server may differ. */
const CLOCK_SKEW_MS = 5_000;

export type LocalDraft = {
  /** The opening of the editor that wrote it. */
  session: string;
  at: number;
  /** A save of exactly this was on its way. */
  saving: boolean;
  snapshot: EditorSnapshot;
};

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

export const draftKey = (userId: number, valuationId: string) => `${PREFIX}${userId}:${valuationId}`;

const isDraft = (value: unknown): value is LocalDraft => {
  const draft = value as Partial<LocalDraft> | null;
  return typeof draft === "object" && draft !== null && typeof draft.session === "string" && typeof draft.at === "number"
    && Array.isArray(draft.snapshot?.sections) && typeof draft.snapshot?.caratula === "object" && typeof draft.snapshot?.meta === "object";
};

/** The drafts kept for the valuation, the newest first; the old and the unreadable ones are left out. */
export function readDrafts(storage: DraftStorage, key: string, now: number): LocalDraft[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(isDraft).filter((draft) => now - draft.at <= DRAFT_MAX_AGE_MS).sort((a, b) => b.at - a.at);
  } catch {
    return [];
  }
}

function writeDrafts(storage: DraftStorage, key: string, drafts: LocalDraft[]): boolean {
  if (!drafts.length) {
    storage.removeItem(key);
    return true;
  }
  // Without room for all, the newest is the one that matters.
  for (let count = Math.min(drafts.length, DRAFTS_MAX); count > 0; count -= 1) {
    try {
      storage.setItem(key, JSON.stringify(drafts.slice(0, count)));
      return true;
    } catch {
      // Over the browser's quota: fewer.
    }
  }
  return false;
}

/** Keeps what this opening of the editor has not saved, beside the drafts still waiting for an answer. */
export function keepDraft(storage: DraftStorage, key: string, draft: LocalDraft): boolean {
  const others = readDrafts(storage, key, draft.at).filter((item) => item.session !== draft.session);
  return writeDrafts(storage, key, [draft, ...others]);
}

export function dropDrafts(storage: DraftStorage, key: string, session: string, now: number) {
  writeDrafts(storage, key, readDrafts(storage, key, now).filter((item) => item.session !== session));
}

/** Signing out leaves no document in the tab; a week later neither. */
export function clearDrafts(storage: DraftStorage, options: { olderThan?: number } = {}) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => Boolean(key?.startsWith(PREFIX)));
  for (const key of keys) {
    if (options.olderThan === undefined || !readDrafts(storage, key, options.olderThan).length) storage.removeItem(key);
  }
}

/** The document as both sides are compared: what is written, not the objects. */
const written = (snapshot: EditorSnapshot) => JSON.stringify([snapshot.caratula, snapshot.meta, snapshot.sections]);

export type DraftOffer = {
  draft: LocalDraft;
  /** The valuation was saved after the draft (another tab, another person): restoring would put those changes back. */
  savedAfter: boolean;
};

/**
 * The draft to offer on opening; null when there is none or it holds nothing
 * the valuation does not have: the same document, or the save on its way
 * when the page left that did arrive.
 */
export function draftToOffer(drafts: readonly LocalDraft[], current: EditorSnapshot, serverSavedAt: number): DraftOffer | null {
  const now = written(current);
  for (const draft of drafts) {
    const arrived = draft.saving && serverSavedAt >= draft.at - CLOCK_SKEW_MS;
    if (arrived || written(draft.snapshot) === now) continue;
    return { draft, savedAfter: serverSavedAt > draft.at + CLOCK_SKEW_MS };
  }
  return null;
}

/** The tab's storage, or null where it is blocked. */
export function draftStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** «Cerrar sesión»: no document stays in this tab. */
export function forgetLocalDrafts() {
  const storage = draftStorage();
  if (storage) clearDrafts(storage);
}
