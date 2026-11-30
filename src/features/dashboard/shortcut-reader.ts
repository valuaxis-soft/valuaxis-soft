/**
 * The single-letter shortcuts of the private area (N, G A, G C…), read so
 * that typing with the focus outside a field never fires one (FAL-27: a word
 * typed out of its box opened «Nuevo avalúo»). A letter is a shortcut only
 * when it is typed alone: nothing typed just before it, and nothing just
 * after it. A word, a scanner or a dictation is never alone.
 *
 * Pure: the caller tells it the keys and the time.
 */

/** Keys closer than this to each other are text being typed. */
export const SHORTCUT_QUIET_MS = 400;
/** How long «G» waits for its letter. */
const SECOND_KEY_MS = 1500;

export type ShortcutMatch = { kind: "new" } | { kind: "go"; key: string } | { kind: "search" } | { kind: "help" };

/** What a key asks for: null, nothing; `at`: when to run it, unless another key comes first. */
export type ShortcutRead = { match: ShortcutMatch; at: number } | null;

export function createShortcutReader(options: { goKeys: ReadonlySet<string>; canCreate: boolean }) {
  let lastKeyAt = Number.NEGATIVE_INFINITY;
  let pendingG: number | null = null;

  return {
    /** A key typed outside every field. Any key cancels what an earlier one was waiting to run. */
    read(rawKey: string, now: number): ShortcutRead {
      // Shift, an arrow, F5: not text.
      if (rawKey.length !== 1) return null;
      const quiet = now - lastKeyAt >= SHORTCUT_QUIET_MS;
      const g = pendingG;
      pendingG = null;
      lastKeyAt = now;
      const key = rawKey.toLowerCase();
      if (g !== null && now - g < SECOND_KEY_MS) {
        return options.goKeys.has(key) ? { match: { kind: "go", key }, at: now + SHORTCUT_QUIET_MS } : null;
      }
      if (!quiet) return null;
      if (key === "g") {
        pendingG = now;
        return null;
      }
      if (key === "/") return { match: { kind: "search" }, at: now };
      if (key === "?") return { match: { kind: "help" }, at: now };
      if (key === "n" && options.canCreate) return { match: { kind: "new" }, at: now + SHORTCUT_QUIET_MS };
      return null;
    },
    /** Something else happened (a field was entered, a dialog opened): what was typed does not count. */
    reset() {
      pendingG = null;
    },
  };
}

type ElementLike = { isContentEditable?: boolean; closest?: (selector: string) => unknown };

/** Where a key is typed into, or moves through, something: a field, a list, a menu, a grid. */
const TYPING_SELECTOR = [
  "input", "textarea", "select", '[contenteditable=""]', '[contenteditable="true"]',
  '[role="textbox"]', '[role="combobox"]', '[role="menu"]', '[role="listbox"]', '[role="grid"]',
].join(", ");

export function isTypingTarget(target: unknown): boolean {
  const element = target as ElementLike | null;
  if (!element || typeof element.closest !== "function") return false;
  return element.isContentEditable === true || Boolean(element.closest(TYPING_SELECTOR));
}

/** The editor, and the pages of a valuation (dictamen, memory): no letter takes the appraiser out of them. */
export const isEditorPath = (pathname: string) => /^\/(workspace|avaluos\/[^/]+)(\/|$)/.test(pathname);
