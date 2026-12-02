import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { setEditFlush } from "@/features/edit-lock/edit-lock-client";
import { isPageLeavingOnPurpose } from "@/lib/page-leaving";
import { api, EditLockedError, SaveConflictError, SessionExpiredError } from "@/lib/api-client";
import { setSaveMark } from "@/lib/save-marks-client";
import { DOCUMENT_SAVE_KEY } from "@/features/valuations/services/save-marks";
import { lastMutationSavedAt, pendingMutations, pendingMutationsSettled, pendingSaves, subscribePendingMutations } from "@/lib/pending-mutations";
import { updateCompanyHeaderFields } from "@/features/valuations/services/caratula-company-header";
import { hasUntitledConcepts } from "@/features/valuations/services/caratula-blocks";
import {
  describeCaratulaErrors,
  formatMexicanPhone,
  hasCaratulaValidationErrors,
  validateCaratula,
} from "@/features/valuations/services/caratula-validation";
import { buildSectionsPayload, valuationMetaPayload } from "../model/save-payload";
import { isCalculationTypingField, isDocumentTypingField, leavingLinkHref, sendFocusedCalculationField, setLeaveGuard, type PendingExit } from "../model/navigation-guard";
import { errorCodeOf, isSaveShortcut, saveStateOf, shouldAutosave, statusAfterSave } from "../model/save-status";
import { editorSnapshotChanged } from "../model/editor-history";
import type { EditorState } from "./use-editor-state";
import type { AppSection } from "@/features/valuations/model";

/**
 * Saving the editor document: validation, the full save request, the save
 * status, the unsaved-changes guards (tab close, the browser's Atrás, links of
 * the app and the exit dialog) and the session-expired dialog.
 */
export function useValuationSave({
  autosaveDelayMs,
  canEdit,
  editor,
  onLiveFormulas,
  saveDocument,
  exitHref = "/dashboard",
  onExitWithoutSaving,
  setActiveSectionId,
  saveMark = null,
  valuationId,
}: {
  /**
   * Saves the sections somewhere else than a valuation: «Editar plantilla»
   * saves the template's document. The carátula's form (client, folio,
   * signatures) is not part of a template, so it is not checked.
   */
  saveDocument?: { save: (sections: AppSection[]) => Promise<void>; savedMessage: string };
  /** Where «Atrás» and «Guardar y salir» go. */
  exitHref?: string;
  /** «Salir sin guardar»: the changes are left, also the copy kept in the browser. */
  onExitWithoutSaving?: () => void;
  /** The appraiser's autosave wait (Mi cuenta → Autoguardado); null: off. */
  autosaveDelayMs: number | null;
  canEdit: boolean;
  editor: Pick<
    EditorState,
    | "caratula"
    | "meta"
    | "saveStatus"
    | "savedSnapshotRef"
    | "sections"
    | "setBaselineUnsaved"
    | "setCaratula"
    | "setSaveStatus"
    | "setSections"
    | "snapshotRef"
  >;
  setActiveSectionId: (sectionId: string) => void;
  /** The calculations the server saved again because their fields read the document (live-formulas.service.ts). */
  onLiveFormulas?: (owners: string[]) => void;
  /** The mark of the document as it was opened (services/save-marks.ts). */
  saveMark?: number | null;
  valuationId: string | null;
}) {
  const router = useRouter();
  const {
    caratula: shownCaratula,
    meta: shownMeta,
    saveStatus,
    savedSnapshotRef,
    sections: shownSections,
    setBaselineUnsaved,
    setCaratula,
    setSaveStatus,
    setSections,
    snapshotRef,
  } = editor;
  // Where the appraiser was going when the editor asked about the changes; null: the dialog is closed.
  const [pendingExit, setPendingExit] = useState<PendingExit | null>(null);
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);

  const saving = saveStatus === "saving";
  const hasUnsavedChanges = saveStatus === "dirty" || saveStatus === "error";
  // A calculation panel saving on its own (a comparable, a factor) still on its way: leaving now would lose it.
  const panelSaving = useSyncExternalStore(subscribePendingMutations, pendingMutations, () => 0) > 0;
  // What the calculations save on their own shows on the save button too, for long enough to be seen.
  const calculationSaving = useShownFor(useSyncExternalStore(subscribePendingMutations, pendingSaves, () => 0) > 0, SAVING_SHOWN_MS);
  const calculationSavedAt = useSyncExternalStore(subscribePendingMutations, lastMutationSavedAt, () => null);
  const [documentSavedAt, setDocumentSavedAt] = useState<number | null>(null);
  // A field of a panel typed in and still focused: it sends what it holds when it is left, so leaving from it
  // (the back arrow without taking the focus, Atrás, the command palette) lost it without asking (27 Nov 2026).
  const [unsentField, setUnsentField] = useState(false);
  const unsentRef = useRef(false);
  useEffect(() => {
    // Marked once per typing, in a task of its own: a render of the editor inside the field's input event,
    // before the field's own onChange, wrote its old value back and the first letter typed was lost.
    const mark = (unsent: boolean) => window.setTimeout(() => {
      if (unsentRef.current === unsent) return;
      unsentRef.current = unsent;
      setUnsentField(unsent);
    }, 0);
    // A field of the document that wrote it as it was typed left nothing to send: only those that did not count.
    let documentBefore: typeof snapshotRef.current = null;
    const beforeInput = () => { documentBefore = snapshotRef.current; };
    const onInput = (event: Event) => {
      if (unsentRef.current) return;
      if (isCalculationTypingField(event.target)) mark(true);
      else if (isDocumentTypingField(event.target) && snapshotRef.current === documentBefore) mark(true);
    };
    // Left, the field sends it: by the next task it is on its way, and `panelSaving` holds the editor from there.
    const onFocusOut = (event: FocusEvent) => {
      if (isCalculationTypingField(event.target) || isDocumentTypingField(event.target)) mark(false);
    };
    // Bubbling, after React has handled the event in its root.
    document.addEventListener("beforeinput", beforeInput);
    document.addEventListener("input", onInput);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("beforeinput", beforeInput);
      document.removeEventListener("input", onInput);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, [snapshotRef]);
  /** Leaving now loses work: the editor asks first, wherever the appraiser goes. */
  const mustAskBeforeLeaving = hasUnsavedChanges || panelSaving || unsentField;

  // Closing or reloading the tab with unsaved changes asks for confirmation.
  useEffect(() => {
    if (!mustAskBeforeLeaving) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!isPageLeavingOnPurpose()) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [mustAskBeforeLeaving]);

  // The browser's (or the installed app's) Atrás is a client navigation that beforeunload does not see: it
  // went back to the dashboard and the changes were lost (video 6.2, 05:44). With changes pending the editor
  // puts a copy of its own page on top of the history; Atrás takes that copy off, the page stays, and the
  // editor asks. The copy stays after a save: Atrás then goes on by itself.
  const historyGuardRef = useRef(false);
  const leavingRef = useRef(false);
  useEffect(() => {
    if (!mustAskBeforeLeaving || historyGuardRef.current) return;
    window.history.pushState(window.history.state, "", window.location.href);
    historyGuardRef.current = true;
  }, [mustAskBeforeLeaving]);
  const onHistoryBack = useEffectEvent(() => {
    if (!historyGuardRef.current || leavingRef.current) return;
    if (!mustAskBeforeLeaving) {
      historyGuardRef.current = false;
      window.history.back();
      return;
    }
    // Back on top, so a second Atrás while the dialog is open asks again instead of leaving.
    window.history.pushState(window.history.state, "", window.location.href);
    setPendingExit({ kind: "back" });
  });
  useEffect(() => {
    const listener = () => onHistoryBack();
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  }, []);

  // A link of the app (a menu, a toast, a page linked from the editor) asks the same, before the router sees the click.
  const onDocumentClick = useEffectEvent((event: MouseEvent) => {
    if (!mustAskBeforeLeaving || leavingRef.current) return;
    const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    const href = leavingLinkHref(event, anchor, window.location);
    if (!href) return;
    event.preventDefault();
    event.stopPropagation();
    setPendingExit({ kind: "push", href });
  });
  useEffect(() => {
    const listener = (event: MouseEvent) => onDocumentClick(event);
    document.addEventListener("click", listener, true);
    return () => document.removeEventListener("click", listener, true);
  }, []);

  // What this tab opened: a save of another one since is not written over without asking.
  useEffect(() => {
    if (valuationId) setSaveMark(valuationId, DOCUMENT_SAVE_KEY, saveMark);
  }, [saveMark, valuationId]);
  // Asked once by the autosave; from there, «Guardar cambios» asks again.
  const conflictRef = useRef(false);

  // Autosave stays quiet about validation problems it already reported once.
  const autosaveWarnedRef = useRef(false);

  /**
   * Saves the document. `automatic` saves do not jump to the carátula or toast
   * on success; they report a validation problem once and wait for the user.
   */
  const handleSave = async (options: { automatic?: boolean } = {}) => {
    if (!canEdit) return false;
    const automatic = options.automatic === true;
    if (automatic && conflictRef.current) return false;
    // The document as it is now, not as this render saw it: what was written since (a table's header sent by leaving
    // it to save) would be put back as it was.
    const current = snapshotRef.current ?? { caratula: shownCaratula, meta: shownMeta, sections: shownSections };
    const { caratula, meta, sections } = current;
    const caratulaSection = sections.find((section) => section.id === "caratula");
    // Name the fields: "revisa los campos marcados" left the user looking for what stopped the save.
    const caratulaErrors = validateCaratula(caratula, meta);
    const validationError = hasUntitledConcepts(caratulaSection?.blocks ?? [])
      ? "No se guardó: en la carátula hay campos sin título."
      : !saveDocument && hasCaratulaValidationErrors(caratulaErrors)
        ? `No se guardó. Corrige en la carátula: ${describeCaratulaErrors(caratulaErrors)}`
        : null;
    if (validationError) {
      if (automatic) {
        if (!autosaveWarnedRef.current) {
          autosaveWarnedRef.current = true;
          toast.warning(`Guardado automático en pausa. ${validationError}`);
        }
        return false;
      }
      setActiveSectionId("caratula");
      setSaveStatus("error");
      toast.error(validationError);
      return false;
    }
    autosaveWarnedRef.current = false;
    const telefonoEmpresa = formatMexicanPhone(caratula.telefonoEmpresa);
    const caratulaForSave = { ...caratula, telefonoEmpresa };
    const sectionsForSave = updateCompanyHeaderFields(sections, { telefonoEmpresa });
    const sentSnapshot = { caratula: caratulaForSave, meta, sections: sectionsForSave };
    snapshotRef.current = sentSnapshot;
    setCaratula(caratulaForSave);
    setSections(sectionsForSave);
    setSaveStatus("saving");
    try {
      if (saveDocument) {
        await saveDocument.save(sectionsForSave);
      } else if (valuationId) {
        const sectionsPayload = buildSectionsPayload(sectionsForSave);
        // One request: the full save updates the metadata and the sections together.
        const saved = await api.valuations.saveFull(valuationId, {
          ...valuationMetaPayload(meta),
          // The carátula's «Título del bien» is the valuation's: left empty, it keeps the one it has.
          ...(caratula.tituloInmueble.trim() ? { title: caratula.tituloInmueble.trim() } : {}),
          sections: sectionsPayload,
          caratula: caratulaForSave,
        });
        const liveFormulas = saved?.liveFormulas;
        if (Array.isArray(liveFormulas) && liveFormulas.length) onLiveFormulas?.(liveFormulas.map(String));
      } else {
        throw new Error("Primero crea el avaluo desde el formulario de alta.");
      }
      if (!automatic) toast.success(saveDocument?.savedMessage ?? "Avalúo guardado correctamente");
      conflictRef.current = false;
      savedSnapshotRef.current = sentSnapshot;
      // What the editor started from is on the server too, unless something settled it again meanwhile.
      if (snapshotRef.current === sentSnapshot) setBaselineUnsaved(false);
      setDocumentSavedAt(Date.now());
      setSaveStatus(statusAfterSave(sentSnapshot, snapshotRef.current));
      return true;
    } catch (err) {
      setSaveStatus("error");
      if (err instanceof SessionExpiredError) {
        setSessionExpiredOpen(true);
        return false;
      }
      // Its page says who is inside, and the document waits here as it is.
      if (err instanceof EditLockedError) return false;
      if (err instanceof SaveConflictError) {
        conflictRef.current = true;
        toast.warning("Tus cambios siguen sin guardarse.", { description: "Este avalúo se guardó en otro lado. Guarda de nuevo para elegir qué hacer.", duration: 15_000, id: "save-conflict" });
        return false;
      }
      const message = err instanceof Error ? err.message : "Error desconocido";
      // The server's code («Código: G-7KX3QF») stays on screen and can be copied, to send it as is.
      const code = errorCodeOf(message);
      toast.error(`Error al guardar: ${message}`, code ? {
        duration: 30_000,
        action: { label: "Copiar código", onClick: () => void navigator.clipboard?.writeText(code).catch(() => undefined) },
      } : undefined);
      return false;
    }
  };

  /** «Guardar cambios» and Ctrl+S: what a focused field still holds is sent first, and the focus goes back to it. */
  const saveNow = async () => {
    const field = document.activeElement;
    if (await sendFocusedCalculationField() && field instanceof HTMLElement && field.isConnected && document.activeElement === document.body) field.focus({ preventScroll: true });
    return handleSave();
  };

  // Ctrl+S (⌘S on a Mac) is the "Guardar" button, not the browser's "Guardar página".
  const saveFromShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!canEdit || !isSaveShortcut(event)) return;
    event.preventDefault();
    if (!saving) void saveNow();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => saveFromShortcut(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // Going on in another tab of this browser: what this one has is saved first (features/edit-lock).
  const flushForOtherTab = useEffectEvent(async () => {
    if (!canEdit) return;
    await sendFocusedCalculationField();
    if (hasUnsavedChanges) await handleSave({ automatic: true });
    await pendingMutationsSettled();
  });
  useEffect(() => setEditFlush(() => flushForOtherTab()), []);

  // Save automatically a few seconds after the last edit.
  const autosave = useEffectEvent(() => {
    void handleSave({ automatic: true });
  });
  const autosaveEnabled = shouldAutosave({
    saveStatus, canEdit, valuationId: valuationId ?? (saveDocument ? "documento" : null), sessionExpired: sessionExpiredOpen, delayMs: autosaveDelayMs,
  });
  useEffect(() => {
    if (!autosaveEnabled || autosaveDelayMs === null) return;
    const timer = window.setTimeout(autosave, autosaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [autosaveDelayMs, autosaveEnabled, shownCaratula, shownMeta, shownSections]);

  /** Goes where the appraiser was going, without asking again. */
  const leave = (exit: PendingExit) => {
    leavingRef.current = true;
    setPendingExit(null);
    if (exit.kind === "back") {
      // The copy the guard put back on top, the editor's own page, and then the page before it.
      window.history.go(-2);
      return;
    }
    // In place of the guard's copy of this page, so Atrás from there does not land on the editor twice.
    if (historyGuardRef.current) router.replace(exit.href);
    else router.push(exit.href);
  };

  // A page of the app that navigates from code (the command palette) asks the editor first, as a link does.
  const onLeaveRequest = useEffectEvent((href: string) => {
    if (!mustAskBeforeLeaving || leavingRef.current) return false;
    setPendingExit({ kind: "push", href });
    return true;
  });
  useEffect(() => setLeaveGuard((href) => onLeaveRequest(href)), []);

  const handleExit = () => {
    if (mustAskBeforeLeaving) {
      setPendingExit({ kind: "push", href: exitHref });
      return;
    }
    leave({ kind: "push", href: exitHref });
  };

  const handleSaveAndExit = async () => {
    const exit = pendingExit;
    // A field still holding what was typed sends it first (the dialog usually took the focus already).
    const before = snapshotRef.current;
    await sendFocusedCalculationField();
    const sent = Boolean(before && snapshotRef.current && editorSnapshotChanged(before, snapshotRef.current));
    const ok = !(hasUnsavedChanges || sent) || (await handleSave());
    // What the calculation panels were still saving arrives before leaving.
    await pendingMutationsSettled();
    if (ok && exit) leave(exit);
  };

  const exitWithoutSaving = () => {
    onExitWithoutSaving?.();
    if (pendingExit) leave(pendingExit);
  };

  const savedAt = Math.max(documentSavedAt ?? 0, calculationSavedAt ?? 0) || null;
  const saveState = saveStateOf({ saveStatus, unsentField, calculationSaving, savedAt });

  const setExitDialogOpen = (open: boolean) => {
    if (!open) setPendingExit(null);
  };

  return {
    exitDialogOpen: pendingExit !== null,
    exitWithoutSaving,
    handleExit,
    handleSave,
    handleSaveAndExit,
    hasUnsavedChanges,
    pendingExit,
    savedAt,
    saveNow,
    saveState,
    saving,
    sessionExpiredOpen,
    setExitDialogOpen,
    setSessionExpiredOpen,
  };
}

/** How long «Guardando…» shows at least: a calculation saves in an instant, and it was never seen. */
const SAVING_SHOWN_MS = 700;

/** True while `active` is, and for `ms` more. */
function useShownFor(active: boolean, ms: number): boolean {
  const [shown, setShown] = useState(active);
  if (active && !shown) setShown(true);
  useEffect(() => {
    if (active || !shown) return;
    const timer = window.setTimeout(() => setShown(false), ms);
    return () => window.clearTimeout(timer);
  }, [active, ms, shown]);
  return active || shown;
}
