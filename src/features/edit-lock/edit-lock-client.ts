/**
 * The edit lock on the page (edit-lock.ts): entering, beating, leaving, and
 * the pause of a page that lost its place. While it is paused nothing is sent
 * to the valuation; what was written stays on the page and in its draft.
 */
import { setPageLeavingOnPurpose } from "@/lib/page-leaving";
import { TAB_ID } from "@/lib/save-marks-client";
import type { EditLockAnswer, EditLockHolder, EditLockObject, EditLockRequest } from "./edit-lock";

export type EditLockTarget = { object: EditLockObject; id: string };

const PATH: Record<EditLockObject, string> = { AVALUO: "avaluos", PLANTILLA: "plantillas" };
const urlOf = ({ object, id }: EditLockTarget) => `/api/${PATH[object]}/${encodeURIComponent(id)}/candado`;

export class EditLockUnreachableError extends Error {}

/** Without `tab`: every request is this page's. */
type Asked = EditLockRequest extends infer T ? (T extends { tab: string } ? Omit<T, "tab"> : never) : never;

export async function askEditLock(target: EditLockTarget, action: Asked): Promise<EditLockAnswer> {
  const response = await fetch(urlOf(target), {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...action, tab: TAB_ID }),
  }).catch(() => null);
  if (!response) throw new EditLockUnreachableError("No hay conexión con el servidor.");
  const json = await response.json().catch(() => ({})) as { data?: EditLockAnswer; error?: string };
  if (!response.ok || !json.data) throw new EditLockUnreachableError(json.error || "No pudimos revisar quién está dentro.");
  return json.data;
}

/** On the way out: it must arrive although the page is gone. */
export function leaveEditLock(target: EditLockTarget, leaving: boolean) {
  const body = JSON.stringify({ action: "salir", tab: TAB_ID, ...(leaving ? { leaving: true } : {}) });
  if (navigator.sendBeacon?.(urlOf(target), new Blob([body], { type: "application/json" }))) return;
  void fetch(urlOf(target), { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => undefined);
}

/* ---- The same tab, before and after a reload ---- */

const placeKey = ({ object, id }: EditLockTarget) => `valuaxis:candado:${object}:${id}`;

/**
 * This tab's place, so a reload does not find itself inside. `gone`: the page
 * went away; a tab duplicated by the browser copies a place still in use,
 * which is not its own.
 */
export function rememberPlace(target: EditLockTarget, gone: boolean) {
  try {
    sessionStorage.setItem(placeKey(target), `${TAB_ID}|${gone ? 1 : 0}`);
  } catch {
    // Without storage a reload asks «Continuar aquí».
  }
}

export function placeBefore(target: EditLockTarget): string | null {
  try {
    const [tab, gone] = (sessionStorage.getItem(placeKey(target)) ?? "").split("|");
    sessionStorage.removeItem(placeKey(target));
    const discarded = (document as Document & { wasDiscarded?: boolean }).wasDiscarded === true;
    return tab && tab !== TAB_ID && (gone === "1" || discarded) ? tab : null;
  } catch {
    return null;
  }
}

/** Loads the page again without the browser asking: what was not saved is in the tab's draft. */
export function reloadKeepingDraft() {
  setPageLeavingOnPurpose(true);
  window.location.reload();
}

/* ---- The pause ---- */

let paused: string | null = null;
const keyOf = ({ object, id }: EditLockTarget) => `${PATH[object]}/${id}`;

export function setEditPaused(target: EditLockTarget, value: boolean) {
  if (value) paused = keyOf(target);
  else if (paused === keyOf(target)) paused = null;
}

/** Whether a request to this path writes on what is paused here. */
export const isEditPaused = (path: string) => paused !== null && (path === `/${paused}` || path.startsWith(`/${paused}/`) || path.startsWith(`/${paused}?`));

type RefusalListener = (path: string, holder: EditLockHolder) => void;
const refusalListeners = new Set<RefusalListener>();

/** The server refused a write because this page is not inside any more. */
export const notifyEditRefused: RefusalListener = (path, holder) => {
  for (const listener of refusalListeners) listener(path, holder);
};

export function onEditRefused(target: EditLockTarget, listener: (holder: EditLockHolder) => void) {
  const prefix = `/${keyOf(target)}`;
  const own: RefusalListener = (path, holder) => { if (path.startsWith(prefix)) listener(holder); };
  refusalListeners.add(own);
  return () => { refusalListeners.delete(own); };
}

/* ---- Between the tabs of one browser ---- */

type Message = { type: "pide" | "guardando" | "listo" | "tomado"; key: string; from: string };

const CHANNEL = "valuaxis-candado";
const channel = () => (typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL));

let flush: (() => Promise<unknown>) | null = null;

/** The open editor saves what it has when its person is about to go on in another tab. */
export function setEditFlush(next: () => Promise<unknown>) {
  flush = next;
  return () => { if (flush === next) flush = null; };
}

/** The page that is inside answers the other tabs; `onTaken`: one of them took its place. */
export function answerOtherTabs(target: EditLockTarget, onTaken: () => void) {
  const shared = channel();
  if (!shared) return () => undefined;
  const key = keyOf(target);
  shared.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data?.key !== key || data.from === TAB_ID) return;
    if (data.type === "tomado") onTaken();
    if (data.type !== "pide" || !flush) return;
    shared.postMessage({ type: "guardando", key, from: TAB_ID } satisfies Message);
    void flush().catch(() => undefined).then(() => {
      try {
        shared.postMessage({ type: "listo", key, from: TAB_ID } satisfies Message);
      } catch {
        // The editor closed meanwhile.
      }
    });
  };
  return () => shared.close();
}

const ANSWER_MS = 250;
const SAVE_MS = 6_000;

/** Before taking it from another tab of this browser: it saves what it has. Elsewhere nobody answers, and it goes on. */
export async function letOtherTabSave(target: EditLockTarget): Promise<void> {
  const shared = channel();
  if (!shared) return;
  const key = keyOf(target);
  await new Promise<void>((resolve) => {
    let timer = window.setTimeout(resolve, ANSWER_MS);
    shared.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data?.key !== key || data.from === TAB_ID) return;
      if (data.type === "guardando") {
        window.clearTimeout(timer);
        timer = window.setTimeout(resolve, SAVE_MS);
      }
      if (data.type === "listo") {
        window.clearTimeout(timer);
        resolve();
      }
    };
    shared.postMessage({ type: "pide", key, from: TAB_ID } satisfies Message);
  });
  shared.close();
}

export function tellOtherTabs(target: EditLockTarget) {
  const shared = channel();
  shared?.postMessage({ type: "tomado", key: keyOf(target), from: TAB_ID } satisfies Message);
  shared?.close();
}
