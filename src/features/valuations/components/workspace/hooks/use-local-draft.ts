import { useEffect, useEffectEvent, useRef, useState } from "react";

import { setPageLeaving } from "@/lib/page-leaving";
import { isCalculationTypingField, isDocumentTypingField } from "../model/navigation-guard";
import { editorSnapshotChanged } from "../model/editor-history";
import { clearDrafts, draftKey, draftStorage, draftToOffer, dropDrafts, keepDraft, readDrafts, type DraftOffer } from "../model/local-draft";
import type { EditorState } from "./use-editor-state";

/**
 * Keeps in the browser what was not saved when the page goes away, and offers
 * it when the valuation is opened again (FAL-36; model/local-draft.ts). A
 * field still being typed in is sent first, as leaving it does: what belongs
 * to the document goes into the draft, and what a calculation saves on its
 * own travels with `keepalive`.
 */
export function useLocalDraft({
  canEdit,
  editor,
  saving,
  hasUnsavedChanges,
  serverSavedAt,
  userId,
  valuationId,
}: {
  canEdit: boolean;
  editor: Pick<EditorState, "snapshotRef" | "savedSnapshotRef" | "saveStatus" | "replaceDocument">;
  saving: boolean;
  hasUnsavedChanges: boolean;
  /** When the server last saved the valuation, as it was opened. */
  serverSavedAt: Date | string | null;
  userId: number;
  valuationId: string | null;
}) {
  const { snapshotRef, savedSnapshotRef, saveStatus, replaceDocument } = editor;
  const enabled = canEdit && valuationId !== null;
  const key = valuationId ? draftKey(userId, valuationId) : "";
  const sessionRef = useRef("");
  const sessionOf = () => (sessionRef.current ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  const [offer, setOffer] = useState<DraftOffer | null>(null);
  // The document before the first thing the person did: what the system writes on opening is not his work.
  const untouchedRef = useRef<typeof snapshotRef.current>(null);

  useEffect(() => {
    const mark = (event: Event) => {
      if (event.isTrusted && untouchedRef.current === null) untouchedRef.current = snapshotRef.current;
    };
    const events = ["pointerdown", "keydown", "beforeinput", "drop"] as const;
    for (const name of events) document.addEventListener(name, mark, true);
    return () => {
      for (const name of events) document.removeEventListener(name, mark, true);
    };
  }, [snapshotRef]);

  // Offered on opening, once the document is the one it will be compared with.
  const offerDraft = useEffectEvent(() => {
    const storage = draftStorage();
    if (!storage || !snapshotRef.current) return;
    const now = Date.now();
    clearDrafts(storage, { olderThan: now });
    const drafts = readDrafts(storage, key, now).filter((draft) => draft.session !== sessionRef.current);
    const found = draftToOffer(drafts, savedSnapshotRef.current ?? snapshotRef.current, serverSavedAt ? new Date(serverSavedAt).getTime() : 0);
    if (found) setOffer(found);
    else for (const draft of drafts) dropDrafts(storage, key, draft.session, now);
  });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(offerDraft, 0);
    return () => window.clearTimeout(timer);
  }, [enabled, key]);

  const keep = useEffectEvent((sendField: boolean) => {
    const storage = draftStorage();
    if (!storage || !enabled) return;
    const before = snapshotRef.current;
    const field = document.activeElement;
    if (sendField && field instanceof HTMLElement && (isCalculationTypingField(field) || isDocumentTypingField(field))) field.blur();
    const snapshot = snapshotRef.current;
    if (!snapshot || untouchedRef.current === null || !editorSnapshotChanged(untouchedRef.current, snapshot)) return;
    const sentNow = Boolean(before && editorSnapshotChanged(before, snapshot));
    if (!hasUnsavedChanges && !saving && !sentNow) return;
    keepDraft(storage, key, { session: sessionOf(), at: Date.now(), saving: saving && !sentNow, snapshot });
  });
  useEffect(() => {
    const onPageHide = () => {
      setPageLeaving(true);
      keep(true);
    };
    const onPageShow = () => setPageLeaving(false);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") keep(false);
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      setPageLeaving(false);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Saved: the draft has nothing more to say.
  useEffect(() => {
    const storage = draftStorage();
    if (enabled && saveStatus === "saved" && storage && sessionRef.current) dropDrafts(storage, key, sessionRef.current, Date.now());
  }, [enabled, key, saveStatus]);

  const discard = () => {
    const storage = draftStorage();
    if (storage && offer) dropDrafts(storage, key, offer.draft.session, Date.now());
    setOffer(null);
  };

  const restore = () => {
    if (!offer) return;
    const storage = draftStorage();
    replaceDocument(offer.draft.snapshot);
    // Still in the browser until the document is saved: a second reload would lose it otherwise.
    if (storage) {
      dropDrafts(storage, key, offer.draft.session, Date.now());
      keepDraft(storage, key, { ...offer.draft, session: sessionOf(), at: Date.now(), saving: false });
    }
    setOffer(null);
  };

  /** «Salir sin guardar»: the person chose to leave the changes. */
  const forget = () => {
    const storage = draftStorage();
    if (storage && sessionRef.current) dropDrafts(storage, key, sessionRef.current, Date.now());
  };

  return { offer, discard, forget, restore };
}
