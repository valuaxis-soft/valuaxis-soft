import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { withAnnexesLast } from "@/features/valuations/services/document-structure";

import type { ValuationMeta } from "@/features/valuations/services/valuation-constants";
import type { AppSection, Block, CaratulaFormData } from "@/features/valuations/model";
import { updateCompanyHeaderFields } from "@/features/valuations/services/caratula-company-header";
import type { ValuationDetail } from "@/features/valuations/repositories/valuation.repository";
import type { SaveStatus } from "@/features/valuations/components/feedback/save-status-indicator";
import { applyMetaPatchToCaratula } from "@/features/valuations/components/workspace/valuation-caratula-state";
import {
  EDITOR_HISTORY_LIMIT,
  TEXT_EDIT_GROUP_MS,
  editorSnapshotChanged,
  editorSnapshotEquals,
  emptyEditorHistory,
  locateEditorChange,
  settlesBaseline,
  textEditGroupKey,
  type EditorFocus,
  type EditorHistory,
  type EditorHistoryOptions,
  type EditorSnapshot,
} from "../model/editor-history";
import {
  caratulaFromValuation,
  initialMetaFor,
  initialSectionsFor,
  initialSectionsFromDocument,
} from "../model/initial-hydration";
import { settledSnapshot } from "../model/settled-snapshot";
import { withOpeningSigners } from "@/features/valuations/calculation/conclusion-document";
import { withCaratulaFreeBlockOrder } from "@/features/valuations/services/caratula-blocks";
import { normalizeEditorSections } from "../model/section-numbering";
import { headerDatesOf, withHeaderDates } from "@/features/valuations/services/header-dates";
import { INTANGIBLE_REFUSAL_MESSAGE, withIntangibleTitlesRefused } from "@/features/valuations/services/intangible-labels";
import { withArrangedPhotos } from "@/features/valuations/services/photo-layout";
import { NEW_SECTION_TITLE } from "@/features/valuations/services/section-edit-operations";

/**
 * Editor document state (meta, sections, carátula), its undo/redo history and
 * the save status that tracks whether it differs from the last saved snapshot.
 */
export function useEditorState({
  canEdit,
  initialValuation,
  initialDocument,
  valuationId,
}: {
  canEdit: boolean;
  initialValuation?: ValuationDetail | null;
  /** A template's document («Editar plantilla»): the editor starts from it instead of a valuation. */
  initialDocument?: AppSection[] | null;
  valuationId: string | null;
}) {
  const [meta, setMeta] = useState<ValuationMeta>(initialMetaFor(initialValuation));
  const [sections, setSections] = useState<AppSection[]>(() => (initialDocument
    ? initialSectionsFromDocument(initialDocument.map(withCaratulaFreeBlockOrder))
    // Read only, it shows what was saved. To edit, the subject's photographs open in the rows they print (photo-layout.ts).
    : canEdit ? withArrangedPhotos(withOpeningSigners(initialSectionsFor(initialValuation), initialValuation?.caratula?.firmas ?? [])) : initialSectionsFor(initialValuation)));
  const [caratula, setCaratula] = useState<CaratulaFormData>(() =>
    caratulaFromValuation(
      initialValuation,
      initialMetaFor(initialValuation),
      sections,
    ),
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  // The document holds a baseline change (EditorHistoryOptions.baseline) the server does not have yet.
  const [baselineUnsaved, setBaselineUnsaved] = useState(false);

  const snapshotRef = useRef<EditorSnapshot | null>(null);
  const historyRef = useRef<EditorHistory>(emptyEditorHistory());
  const savedSnapshotRef = useRef<EditorSnapshot | null>(null);
  // Mirrors whether historyRef has past/future entries so render never reads the ref.
  const [historyAvailability, setHistoryAvailability] = useState({ past: false, future: false });
  const syncHistoryAvailability = () => {
    const past = historyRef.current.past.length > 0;
    const future = historyRef.current.future.length > 0;
    setHistoryAvailability((current) =>
      current.past === past && current.future === future ? current : { past, future },
    );
  };

  // Lazy ref initialization (null-check pattern allowed during render).
  if (snapshotRef.current === null) {
    snapshotRef.current = { caratula, meta, sections };
  }
  if (savedSnapshotRef.current === null) {
    savedSnapshotRef.current = { caratula, meta, sections };
  }

  // Reset undo/redo availability when switching valuations (adjusted during render);
  // the history refs themselves are reset in the effect below.
  const [historyValuationId, setHistoryValuationId] = useState(valuationId);
  if (historyValuationId !== valuationId) {
    setHistoryValuationId(valuationId);
    setHistoryAvailability({ past: false, future: false });
  }

  const canUndo = canEdit && historyAvailability.past;
  const canRedo = canEdit && historyAvailability.future;

  const applyEditorSnapshot = (snapshot: EditorSnapshot) => {
    snapshotRef.current = snapshot;
    setMeta(snapshot.meta);
    setSections(snapshot.sections);
    setCaratula(snapshot.caratula);
  };

  const pushEditorHistory = (snapshot: EditorSnapshot, options?: EditorHistoryOptions) => {
    const now = Date.now();
    const history = historyRef.current;
    const groupKey = options?.groupKey;
    const groupWithPrevious = Boolean(
      groupKey &&
      history.lastGroupKey === groupKey &&
      now - history.lastPushedAt <= TEXT_EDIT_GROUP_MS,
    );

    history.lastGroupKey = groupKey ?? null;
    history.lastPushedAt = now;
    history.future = [];

    if (groupWithPrevious) {
      syncHistoryAvailability();
      return;
    }

    history.past = [...history.past, { snapshot, focus: options?.focus }].slice(-EDITOR_HISTORY_LIMIT);
    syncHistoryAvailability();
  };

  const updateEditorState = (
    updater: (current: EditorSnapshot) => EditorSnapshot,
    options?: EditorHistoryOptions,
  ) => {
    const current = snapshotRef.current ?? { caratula, meta, sections };
    // The formulas and what is linked follow every change of the document.
    const next = settledSnapshot(current, updater(current));
    if (!editorSnapshotChanged(current, next)) return;
    // Nothing pending: the change is where the editor starts from, not a change to save now.
    if (settlesBaseline(options, current, savedSnapshotRef.current)) {
      savedSnapshotRef.current = next;
      applyEditorSnapshot(next);
      setBaselineUnsaved(true);
      return;
    }
    if (!options?.follows) pushEditorHistory(current, options);
    applyEditorSnapshot(next);
    setSaveStatus("dirty");
  };

  /** Takes back the last change; null when there is none. Says where the change was, to show it. */
  const undoEditorChange = (): AppliedHistoryStep | null => {
    const history = historyRef.current;
    const entry = history.past.at(-1);
    const current = snapshotRef.current;
    if (!entry || !current || !canEdit) return null;
    const previous = entry.snapshot;

    history.past = history.past.slice(0, -1);
    history.future = [{ snapshot: current, focus: entry.focus }, ...history.future].slice(0, EDITOR_HISTORY_LIMIT);
    history.lastGroupKey = null;
    history.lastPushedAt = 0;
    applyEditorSnapshot(previous);
    setSaveStatus(savedSnapshotRef.current && editorSnapshotEquals(previous, savedSnapshotRef.current) ? "saved" : "dirty");
    syncHistoryAvailability();
    return { focus: entry.focus ?? locateEditorChange(current.sections, previous.sections) };
  };

  /** Does again the last change taken back; null when there is none. */
  const redoEditorChange = (): AppliedHistoryStep | null => {
    const history = historyRef.current;
    const entry = history.future[0];
    const current = snapshotRef.current;
    if (!entry || !current || !canEdit) return null;
    const next = entry.snapshot;

    history.future = history.future.slice(1);
    history.past = [...history.past, { snapshot: current, focus: entry.focus }].slice(-EDITOR_HISTORY_LIMIT);
    history.lastGroupKey = null;
    history.lastPushedAt = 0;
    applyEditorSnapshot(next);
    setSaveStatus(savedSnapshotRef.current && editorSnapshotEquals(next, savedSnapshotRef.current) ? "saved" : "dirty");
    syncHistoryAvailability();
    return { focus: entry.focus ?? locateEditorChange(current.sections, next.sections) };
  };

  useEffect(() => {
    snapshotRef.current = { caratula, meta, sections };
  }, [caratula, meta, sections]);

  // Reset history when the valuation changes (not on mount: the lazy ref init
  // above already holds the initial snapshot). Reads the state current at that commit.
  const historyResetValuationIdRef = useRef(valuationId);
  useEffect(() => {
    if (historyResetValuationIdRef.current === valuationId) return;
    historyResetValuationIdRef.current = valuationId;
    historyRef.current = emptyEditorHistory();
    snapshotRef.current = { caratula, meta, sections };
    savedSnapshotRef.current = { caratula, meta, sections };
  }, [valuationId, caratula, meta, sections]);

  /** The whole document, put back from a draft kept in the browser: one step of «Deshacer», to be saved. */
  const replaceDocument = (snapshot: EditorSnapshot) => updateEditorState(() => snapshot);

  const updateMeta = (patch: Partial<ValuationMeta>) => {
    updateEditorState((current) => ({
      ...current,
      caratula: applyMetaPatchToCaratula(current.caratula, patch),
      meta: { ...current.meta, ...patch },
    }), { groupKey: textEditGroupKey("meta", patch) });
  };

  const updateSections = (
    updater: (current: AppSection[]) => AppSection[],
    options?: EditorHistoryOptions,
  ) => {
    updateEditorState((current) => ({
      ...current,
      sections: (() => {
        const written = updater(current.sections);
        if (written === current.sections) return current.sections;
        // No title nor name of a box of values that values intangibles (15 Dec 2026), whatever wrote it: it goes back, and says why.
        const { sections: updatedSections, refused } = withIntangibleTitlesRefused(current.sections, written, NEW_SECTION_TITLE);
        if (refused) toast.error(INTANGIBLE_REFUSAL_MESSAGE, { id: "intangible-title" });
        // Leaf content patches (Concept value/title) don't need structural normalization
        if (options?.normalize === false) return updatedSections;
        const normalized = normalizeEditorSections(updatedSections);
        return normalized;
      })(),
    }), options);
  };

  const updateCaratula = (patch: Partial<CaratulaFormData>, options?: Pick<EditorHistoryOptions, "follows">) => {
    updateEditorState((current) => {
      const nextCaratula = { ...current.caratula, ...patch };
      const syncCompanyHeader =
        patch.tituloInmueble !== undefined ||
        patch.direccionEmpresa !== undefined ||
        patch.telefonoEmpresa !== undefined ||
        patch.correoEmpresa !== undefined ||
        patch.camposEncabezado !== undefined ||
        patch.datosEncabezado !== undefined ||
        patch.tamanoImagenPrincipal !== undefined;

      const sections = syncCompanyHeader
        ? normalizeEditorSections(updateCompanyHeaderFields(current.sections, patch))
        : current.sections;
      // The dates of the body linked to the header follow it (video 7.3).
      const datesChanged = patch.fechaAvaluo !== undefined || patch.fechaVigencia !== undefined || patch.mesesVigencia !== undefined;
      return {
        ...current,
        caratula: nextCaratula,
        sections: datesChanged ? withHeaderDates(sections, headerDatesOf(nextCaratula)) : sections,
      };
    }, { groupKey: textEditGroupKey("caratula", patch), ...options });
  };

  const updateSectionBlocks = (
    sectionId: string,
    updater: (blocks: Block[]) => Block[],
    options?: EditorHistoryOptions,
  ) => {
    updateSections(
      (current) => {
        let changed = false;
        const nextSections = current.map((section) => {
          if (section.id !== sectionId) return section;
          const nextBlocks = updater(section.blocks);
          if (nextBlocks === section.blocks) return section;
          changed = true;
          return { ...section, blocks: nextBlocks };
        });
        return changed ? nextSections : current;
      },
      options,
    );
  };

  const updateSection = (sectionId: string, patch: Partial<AppSection>) => {
    updateSections(
      (current) => {
        const next = current.map((section) => (section.id === sectionId ? { ...section, ...patch } : section));
        // A section made an annex goes to the end, after the chapters; one made a chapter comes before the annexes (audio of 4 Dec 2026, 21:11).
        return patch.documentRole !== undefined ? withAnnexesLast(next) : next;
      },
      { groupKey: textEditGroupKey(`section:${sectionId}`, patch) },
    );
  };

  return {
    baselineUnsaved,
    canRedo,
    canUndo,
    caratula,
    meta,
    redoEditorChange,
    replaceDocument,
    saveStatus,
    savedSnapshotRef,
    sections,
    setBaselineUnsaved,
    setCaratula,
    setSaveStatus,
    setSections,
    snapshotRef,
    undoEditorChange,
    updateCaratula,
    updateMeta,
    updateSection,
    updateSectionBlocks,
    updateSections,
  };
}

export type EditorState = ReturnType<typeof useEditorState>;

/** An undo or a redo that was applied, and where the change it took back (or did again) is. */
export type AppliedHistoryStep = { focus: EditorFocus | null };

/**
 * Ctrl+Z undoes and Ctrl+Y (or Ctrl+Shift+Z) redoes the document's changes,
 * anywhere in the editor but in the fields of a panel with an undo of its own
 * or of the browser (`data-native-undo`). With nothing to undo, the key is the
 * browser's.
 */
export function useEditorHistoryShortcuts({
  canEdit,
  onRedo,
  onUndo,
}: {
  canEdit: boolean;
  onRedo: () => AppliedHistoryStep | null;
  onUndo: () => AppliedHistoryStep | null;
}) {
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (!canEdit || event.defaultPrevented || (!event.ctrlKey && !event.metaKey)) return;
    // A field outside the document (a calculation panel, saved on its own) keeps its own undo.
    if (event.target instanceof Element && event.target.closest("[data-native-undo]")) return;
    const key = event.key.toLowerCase();
    const isUndo = key === "z" && !event.shiftKey;
    const isRedo = key === "y" || (key === "z" && event.shiftKey);
    if (!isUndo && !isRedo) return;
    if ((isUndo ? onUndo() : onRedo()) !== null) event.preventDefault();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
}
