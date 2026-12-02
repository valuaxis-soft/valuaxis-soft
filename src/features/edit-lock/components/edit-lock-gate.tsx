"use client";

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { EDIT_LOCK_BEAT_MS, EDIT_LOCK_IDLE_MS, type EditLockAnswer, type EditLockHolder, type EditLockObject } from "../edit-lock";
import {
  EditLockUnreachableError, answerOtherTabs, askEditLock, leaveEditLock, letOtherTabSave, onEditRefused, placeBefore, rememberPlace,
  reloadKeepingDraft, setEditPaused, tellOtherTabs,
} from "../edit-lock-client";
import { EditLockScreen, type EditLockStop } from "./edit-lock-screen";

/** A soft leave waits this long: a remount right after (React in development) is not one. */
const LEAVE_WAIT_MS = 60;
const RETRY_MS = 4_000;
const leaving = new Map<string, number>();

/**
 * The door of the editor: its content is there only for whoever is inside
 * (edit-lock.ts). Whoever finds it taken sees who is inside instead; a page
 * that loses its place keeps its content, inert and covered, so nothing that
 * was written is lost.
 */
export function EditLockGate({
  object,
  id,
  enabled,
  initialHolder,
  title,
  previewHref,
  backHref,
  backLabel,
  canRelease,
  children,
}: {
  object: EditLockObject;
  id: string;
  /** Not concluded and with permission to edit; a read-only page takes no lock. */
  enabled: boolean;
  /** Who was inside when the page was read. */
  initialHolder: EditLockHolder | null;
  /** The valuation's or template's name, said on the screen. */
  title: string;
  previewHref: string | null;
  backHref: string;
  backLabel: string;
  /** Administers the firm. */
  canRelease: boolean;
  children: ReactNode;
}) {
  const [stop, setStop] = useState<EditLockStop | null>(initialHolder && !initialHolder.sameUser ? { kind: "taken", holder: initialHolder, paused: false } : null);
  const [inside, setInside] = useState(false);
  const [pending, setPending] = useState(false);
  // Confirmed once: from there the content stays on the page, whatever happens.
  const [entered, setEntered] = useState(false);
  const insideRef = useRef(false);
  const activityRef = useRef(0);
  const placeRef = useRef<string | null | undefined>(undefined);
  // As the page was opened: a refresh of the page does not open it again.
  const [startsTaken] = useState(initialHolder !== null && !initialHolder.sameUser);
  const target = { object, id };

  const goInside = () => {
    insideRef.current = true;
    setInside(true);
    setEntered(true);
    setStop(null);
    setEditPaused(target, false);
    rememberPlace(target, false);
  };
  const pause = (next: EditLockStop) => {
    insideRef.current = false;
    setInside(false);
    setEditPaused(target, true);
    setStop(next);
  };

  /** What a heartbeat, or the first entry, found. */
  const apply = (answer: EditLockAnswer, first: boolean) => {
    if (answer.state === "inside") {
      if (!first && answer.changed) pause({ kind: "changed" });
      else goInside();
    } else if (answer.state === "taken") pause({ kind: "taken", holder: answer.holder, paused: !first });
    else if (answer.state === "released") pause({ kind: "released", by: answer.by });
    else if (insideRef.current || first) pause({ kind: "closed" });
  };

  const enter = useEffectEvent(async () => {
    try {
      if (placeRef.current === undefined) placeRef.current = placeBefore(target);
      apply(await askEditLock(target, { action: "entrar", previous: placeRef.current }), !entered);
    } catch (error) {
      pause({ kind: "unreachable", message: error instanceof EditLockUnreachableError ? error.message : "No pudimos revisar quién está dentro." });
    }
  });

  const beat = useEffectEvent(async () => {
    if (!insideRef.current || Date.now() - activityRef.current > EDIT_LOCK_IDLE_MS) return;
    try {
      const answer = await askEditLock(target, { action: "latir" });
      if (insideRef.current) apply(answer, false);
    } catch {
      // A slow or lost connection: the next one says. Meanwhile the server decides at each save.
    }
  });

  const leave = useEffectEvent((goingAway: boolean) => {
    if (!insideRef.current) return;
    if (goingAway) rememberPlace(target, true);
    leaveEditLock(target, goingAway);
  });

  // Enters on opening, and leaves when the editor is left for another page of the app.
  useEffect(() => {
    if (!enabled || startsTaken) return;
    const key = `${object}:${id}`;
    window.clearTimeout(leaving.get(key));
    leaving.delete(key);
    activityRef.current = Date.now();
    const timer = window.setTimeout(() => void enter(), 0);
    return () => {
      window.clearTimeout(timer);
      const wasInside = insideRef.current;
      setEditPaused({ object, id }, false);
      if (wasInside) leaving.set(key, window.setTimeout(() => leaveEditLock({ object, id }, false), LEAVE_WAIT_MS));
    };
  }, [enabled, object, id, startsTaken]);

  // Beats while inside, at once on coming back to the page or to the network.
  useEffect(() => {
    if (!enabled) return;
    const interval = window.setInterval(() => void beat(), EDIT_LOCK_BEAT_MS);
    const soon = () => {
      if (document.visibilityState === "visible") void beat();
    };
    const active = () => {
      const idle = Date.now() - activityRef.current > EDIT_LOCK_IDLE_MS;
      activityRef.current = Date.now();
      if (idle) void beat();
    };
    const onPageHide = () => leave(true);
    const onPageShow = (event: PageTransitionEvent) => { if (event.persisted) void beat(); };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const name of events) window.addEventListener(name, active, { capture: true, passive: true });
    document.addEventListener("visibilitychange", soon);
    window.addEventListener("online", soon);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearInterval(interval);
      for (const name of events) window.removeEventListener(name, active, { capture: true });
      document.removeEventListener("visibilitychange", soon);
      window.removeEventListener("online", soon);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [enabled]);

  // The server refused a save, or the person went on in another tab of this browser: said at once.
  const onRefused = useEffectEvent((holder: EditLockHolder) => {
    if (insideRef.current) pause({ kind: "taken", holder, paused: true });
    void beat();
  });
  useEffect(() => (enabled ? onEditRefused({ object, id }, (holder) => onRefused(holder)) : undefined), [enabled, object, id]);
  useEffect(() => (enabled ? answerOtherTabs({ object, id }, () => void beat()) : undefined), [enabled, object, id]);

  // Without connection on opening, it tries again by itself.
  const unreachable = stop?.kind === "unreachable";
  useEffect(() => {
    if (!unreachable) return;
    const timer = window.setInterval(() => void enter(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [unreachable]);

  /** What the buttons of the screen do; once inside, the page is read again, with the draft of what was not saved. */
  const act = async (action: "retry" | "here" | "release") => {
    setPending(true);
    try {
      if (action === "here") await letOtherTabSave(target);
      const answer = await askEditLock(target, action === "here" ? { action: "continuar" } : action === "release" ? { action: "liberar" } : { action: "entrar" });
      if (answer.state === "inside" || answer.state === "closed") {
        if (answer.state === "inside") {
          tellOtherTabs(target);
          rememberPlace(target, true);
          // A page that goes away keeps its place for the reload.
          leaveEditLock(target, true);
        }
        reloadKeepingDraft();
        return;
      }
      apply(answer, !entered);
    } catch (error) {
      setStop((current) => (current ? { ...current, error: error instanceof Error ? error.message : "No pudimos revisar quién está dentro." } : current));
    }
    setPending(false);
  };

  // Nobody was inside when the page was read: the editor is there at once, inert until the server says it is ours.
  const shown = !enabled || entered || (initialHolder === null && stop === null);
  return (
    <>
      {shown ? (
        // `contents`: the editor keeps the layout it has without the gate.
        <div className="contents" inert={enabled && !inside} data-edit-lock={!enabled ? "lectura" : inside ? "dentro" : "pausa"}>{children}</div>
      ) : stop === null ? (
        <div className="grid min-h-dvh place-items-center text-sm text-muted-foreground" role="status">Abriendo…</div>
      ) : null}
      {enabled && stop ? (
        <EditLockScreen
          object={object}
          stop={stop}
          title={title}
          previewHref={previewHref}
          backHref={backHref}
          backLabel={backLabel}
          canRelease={canRelease}
          pending={pending}
          kept={entered}
          onRetry={() => void act("retry")}
          onContinueHere={() => void act("here")}
          onRelease={() => void act("release")}
          onReload={reloadKeepingDraft}
        />
      ) : null}
    </>
  );
}
