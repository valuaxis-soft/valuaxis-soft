/**
 * The marks this tab read of what it saves whole (services/save-marks.ts),
 * and the question when another tab saved it since. One save of a part at a
 * time: each is based on the mark the one before left.
 */
import type { SaveConflict } from "@/features/valuations/services/save-marks";

/** This opening of the page. */
export const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const marks = new Map<string, number>();
const queues = new Map<string, Promise<unknown>>();

const markKey = (valuationId: string, part: string) => `${valuationId}:${part}`;

export const saveMark = (valuationId: string, part: string) => marks.get(markKey(valuationId, part)) ?? null;

export function setSaveMark(valuationId: string, part: string, mark: number | null, options: { onlyFirst?: boolean } = {}) {
  const key = markKey(valuationId, part);
  if (mark === null || !Number.isInteger(mark) || (options.onlyFirst && marks.has(key))) return;
  marks.set(key, mark);
}

/** After the saves of the same part already on their way. */
export function inSaveOrder<T>(valuationId: string, part: string, run: () => Promise<T>): Promise<T> {
  const key = markKey(valuationId, part);
  const before = queues.get(key);
  const next = before ? before.then(run, run) : run();
  const settled = next.catch(() => undefined);
  queues.set(key, settled);
  void settled.then(() => { if (queues.get(key) === settled) queues.delete(key); });
  return next;
}

export type ConflictChoice = "mine" | "keep";

type Asker = (conflict: SaveConflict) => Promise<ConflictChoice>;
let asker: Asker | null = null;

/** The open editor's dialog; the returned function takes it away. */
export function setSaveConflictAsker(next: Asker) {
  asker = next;
  return () => {
    if (asker === next) asker = null;
  };
}

/** What the appraiser decides; without an editor to ask, nothing is written over. */
export const askSaveConflict = (conflict: SaveConflict): Promise<ConflictChoice> => (asker ? asker(conflict) : Promise.resolve("keep"));
