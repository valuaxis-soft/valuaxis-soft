import type {
  AppSection,
  CaratulaFormData,
  ImageContent,
  Letterhead,
  PrincipalCoverImage,
  ValuationMeta,
} from "@/features/valuations/model";
import type { NumberPresentation } from "@/features/valuations/services/number-presentation";
import type { PagePresentation } from "@/features/valuations/services/page-presentation";
import type { PageNumberOffset } from "@/features/valuations/services/page-numbering";

export type ExternalPreviewPayload = {
  activeSection: AppSection;
  caratula: CaratulaFormData;
  letterhead: Letterhead;
  documentHeaderImage?: ImageContent | null;
  meta: ValuationMeta;
  principalCoverImage: PrincipalCoverImage | null;
  /** How the document writes its numbers; a main tab on an older version sends none. */
  numberPresentation?: NumberPresentation;
  /** How the document lays out its pages; a main tab on an older version sends none. */
  pagePresentation?: PagePresentation;
  /** The pages of the rest of the dictamen around the section shown, to number its pages as they print; absent from an older main tab or while the rest is laid out. */
  pageNumberOffset?: PageNumberOffset | null;
  /** The print rules of the dictamen (services/print-version.ts); a main tab on an older version sends none, and the window shows the current ones. */
  printVersion?: number;
  /** Where the section shown is in the document, so the window browses it too; absent from an older main tab. */
  navigation?: ExternalPreviewNavigation;
  /**
   * The sections printed on the same pages as the one shown («Continuar donde
   * terminó la sección anterior»), it among them, so the window lays them out
   * together as the preview beside the editor does; absent when it starts its own pages.
   */
  group?: AppSection[];
  /** Where the editor is, so the window moves there as the preview beside the editor does; absent from an older main tab. */
  follow?: ExternalPreviewFollow;
};

/** What the window follows of the editor (use-preview-follow.ts). */
export type ExternalPreviewFollow = {
  /** The block the appraiser clicked or typed in, or the market chosen in the calculation; null before any. */
  blockId: string | null;
  /** The first block of the section shown when it prints after another on the same pages; null: the top. */
  startBlockId: string | null;
};

/** Where the window moves when new state arrives, and how; null to stay. */
export type ExternalPreviewReveal = { blockId: string; behavior: "auto" | "smooth" };

/**
 * Where the window goes with each state of the editor, as the preview beside
 * the editor does: to a block the appraiser just moved to (smoothly within
 * the section, at once in another), else to where the section starts when it
 * shares pages with the one before. A window that opens goes straight to
 * where the editor is. Pure.
 */
export function externalPreviewReveal(
  previous: Pick<ExternalPreviewPayload, "activeSection" | "follow"> | null,
  next: Pick<ExternalPreviewPayload, "activeSection" | "follow">,
): ExternalPreviewReveal | null {
  const follow = next.follow;
  if (!follow) return null;
  const sectionChanged = !previous || previous.activeSection.id !== next.activeSection.id;
  if (follow.blockId && (sectionChanged || previous?.follow?.blockId !== follow.blockId)) {
    return { blockId: follow.blockId, behavior: sectionChanged ? "auto" : "smooth" };
  }
  if (follow.startBlockId && (sectionChanged || previous?.follow?.startBlockId !== follow.startBlockId)) {
    return { blockId: follow.startBlockId, behavior: "auto" };
  }
  return null;
}

/** The section the window shows among the ones it can browse. */
export type ExternalPreviewNavigation = {
  label: string;
  position: { index: number; total: number };
  canPrevious: boolean;
  canNext: boolean;
  /** The sections that share its pages, so the window names the one scrolled to; absent from an older main tab. */
  shared?: Record<string, { label: string; index: number }>;
};

export type ExternalPreviewMessage =
  | { type: "preview-ready" }
  | { type: "main-ready" }
  /**
   * `changedAt`: when that editor last changed what it shows (ms); `editorId`
   * and `activeAt`: which editor tab it is and when the appraiser was last in
   * it. A main tab on an older version sends none.
   */
  | { payload: ExternalPreviewPayload; type: "preview-state"; changedAt?: number; editorId?: string; activeAt?: number }
  /** The editor tab is going away (closed, or reloading). */
  | { type: "main-closed"; editorId?: string }
  /** A preview window of the valuation just opened; any other one gives way to it. */
  | { type: "preview-opened"; windowId: string }
  /** The window asks the editor it shows (`to`) for the section before or after `from` (the one scrolled to), or after the one shown. */
  | { type: "preview-navigate"; direction: -1 | 1; from?: string; to?: string };

/**
 * The previous or next section the window asked this editor for, and from
 * which; null for any other message, or one for another editor tab of the
 * valuation (video 9.3, 26:57: the two tabs answered, and the window showed
 * one section and then the other's).
 */
export function externalPreviewNavigation(message: unknown, editorId?: string): { direction: -1 | 1; from?: string } | null {
  if (!message || typeof message !== "object") return null;
  const data = message as { type?: unknown; direction?: unknown; from?: unknown; to?: unknown };
  if (data.type !== "preview-navigate" || (data.direction !== -1 && data.direction !== 1)) return null;
  if (typeof data.to === "string" && editorId !== undefined && data.to !== editorId) return null;
  return { direction: data.direction, ...(typeof data.from === "string" ? { from: data.from } : {}) };
}

/**
 * How long a preview window waits, once its editor goes away, for an editor
 * to answer before closing: an editor that only reloads (F5) answers well
 * within it, so the window stays.
 */
export const MAIN_CLOSED_GRACE_MS = 4000;

/**
 * How long an editor shown in «2 pantallas» without its window waits for one
 * still open (across a reload) to answer: it answers «main-ready» at once.
 */
export const PREVIEW_WINDOW_ANSWER_MS = 1500;

/**
 * What an editor shown in «2 pantallas» without its window does after
 * waiting: nothing when a window answered (it already shows this editor);
 * open it while the browser allows it (just after a click); else offer a
 * button. A browser opens no window without a click, so opening it on load
 * failed with an alarming error after every reload (QA of 16 Dec 2026). Pure.
 */
export function externalPreviewOnArrival(input: { windowAnswered: boolean; userActivated: boolean }): "none" | "open" | "offer" {
  if (input.windowAnswered) return "none";
  return input.userActivated ? "open" : "offer";
}

/** The editor tab a preview window shows: which one, when it last changed and when the appraiser was last in it. */
export type ShownEditor = { editorId: string | null; changedAt: number | null; activeAt: number | null };

/** What a preview window does with a message from its channel. */
export type ExternalPreviewWindowAction =
  | { kind: "show"; payload: ExternalPreviewPayload; shown: ShownEditor }
  | { kind: "request-state" }
  | { kind: "close-unless-answered" }
  | { kind: "close" }
  | { kind: "ignore" };

/**
 * The preview window's side of the channel. State from an editor shows (and
 * keeps the window open); an editor that went away closes it unless another
 * answers; a newer window of the same valuation takes its place, so clicking
 * "2 pantallas" again never leaves two. With the valuation open in two editor
 * tabs the window shows the one the appraiser was last in: what another sends
 * (a save of its own, a calculation that settles, an answer to the window)
 * does not take its place (videos 8.17, 05:44, and 9.3, 26:57: «ya se muestra
 * y se quita»), nor does an older state of the same one.
 */
export function externalPreviewWindowAction(message: unknown, windowId: string, shown: ShownEditor | null = null): ExternalPreviewWindowAction {
  if (!message || typeof message !== "object") return { kind: "ignore" };
  const data = message as Partial<ExternalPreviewMessage> & { payload?: ExternalPreviewPayload; windowId?: unknown; changedAt?: unknown; editorId?: unknown; activeAt?: unknown };
  const editorId = typeof data.editorId === "string" ? data.editorId : null;
  switch (data.type) {
    // A main tab still on an older version (during a deploy) sends no letterhead: wait for a current one.
    case "preview-state": {
      if (!data.payload?.letterhead) return { kind: "ignore" };
      const changedAt = typeof data.changedAt === "number" ? data.changedAt : null;
      const activeAt = typeof data.activeAt === "number" ? data.activeAt : null;
      const incoming: ShownEditor = { editorId, changedAt, activeAt };
      if (shown && editorId !== null && shown.editorId !== null && editorId !== shown.editorId) {
        return activeAt !== null && shown.activeAt !== null && activeAt <= shown.activeAt ? { kind: "ignore" } : { kind: "show", payload: data.payload, shown: incoming };
      }
      if (shown && changedAt !== null && shown.changedAt !== null && changedAt < shown.changedAt) return { kind: "ignore" };
      return { kind: "show", payload: data.payload, shown: incoming };
    }
    case "main-ready": return { kind: "request-state" };
    // Another tab of the valuation closed: the one shown is still there.
    case "main-closed": return editorId !== null && shown?.editorId != null && editorId !== shown.editorId ? { kind: "ignore" } : { kind: "close-unless-answered" };
    case "preview-opened": return typeof data.windowId === "string" && data.windowId !== windowId ? { kind: "close" } : { kind: "ignore" };
    default: return { kind: "ignore" };
  }
}

export function getExternalPreviewChannelName(valuationId: string | null) {
  return `valuation-preview:${valuationId ?? "draft"}`;
}

/* ── Other preview windows open, of other valuations ─────────────────── */

/** The channel every preview window shares, whatever its valuation: they list each other there. */
export const PREVIEW_DIRECTORY_CHANNEL = "valuation-preview-windows";

/** How often a preview window says it is still open, and how long the others wait before dropping it. */
export const PREVIEW_HEARTBEAT_MS = 5000;
const PREVIEW_STALE_MS = 3 * PREVIEW_HEARTBEAT_MS;

/** A preview window as the others list it. */
export type OpenPreviewWindow = { windowId: string; valuationId: string | null; folio: string; title: string };

export type PreviewDirectoryMessage =
  /** A window opened: the others say they are there. */
  | { type: "preview-roll-call" }
  /** "I am open", with what it shows: on a roll call, when its folio or title changes and every PREVIEW_HEARTBEAT_MS. */
  | ({ type: "preview-here" } & OpenPreviewWindow)
  | { type: "preview-gone"; windowId: string }
  /** The window `windowId` is asked to come to the front. */
  | { type: "preview-focus"; windowId: string };

/** The windows another window knows of, by id, with when each was last heard. */
export type OpenPreviewDirectory = Record<string, OpenPreviewWindow & { seenAt: number }>;

/**
 * What a window does with a message of the directory: the list of the other
 * windows as it changes (never itself), and whether to answer a roll call or
 * come to the front.
 */
export function previewDirectoryAction(
  directory: OpenPreviewDirectory,
  message: unknown,
  windowId: string,
  now: number,
): { directory: OpenPreviewDirectory; answer: boolean; focus: boolean } {
  const unchanged = { directory, answer: false, focus: false };
  if (!message || typeof message !== "object") return unchanged;
  const data = message as Partial<{ type: string; windowId: unknown; valuationId: unknown; folio: unknown; title: unknown }>;
  switch (data.type) {
    case "preview-roll-call": return { ...unchanged, answer: true };
    case "preview-here": {
      if (typeof data.windowId !== "string" || data.windowId === windowId) return unchanged;
      const entry = {
        windowId: data.windowId,
        valuationId: typeof data.valuationId === "string" ? data.valuationId : null,
        folio: typeof data.folio === "string" ? data.folio : "",
        title: typeof data.title === "string" ? data.title : "",
        seenAt: now,
      };
      return { ...unchanged, directory: { ...directory, [entry.windowId]: entry } };
    }
    case "preview-gone": {
      if (typeof data.windowId !== "string" || !(data.windowId in directory)) return unchanged;
      const { [data.windowId]: _gone, ...rest } = directory;
      return { ...unchanged, directory: rest };
    }
    case "preview-focus": return { ...unchanged, focus: data.windowId === windowId };
    default: return unchanged;
  }
}

/** The other windows still open (heard within three heartbeats), by folio. */
export function livePreviewWindows(directory: OpenPreviewDirectory, now: number): OpenPreviewWindow[] {
  return Object.values(directory)
    .filter((entry) => now - entry.seenAt <= PREVIEW_STALE_MS)
    .sort((a, b) => a.folio.localeCompare(b.folio, "es") || a.windowId.localeCompare(b.windowId))
    .map(({ seenAt: _seenAt, ...entry }) => entry);
}

/** How a window is listed: "Folio 123 · Casa habitación". */
export function previewWindowLabel(entry: Pick<OpenPreviewWindow, "folio" | "title" | "valuationId">) {
  const folio = entry.folio.trim() ? `Folio ${entry.folio.trim()}` : entry.valuationId ? "Avalúo sin folio" : "Borrador";
  return entry.title.trim() ? `${folio} · ${entry.title.trim()}` : folio;
}

/** The name the editor gives the preview window of a valuation, so it can be found again. */
export const previewWindowName = (valuationId: string | null) => `valuation-preview-${valuationId ?? "draft"}`;

export const PREVIEW_WINDOW_FEATURES = "popup,width=1100,height=900";

/** The address of the preview window of a valuation. */
export const previewWindowUrl = (valuationId: string | null) => `/workspace/preview-window?id=${encodeURIComponent(valuationId ?? "draft")}`;
