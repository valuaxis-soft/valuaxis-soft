"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Check, FunctionSquare, Search, Trash2, Type, Undo2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AppSection, Block } from "@/features/valuations/model";
import { conceptCellLink, conceptLinkText } from "@/features/valuations/services/cell-links";
import { SIGNERS_PLACE, SIGNER_SEARCH_WORDS, signerEntries } from "@/features/valuations/services/document-signers";
import { useDocumentSigners } from "./document-signers-context";
import { formatConceptValueForDocument } from "@/features/valuations/services/concept-value-format";
import { matchesSearch } from "@/features/valuations/services/link-relations";
import {
  EMPTY_FORMULA_INDEX,
  buildFormulaIndex,
  formulaPlaceGroups,
  cellReferenceText,
  columnLetter,
  conceptReferenceText,
  formulaReferenceHighlights,
  formulaTextProblem,
  isFormulaText,
  withLiveTables,
  withReference,
  type InsertedReference,
  type LiveFormulaTable,
  type FormulaReferenceHighlight,
  type FormulaConceptEntry,
  type FormulaIndex,
  type FormulaTableEntry,
} from "@/features/valuations/services/formula-references";
import { getDisplayColumns } from "@/features/valuations/services/table";
import { evaluateTableFormulas, getCellDisplayValue } from "@/features/valuations/services/table-formula-engine";
import { conceptHasNumericValue } from "@/features/valuations/services/valuation-formulas";
import { cn } from "@/lib/utils";
import { BarHandle, useDraggableBar } from "./draggable-bar";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

/* ================================================================== */
/*  Context — the formula being written and what it can point at       */
/* ================================================================== */

/** The field whose formula is being written. */
type FormulaSession = {
  /** `cell:<table>:<row>:<column>` or `concept:<id>`. */
  fieldKey: string;
  /** Table of the cell being edited; a concept has none. */
  homeTableId?: string;
  /**
   * The formula is only being looked at: its cell was entered and nothing was
   * changed yet, so a click on another cell goes to it, as in a spreadsheet;
   * once it is changed (or the bar is entered) the click writes a reference.
   */
  viewing?: boolean;
  /** What the cell is, in the bar: «FRe, fila 2». */
  label?: string;
  /** The formula the calculation computes the cell with, when it has one. */
  system?: string | null;
  /** Something of the appraiser's stands over the system's formula: it can go back to it. */
  overridden?: boolean;
  /** A figure that is not written here: its formula is shown, with the reason. */
  readOnly?: { text: string; note: string };
};

type FormulaSessionHandlers = {
  insert: (text: string) => void;
  /** Replaces the formula being written with what is typed in the bar. */
  edit: (text: string) => void;
  /**
   * Writes a text of the valuation as the field's value, in place of the
   * formula being written; with `link`, what the text is taken from, for a
   * field that can follow it (a cell, cell-links.ts).
   */
  setText: (text: string, link?: string) => void;
  apply: () => void;
  cancel: () => void;
  /** Empties the field: the calculation's formula comes back, or the formula is taken off. */
  clear: () => void;
  input: () => HTMLElement | null;
};

type FormulaEditing = {
  /** The named values of the valuation. Empty outside the workspace: formulas then read their own table. */
  index: FormulaIndex;
  session: FormulaSession | null;
  begin: (session: FormulaSession, handlers: FormulaSessionHandlers) => void;
  end: (fieldKey: string) => void;
  /** Writes a reference where the caret of the field being edited is. */
  insertReference: (text: string) => void;
  /** The field lost the focus to the value picker: it is not done yet. */
  keepsEditing: () => boolean;
  resume: () => void;
  /** Table id → "rowId:columnId" → color of the reference that covers the cell, in the formula being written. */
  highlights: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** The text of the formula being written, so the cells it names are painted while it is typed. */
  showDraft: (fieldKey: string, text: string) => void;
  /** The tables of the calculation being captured, as the editor shows them. */
  setLiveTables: (tables: LiveFormulaTable[]) => void;
};

const NO_HIGHLIGHTS: ReadonlyMap<string, ReadonlyMap<string, number>> = new Map();

const FormulaEditingContext = createContext<FormulaEditing>({
  index: EMPTY_FORMULA_INDEX,
  session: null,
  begin: () => {},
  end: () => {},
  insertReference: () => {},
  keepsEditing: () => false,
  resume: () => {},
  highlights: NO_HIGHLIGHTS,
  showDraft: () => {},
  setLiveTables: () => {},
});

export const useFormulaEditing = () => useContext(FormulaEditingContext);

const NO_LIVE_TABLES: LiveFormulaTable[] = [];

/** The tables of the calculation the open section captures: the formulas read them as they are on screen. */
export function useLiveFormulaTables(blocks: Block[]) {
  const { setLiveTables } = useFormulaEditing();
  useEffect(() => {
    setLiveTables(blocks.flatMap((block) => [
      ...block.tables.map((table) => ({ blockId: block.id, blockTitle: block.title, table })),
      ...block.apartados.flatMap((apartado) => apartado.tables.map((table) => ({ blockId: block.id, blockTitle: apartado.title || block.title, table }))),
    ]));
  }, [blocks, setLiveTables]);
  useEffect(() => () => setLiveTables([]), [setLiveTables]);
}

/** «Buscar valor» shows only for the formula it was opened for, while that formula is being written. */
export function formulaPickerOpen(openedFor: string | null, session: Pick<FormulaSession, "fieldKey"> | null): boolean {
  return openedFor !== null && session?.fieldKey === openedFor;
}

/**
 * Lets the fields under it write formulas that use any value of the
 * valuation. While one is being written it shows a bar: a click on a cell or
 * a concept writes its reference, and "Buscar valor" lists the values of the
 * sections that are not on screen.
 */
export function FormulaEditingProvider({ sections, children }: { sections: AppSection[]; children: ReactNode }) {
  const documentIndex = useMemo(() => buildFormulaIndex(sections), [sections]);
  const [live, setLive] = useState<LiveFormulaTable[]>(NO_LIVE_TABLES);
  const index = useMemo(() => withLiveTables(documentIndex, live), [documentIndex, live]);
  const setLiveTables = useCallback<FormulaEditing["setLiveTables"]>((tables) => setLive(tables.length ? tables : NO_LIVE_TABLES), []);
  // The bar's own field has the focus: what is written there is being changed.
  const [barActive, setBarActive] = useState(false);
  const [session, setSession] = useState<FormulaSession | null>(null);
  // The field «Buscar valor» was opened for: it belongs to that formula, never to the next one.
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const pickerOpen = formulaPickerOpen(pickerFor, session);
  const [pickerKind, setPickerKind] = useState<PickerKind>("number");
  const [draft, setDraft] = useState<{ fieldKey: string; text: string } | null>(null);
  const handlersRef = useRef<FormulaSessionHandlers | null>(null);
  const keepEditingRef = useRef(false);
  const pickerOpenRef = useRef(false);

  const begin = useCallback<FormulaEditing["begin"]>((next, handlers) => {
    handlersRef.current = handlers;
    setSession((current) => (current && JSON.stringify(current) === JSON.stringify(next) ? current : next));
    // «Buscar valor» of another formula does not come with this one.
    setPickerFor((current) => (current === next.fieldKey ? current : null));
  }, []);
  const end = useCallback<FormulaEditing["end"]>((fieldKey) => {
    // A formula applied from the bar leaves no field waiting to finish.
    keepEditingRef.current = false;
    setSession((current) => (current?.fieldKey === fieldKey ? null : current));
    // Its «Buscar valor» closes with it, also when its field left the screen with it open (an amount in words). It stayed
    // open unseen and took the focus of every «=» after it, which closed them at once (Álvaro, 7 Dec 2026: «se vuelve a
    // cerrar y cerrar y cerrar»).
    setPickerFor((current) => {
      if (current !== fieldKey) return current;
      pickerOpenRef.current = false;
      return null;
    });
  }, []);
  const insertReference = useCallback<FormulaEditing["insertReference"]>((text) => handlersRef.current?.insert(text), []);
  const keepsEditing = useCallback(() => keepEditingRef.current, []);
  const resume = useCallback(() => {
    keepEditingRef.current = false;
  }, []);
  const showDraft = useCallback<FormulaEditing["showDraft"]>((fieldKey, text) => {
    setDraft((current) => (current?.fieldKey === fieldKey && current.text === text ? current : { fieldKey, text }));
  }, []);
  const highlights = useMemo(() => {
    if (!session || draft?.fieldKey !== session.fieldKey) return NO_HIGHLIGHTS;
    const byTable = new Map<string, Map<string, number>>();
    for (const reference of formulaReferenceHighlights(draft.text, index, session.homeTableId)) {
      if (!reference.tableId) continue;
      let cells = byTable.get(reference.tableId);
      if (!cells) byTable.set(reference.tableId, (cells = new Map()));
      // Where references overlap, the first one written keeps the cell, as in a spreadsheet.
      for (const cell of reference.cells) if (!cells.has(cell)) cells.set(cell, reference.color);
    }
    return byTable;
  }, [draft, index, session]);

  const editing = useMemo<FormulaEditing>(
    () => ({
      index,
      // With the caret in the bar the formula is being changed: a click writes its reference.
      session: session?.viewing && barActive ? { ...session, viewing: false } : session,
      begin, end, insertReference, keepsEditing, resume, highlights, showDraft, setLiveTables,
    }),
    [index, session, barActive, begin, end, insertReference, keepsEditing, resume, highlights, showDraft, setLiveTables],
  );

  // The formula being written, in large type, and what is wrong with it while it is typed.
  const draftText = session && draft?.fieldKey === session.fieldKey ? draft.text : null;
  const problem = draftText === null || !isFormulaText(draftText) ? null : formulaTextProblem(draftText);

  const openPicker = (kind: PickerKind) => {
    keepEditingRef.current = true;
    pickerOpenRef.current = true;
    setPickerKind(kind);
    setPickerFor(session?.fieldKey ?? null);
  };
  /** The bar's own field: typing in it writes the formula, as typing in the cell does. */
  const barInputRef = useRef<HTMLInputElement | null>(null);
  const editInBar = (text: string) => {
    // As the bar of a spreadsheet: a number in place of the formula, or nothing, is written too (video 9.3, 13:35: «no me deja
    // borrar el signo igual»).
    handlersRef.current?.edit(text);
    if (session) showDraft(session.fieldKey, text);
  };
  // The bar covers the bottom of the window: the cell it is about is brought above it.
  const barRef = useRef<HTMLDivElement | null>(null);
  // And it moves out of the way by its handle (video 9.16, 13:18).
  const barDrag = useDraggableBar("formula", barRef);
  const sessionKey = session?.fieldKey ?? null;
  useEffect(() => {
    if (!sessionKey) return;
    const frame = window.requestAnimationFrame(() => {
      const field = handlersRef.current?.input()?.getBoundingClientRect();
      const bar = barRef.current?.getBoundingClientRect();
      if (!field || !bar || field.bottom <= bar.top - 8 || field.top >= bar.bottom) return;
      for (let parent = handlersRef.current?.input()?.parentElement ?? null; parent; parent = parent.parentElement) {
        if (parent.scrollHeight <= parent.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(parent).overflowY)) continue;
        parent.scrollTop += field.bottom - bar.top + 24;
        return;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [sessionKey]);

  return (
    <FormulaEditingContext.Provider value={editing}>
      {children}
      {session ? (
        <div
          ref={barRef}
          style={barDrag.style}
          // Over a dialog (the comparable's form) too; under "Buscar valor" while it is open.
          className={cn("fixed inset-x-0 bottom-3 mx-auto grid pointer-events-auto w-[min(64rem,calc(100vw-2rem))] gap-1.5 rounded-xl border-2 border-blue-300 bg-blue-50 px-3 py-2 text-sm text-blue-900 shadow-xl dark:border-blue-500/60 dark:bg-blue-950 dark:text-blue-100", pickerOpen ? "z-40" : "z-[60]")}
          data-formula-bar={session.readOnly ? "read-only" : session.viewing ? "view" : "edit"}
          // The bar is used while the field keeps the focus and the caret; only its own text field takes it.
          onMouseDown={(event) => {
            if (event.target === barInputRef.current) {
              // The field being written does not finish when the focus moves to the bar.
              if (!session.readOnly) keepEditingRef.current = true;
              return;
            }
            event.preventDefault();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <BarHandle handle={barDrag.handle} label="la barra de fórmula" className="-ml-1.5 h-6" />
            <FunctionSquare className="size-5 shrink-0" aria-hidden />
            <strong className="max-w-64 truncate" title={session.label}>{session.label ?? "Fórmula"}</strong>
            {session.readOnly ? (
              <span className="min-w-0 flex-1 text-xs">{session.readOnly.note}</span>
            ) : (
              <>
                <span className="min-w-0 flex-1 text-xs">
                  {session.system && !session.overridden
                    ? "Fórmula del sistema: cámbiala o escribe un valor; lo tuyo entra al cálculo."
                    : session.system && draftText !== null && !isFormulaText(draftText)
                      ? `Valor escrito sobre la fórmula del sistema (${session.system}): cámbialo, o regresa a ella con «Fórmula del sistema».`
                      : session.viewing && !barActive ? "Escribe para cambiarla." : "Haz clic en una celda o en un concepto para usarlo; otro clic sin operador lo cambia."}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => openPicker("number")}>
                    <Search className="size-3.5" /> Buscar valor (número)
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => openPicker("text")}>
                    <Type className="size-3.5" /> Buscar texto
                  </Button>
                  {session.system ? (
                    <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={!session.overridden} title={session.overridden ? `Vuelve a ${session.system}` : "La celda ya lleva la fórmula del sistema"} onClick={() => handlersRef.current?.clear()} data-formula-reset="">
                      <Undo2 className="size-3.5" /> Fórmula del sistema
                    </Button>
                  ) : (
                    <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => handlersRef.current?.clear()} data-formula-remove="">
                      <Trash2 className="size-3.5" /> Borrar
                    </Button>
                  )}
                  <Button type="button" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => handlersRef.current?.apply()}>
                    <Check className="size-3.5" /> Aplicar
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => handlersRef.current?.cancel()}>
                    <X className="size-3.5" /> Cancelar
                  </Button>
                </div>
              </>
            )}
          </div>
          {session.readOnly || draftText !== null ? (
            <input
              ref={barInputRef}
              aria-label="Fórmula"
              spellCheck={false}
              autoComplete="off"
              readOnly={Boolean(session.readOnly)}
              className="w-full rounded-md border border-blue-200 bg-background px-3 py-1.5 font-mono text-base text-foreground outline-none focus:ring-2 focus:ring-blue-500 dark:border-blue-500/40"
              data-formula-text=""
              value={session.readOnly?.text ?? draftText ?? ""}
              // Reached with Tab it would leave the formula open to the next click: only a click enters it.
              tabIndex={-1}
              // Entering the bar is not changing the formula: typing in it is (a click elsewhere then writes a reference; before, it only leaves).
              onKeyDownCapture={(event) => {
                if (event.key.length === 1 || event.key === "Backspace" || event.key === "Delete") setBarActive(true);
              }}
              // A clicked reference is written where the caret of the bar is, not where the cell's was.
              onSelect={(event) => {
                const field = handlersRef.current?.input();
                const { selectionStart, selectionEnd, value } = event.currentTarget;
                if (field instanceof HTMLInputElement && field.value === value) field.setSelectionRange(selectionStart, selectionEnd);
              }}
              onChange={(event) => {
                setBarActive(true);
                editInBar(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== "Escape") return;
                event.preventDefault();
                keepEditingRef.current = false;
                if (event.key === "Enter") handlersRef.current?.apply();
                else handlersRef.current?.cancel();
              }}
              onBlur={(event) => {
                setBarActive(false);
                if (session.readOnly) {
                  end(session.fieldKey);
                  return;
                }
                const field = handlersRef.current?.input() ?? null;
                // Back to the field, or to "Buscar valor": the formula is still being written.
                if (event.relatedTarget === field || pickerOpenRef.current) return;
                keepEditingRef.current = false;
                handlersRef.current?.apply();
              }}
            />
          ) : null}
          {problem ? (
            <p className="rounded-md bg-red-50 px-3 py-1 text-sm font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300" role="status" data-formula-problem="">
              {problem}
            </p>
          ) : null}
          {session.readOnly || (session.viewing && !barActive) ? null : (
            <p className="text-xs text-blue-900/80 dark:text-blue-100/80">
              Operadores + − * / ^ y paréntesis. Funciones: SUMA, PROMEDIO, MIN, MAX (de un rango A1:A5 o una columna B:B), LN, LOG (base 10), RAIZ, POTENCIA, REDONDEAR.
            </p>
          )}
        </div>
      ) : null}
      <FormulaValuePicker
        index={index}
        kind={pickerKind}
        session={session}
        open={pickerOpen}
        onOpenChange={(open) => {
          pickerOpenRef.current = open;
          if (!open) setPickerFor(null);
        }}
        onPick={(text) => {
          handlersRef.current?.insert(text);
          pickerOpenRef.current = false;
          setPickerFor(null);
        }}
        onPickText={(text, link) => {
          pickerOpenRef.current = false;
          setPickerFor(null);
          handlersRef.current?.setText(text, link);
        }}
        returnFocusTo={() => handlersRef.current?.input() ?? null}
      />
    </FormulaEditingContext.Provider>
  );
}

/* ================================================================== */
/*  Field — an input that takes a value or a formula                   */
/* ================================================================== */

type Draft = { text: string; initial: string };

/**
 * What typing `text` leaves in a field that holds `draft` (null: nothing being
 * written) and keeps the formula `stored` (null: none). A draft back is the
 * field's to show and apply; null leaves the text to the field's own handling.
 * A plain number typed over a formula stays a draft: it is the number that
 * replaces the formula when applied, so a field that shows the draft must
 * also let it apply it (while `draftText !== null`, not only `writingFormula`).
 */
export function typedFormulaDraft(draft: Draft | null, text: string, stored: string | null): Draft | null {
  if (draft) {
    // A plain value that was never a formula goes back to the field's own handling.
    if (!isFormulaText(text) && !isFormulaText(draft.initial)) return null;
    return { ...draft, text };
  }
  // Typing over a formula that is showing its result replaces the formula once applied.
  if (stored === null && !isFormulaText(text)) return null;
  return { text, initial: stored ?? "" };
}

/**
 * What applying `draft` sends: what was written when it changed. A lone "="
 * is a formula nobody wrote, and what is left of one that was erased.
 */
export function appliedFormulaDraft(draft: Draft | null): string | null {
  if (!draft || draft.text === draft.initial) return null;
  if (draft.text.trim() === "=") return isFormulaText(draft.initial) && draft.initial.trim() !== "=" ? "" : null;
  return draft.text;
}

const NO_REFERENCES: FormulaReferenceHighlight[] = [];

/**
 * The editing of a field that may hold a formula, as a spreadsheet cell does:
 * focusing it shows the formula, typing "=" starts one, Enter or leaving the
 * field applies it and Escape leaves it as it was. While the text starts with
 * "=", clicks on other cells and concepts write their references into it.
 */
export function useFormulaField({
  fieldKey,
  homeTableId,
  storedFormulaText,
  systemFormulaText = null,
  overridden = false,
  label,
  valueText,
  selectOnClick = true,
  onCommit,
  onLinkedText,
}: {
  fieldKey: string;
  homeTableId?: string;
  /** The formula the field holds, as written with its "=", when it holds one. */
  storedFormulaText: () => string | null;
  /** The formula the calculation computes the field with while nothing is typed in it: entered, the field shows it and it can be changed. */
  systemFormulaText?: string | null;
  /** Something is typed over the system's formula. */
  overridden?: boolean;
  /** What the field is, in the bar. */
  label?: string;
  /**
   * The value the field holds as typed. With a value typed over the system's
   * formula, entering the field shows it in the bar, with «Fórmula del
   * sistema» to go back to the formula (video 9.3).
   */
  valueText?: () => string;
  /**
   * A figure entered with a click is selected, to be replaced by what is typed, as a cell of Excel (the
   * default). False: the caret stays where it is clicked, as in any text field (a concept's value, video 10.4).
   */
  selectOnClick?: boolean;
  /** What was written, when it differs from what the field showed on entering. */
  onCommit: (text: string) => void;
  /** A text of «Buscar texto» the field follows from now on (`link`, cell-links.ts); without it the text is only copied. */
  onLinkedText?: (text: string, link: string) => void;
}) {
  const editing = useFormulaEditing();
  /** What the field shows on being entered: its formula, or the system's while it holds nothing. */
  const shownFormulaText = () => storedFormulaText() ?? (overridden ? null : systemFormulaText);
  const { begin, end, showDraft } = editing;
  const [draft, setDraft] = useState<Draft | null>(null);
  // «Editar fórmula…» and F2: the formula is being changed from the start.
  const [editMode, setEditMode] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const caretRef = useRef<number | null>(null);
  const selectRef = useRef(false);
  /** The reference the last click wrote, while nothing was typed after it. */
  const lastReferenceRef = useRef<InsertedReference | null>(null);
  const writingFormula = draft !== null && isFormulaText(draft.text);
  // A value typed over the system's formula: the bar shows it and leads back to the formula.
  const valueOverSystem = systemFormulaText !== null && overridden && valueText !== undefined;
  // The bar stays while what is written stands in place of a formula (a number typed over it, or nothing).
  const inBar = draft !== null && (writingFormula || isFormulaText(draft.initial) || valueOverSystem);
  const viewing = draft !== null && !editMode && draft.text === draft.initial && draft.initial.trim() !== "=";

  // What the bar's buttons and the clicks on other fields act on: the field as it is now.
  const latestRef = useRef({ draft, onCommit, onLinkedText });
  useEffect(() => {
    latestRef.current = { draft, onCommit, onLinkedText };
  });

  /** Ends the writing and hands back what was written. The blur that follows finds nothing left to apply. */
  const takeDraft = useCallback(() => {
    const current = latestRef.current.draft;
    latestRef.current = { ...latestRef.current, draft: null };
    lastReferenceRef.current = null;
    setDraft(null);
    setEditMode(false);
    return current;
  }, []);
  const commit = useCallback(() => {
    const apply = latestRef.current.onCommit;
    const applied = appliedFormulaDraft(takeDraft());
    if (applied === null) return;
    // The system's own formula written again is the system's: nothing of the appraiser's stands over it.
    apply(systemFormulaText !== null && applied.replace(/\s/g, "") === systemFormulaText.replace(/\s/g, "") ? "" : applied);
  }, [takeDraft, systemFormulaText]);
  const discard = useCallback(() => {
    takeDraft();
    inputRef.current?.blur();
  }, [takeDraft]);

  useEffect(() => {
    if (!inBar) return;
    begin({ fieldKey, homeTableId, viewing, label, system: systemFormulaText, overridden }, {
      insert: (text) => {
        const current = latestRef.current.draft;
        if (!current) return;
        const input = inputRef.current;
        const start = input?.selectionStart ?? current.text.length;
        const next = withReference(current.text, { start, end: input?.selectionEnd ?? start }, text, lastReferenceRef.current);
        lastReferenceRef.current = next.reference;
        caretRef.current = next.reference.end;
        setDraft({ ...current, text: next.text });
      },
      edit: (text) => {
        const current = latestRef.current.draft;
        if (!current) return;
        lastReferenceRef.current = null;
        const next = { ...current, text };
        latestRef.current = { ...latestRef.current, draft: next };
        setDraft(next);
      },
      setText: (text, link) => {
        const { onCommit: apply, onLinkedText: follow } = latestRef.current;
        takeDraft();
        if (link && follow) follow(text, link);
        else apply(text);
        inputRef.current?.blur();
      },
      apply: () => {
        commit();
        inputRef.current?.blur();
      },
      cancel: discard,
      clear: () => {
        const apply = latestRef.current.onCommit;
        takeDraft();
        apply("");
        inputRef.current?.blur();
        end(fieldKey);
      },
      input: () => inputRef.current,
    });
  }, [begin, commit, discard, end, fieldKey, homeTableId, inBar, label, overridden, systemFormulaText, takeDraft, viewing]);
  useEffect(() => {
    if (!inBar) return undefined;
    return () => end(fieldKey);
  }, [end, fieldKey, inBar]);

  // The cells the formula names are painted while it is typed.
  const draftText = draft?.text;
  useEffect(() => {
    if (inBar && draftText !== undefined) showDraft(fieldKey, draftText);
  }, [draftText, fieldKey, inBar, showDraft]);

  // Selected once the field shows the formula, also when a click entered it (its mouse up would place the caret).
  useEffect(() => {
    const input = inputRef.current;
    if (!selectRef.current || !input || draft === null) return;
    selectRef.current = false;
    if (document.activeElement !== input) return;
    input.select();
    const keep = (event: globalThis.MouseEvent) => event.preventDefault();
    input.addEventListener("mouseup", keep, { once: true });
    const timer = window.setTimeout(() => input.removeEventListener("mouseup", keep), 400);
    return () => window.clearTimeout(timer);
  }, [draft]);

  // After a reference is written, the caret goes right after it.
  useEffect(() => {
    const caret = caretRef.current;
    const input = inputRef.current;
    if (caret === null || !input) return;
    caretRef.current = null;
    input.focus();
    input.setSelectionRange(caret, caret);
  }, [draft]);

  return {
    inputRef,
    /** What the input shows while it is being written; null when the field shows its own value. */
    draftText: draft?.text ?? null,
    writingFormula,
    /** The references of the formula being written, with their colors, to paint its text. */
    references: writingFormula && draft ? formulaReferenceHighlights(draft.text, editing.index, homeTableId) : NO_REFERENCES,
    /**
     * Takes what was typed when it is, or was, a formula. False: the field handles it as a plain value.
     * True with a plain number typed over a formula: the field holds it, so Enter, Escape and leaving
     * the field go through `onKeyDown` and `onBlur` while `draftText` is not null, or the number is lost.
     */
    change: (text: string) => {
      // Typing ends the reference a click wrote: the next click adds another.
      lastReferenceRef.current = null;
      // The value over the system's formula is changed in its bar, as a formula is: applied on Enter or on leaving.
      if (draft && valueOverSystem && !isFormulaText(draft.initial)) {
        setDraft({ ...draft, text });
        return true;
      }
      const next = typedFormulaDraft(draft, text, draft ? null : shownFormulaText());
      setDraft(next);
      return next !== null;
    },
    onMouseDown: (event: MouseEvent<HTMLInputElement>) => {
      // A right click opens the field's menu without entering the field: the menu
      // gives the focus back to where it was, and a formula must not start being written by that.
      if (event.button === 2 && document.activeElement !== event.currentTarget) event.preventDefault();
      if (selectOnClick) enterCellOnClick(event);
    },
    onDoubleClick: editCellAtEnd,
    onFocus: (_event?: FocusEvent<HTMLInputElement>) => {
      editing.resume();
      if (draft) return;
      const stored = shownFormulaText();
      if (stored === null) {
        const typed = valueOverSystem ? valueText?.().trim() ?? "" : "";
        if (!typed) return;
        setDraft({ text: typed, initial: typed });
        selectRef.current = true;
        return;
      }
      setDraft({ text: stored, initial: stored });
      // Entered, the whole formula is selected: typing replaces it, as in a spreadsheet; another click places the caret in it.
      selectRef.current = true;
    },
    onBlur: (_event?: FocusEvent<HTMLInputElement>) => {
      if (editing.keepsEditing()) return;
      commit();
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (!draft) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        commit();
        inputRef.current?.blur();
      } else if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        discard();
      } else if (event.key === "F2") {
        event.preventDefault();
        setEditMode(true);
        const end = draft.text.length;
        inputRef.current?.setSelectionRange(end, end);
      }
    },
    /** F2 on a cell that shows its own value: the caret goes to its end, to change it, as in a spreadsheet. */
    onPlainKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "F2") return;
      event.preventDefault();
      editCellAtEnd(event);
    },
    /** Ends the writing with `text` in its place (a value picked from a list), applied as typed, and leaves the field. */
    put: (text: string) => {
      const apply = latestRef.current.onCommit;
      takeDraft();
      apply(text);
      inputRef.current?.blur();
    },
    /** Starts writing a formula in the field, as typing "=" in it does. */
    start: () => {
      setDraft((current) => current ?? { text: shownFormulaText() ?? "=", initial: shownFormulaText() ?? "" });
      setEditMode(true);
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      selectRef.current = false;
      caretRef.current = Math.max(input.value.length, (shownFormulaText() ?? "=").length) + 1;
    },
  };
}

/**
 * A cell entered with a click takes what is typed in place of what it holds,
 * as in a spreadsheet (typing «1» over «3» leaves «1»): it is entered with
 * all of it selected. Once in it, a click places the caret; a double click
 * or F2 goes to the end of it (`editCellAtEnd`).
 */
const FIGURE_OR_FORMULA = /^\s*(=.*|[-+$(]?\s*\$?\s*[\d.,\s]*%?\)?)$/;

export function enterCellOnClick(event: MouseEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  if (event.defaultPrevented || event.button !== 0 || event.detail > 1 || input.disabled || input.readOnly || document.activeElement === input) return;
  // A cell of text keeps the caret where it is clicked: only a figure (or a formula) is replaced by what is typed.
  if (input.inputMode !== "decimal" && !FIGURE_OR_FORMULA.test(input.value)) return;
  // A key pressed or a text written after the click is the appraiser's: nothing is selected again over it. Typed
  // within the frames that follow the click (QA of videos 9.2 and 9.3: 40 ms), its first key was selected and the
  // second wrote over it («47» left «7»).
  let typed = false;
  const stop = () => {
    typed = true;
  };
  // Once the cell is entered and shows what it holds (a formula, the number without its thousands separator).
  const select = () => {
    if (!typed && document.activeElement === input && !editedAtEnd.has(input)) input.select();
  };
  // The click itself is left alone (the table's selection of cells starts with it); the caret it places is not kept.
  const keep = (up: globalThis.MouseEvent) => {
    up.preventDefault();
    select();
  };
  input.addEventListener("mouseup", keep, { once: true });
  input.addEventListener("keydown", stop, { once: true });
  input.addEventListener("beforeinput", stop, { once: true });
  window.setTimeout(() => {
    input.removeEventListener("mouseup", keep);
    input.removeEventListener("keydown", stop);
    input.removeEventListener("beforeinput", stop);
  }, 600);
  window.requestAnimationFrame(() => {
    select();
    window.requestAnimationFrame(select);
  });
}

/** Cells just sent to the end of their text by a double click: the selection of the click before it does not come back. */
const editedAtEnd = new WeakSet<HTMLInputElement>();

/** The caret at the end of the cell's text, to change it from there. */
export function editCellAtEnd(event: { currentTarget: HTMLInputElement }) {
  const input = event.currentTarget;
  const end = input.value.length;
  input.setSelectionRange(end, end);
  editedAtEnd.add(input);
  window.setTimeout(() => editedAtEnd.delete(input), 700);
}

/** The colors references take turns with, in the text of the formula and on the cells they name. */
export const FORMULA_REFERENCE_COLORS = ["#2563eb", "#dc2626", "#9333ea", "#16a34a", "#ea580c", "#db2777", "#0d9488", "#b45309"] as const;

/** A cell painted as the reference that names it is painted in the formula being written. */
export function formulaReferenceCellStyle(color: number | undefined): CSSProperties | undefined {
  if (color === undefined) return undefined;
  const hex = FORMULA_REFERENCE_COLORS[color % FORMULA_REFERENCE_COLORS.length];
  return { boxShadow: `inset 0 0 0 2px ${hex}`, backgroundColor: `${hex}1f` };
}

/**
 * The formula's text with each reference in its color, laid over the field
 * that holds it (whose own text is transparent while a formula is written).
 */
export function FormulaReferenceText({ text, references }: { text: string; references: FormulaReferenceHighlight[] }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const reference of references) {
    if (reference.start > at) parts.push(text.slice(at, reference.start));
    parts.push(
      <span key={reference.start} style={{ color: FORMULA_REFERENCE_COLORS[reference.color % FORMULA_REFERENCE_COLORS.length] }}>
        {text.slice(reference.start, reference.end)}
      </span>,
    );
    at = reference.end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

/**
 * Whether a click here writes a reference into the formula being written
 * elsewhere, and the handler that does it. `fieldKey` is this field's own.
 */
export function useFormulaReferenceTarget(fieldKey: string, referenceText: (homeTableId: string | undefined) => string | null) {
  const editing = useFormulaEditing();
  const active = editing.session !== null && !editing.session.viewing && !editing.session.readOnly && editing.session.fieldKey !== fieldKey;
  return {
    active,
    onMouseDownCapture: active
      ? (event: MouseEvent) => {
          if (event.button !== 0) return;
          // The field being written keeps the focus: the click only writes the reference.
          event.preventDefault();
          event.stopPropagation();
          const text = referenceText(editing.session?.homeTableId);
          if (text) editing.insertReference(text);
        }
      : undefined,
  };
}

/* ================================================================== */
/*  Picker — the values of the whole valuation                         */
/* ================================================================== */

const PICKER_MAX_ROWS = 60;

/** "number": references a formula computes with; "text": a text of the valuation written as the value. */
type PickerKind = "number" | "text";

const PICKER_COPY: Record<PickerKind, { title: string; description: string }> = {
  number: {
    title: "Buscar un valor del avalúo (número)",
    description: "Elige un concepto o abre una tabla y elige una celda: su referencia se escribe en la fórmula.",
  },
  text: {
    title: "Buscar un texto del avalúo",
    description: "Elige un concepto o una celda con texto (por ejemplo, las características de los comparables): se copia como valor de este campo.",
  },
};

/** In a cell of a table, a concept or a signer's datum stays linked; a cell of another table is copied. */
const CELL_TEXT_DESCRIPTION = "Elige un concepto o un dato de quien firma: la celda queda vinculada y cambia cuando cambie el original. Una celda de otra tabla se copia como texto.";

/** The search of «Vincular con…» and «Usar concepto existente»: every word, in any part, accents and capitals aside. */
function matches(query: string, ...texts: string[]) {
  return matchesSearch(texts.join(" "), query);
}

function FormulaValuePicker({
  index,
  kind,
  session,
  open,
  onOpenChange,
  onPick,
  onPickText,
  returnFocusTo,
}: {
  index: FormulaIndex;
  kind: PickerKind;
  session: FormulaSession | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (text: string) => void;
  onPickText: (text: string, link?: string) => void;
  returnFocusTo: () => HTMLElement | null;
}) {
  const [query, setQuery] = useState("");
  const [openTableId, setOpenTableId] = useState<string | null>(null);

  // Section › block › subbloque, in the order of the valuation's sections and of each block as the editor shows it (video 7.3, 5:38).
  const groups = useMemo(() => {
    if (!open) return [];
    const listed = (entry: FormulaConceptEntry | FormulaTableEntry, datum = "") =>
      !entry.removed && matches(query, entry.name, datum, entry.sectionTitle, entry.place.block, entry.place.apartado ?? "");
    return formulaPlaceGroups(
      index.concepts.filter((entry) => `concept:${entry.id}` !== session?.fieldKey
        // A number for a formula (a text like "Jalisco" would only produce #VALOR!); a text, as written.
        && (kind === "number" ? conceptHasNumericValue(entry.concept) : pickableText(entry.concept))
        && listed(entry, formatConceptValueForDocument(entry.concept))),
      index.tables.filter((entry) => entry.table.rows.length > 0 && listed(entry)),
    );
  }, [index, kind, open, query, session?.fieldKey]);

  // The signers' data are texts of the carátula, with no concept of their own (video 8.16, 15:54: «no puedo encontrar al valuador»).
  const signers = useDocumentSigners();
  const signerData = open ? signerEntries(signers.signatures).filter((entry) => matches(query, entry.label, entry.value, entry.signer, SIGNERS_PLACE, SIGNER_SEARCH_WORDS)) : [];
  const conceptId = session?.fieldKey.startsWith("concept:") ? session.fieldKey.slice("concept:".length) : null;
  // A cell follows what it takes (video 9.12, 08:27); a concept is linked with «Vincular con…».
  const inCell = session?.fieldKey.startsWith("cell:") ?? false;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" finalFocus={() => returnFocusTo() ?? true}>
        <DialogHeader>
          <DialogTitle>{PICKER_COPY[kind].title}</DialogTitle>
          <DialogDescription>{kind === "text" && inCell ? CELL_TEXT_DESCRIPTION : PICKER_COPY[kind].description}</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="Buscar por nombre, sección o bloque" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {groups.length === 0 && !signerData.length ? <p className="text-sm text-muted-foreground">No hay valores con ese nombre.</p> : null}
          {signerData.length ? (
            <section className="space-y-1" data-picker-section={SIGNERS_PLACE}>
              <h3 className="sticky top-0 z-10 rounded-md bg-primary px-2 py-1 text-xs font-semibold uppercase tracking-wide text-primary-foreground">{SIGNERS_PLACE}</h3>
              <p className="px-2 text-xs text-muted-foreground">{conceptId ? "El concepto queda vinculado con el dato del valuador." : inCell ? "La celda queda vinculada con el dato del valuador." : "Se copia como texto."}</p>
              {signerData.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  data-picker-signer={entry.key}
                  onClick={() => {
                    onPickText(entry.value, inCell ? entry.key : undefined);
                    if (conceptId) signers.linkDatum(conceptId, entry.key);
                  }}
                >
                  <span className="min-w-0 truncate">{entry.label}</span>
                  <span className="max-w-[55%] truncate text-muted-foreground" title={entry.value}>{entry.value}</span>
                </button>
              ))}
            </section>
          ) : null}
          {groups.map((section) => (
            <section key={section.id} className="space-y-2" data-picker-section={section.title}>
              {/* The section stays in view while its values are scrolled, so it is clear where each one is. */}
              <h3 className="sticky top-0 z-10 rounded-md bg-primary px-2 py-1 text-xs font-semibold uppercase tracking-wide text-primary-foreground">{section.title}</h3>
              {section.places.map((group) => (
              <div key={group.key} className="space-y-1 border-l-2 border-primary/30 pl-2">
              <h4 className="text-xs font-semibold text-foreground" data-picker-place="">
                {group.block.trim() || "Bloque sin título"}
                {group.apartado ? <span className="font-normal text-muted-foreground"> › {group.apartado}</span> : null}
              </h4>
              {group.concepts.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    if (kind === "text") {
                      onPickText(conceptLinkText(entry.concept), inCell ? conceptCellLink(entry.concept) : undefined);
                      return;
                    }
                    const text = conceptReferenceText(index, entry.id);
                    if (text) onPick(text);
                  }}
                >
                  <span className="min-w-0 truncate">{entry.name}</span>
                  <span className="max-w-[45%] truncate tabular-nums text-muted-foreground" title={formatConceptValueForDocument(entry.concept) || undefined}>{formatConceptValueForDocument(entry.concept) || "—"}</span>
                </button>
              ))}
              {group.tables.map((entry) => (
                <div key={entry.id} className="rounded-md border">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left text-sm hover:bg-accent"
                    aria-expanded={openTableId === entry.id}
                    onClick={() => setOpenTableId((current) => (current === entry.id ? null : entry.id))}
                  >
                    <DisclosureChevron open={openTableId === entry.id} className="size-3.5" />
                    <span className="min-w-0 truncate">Tabla: {entry.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{entry.blockTitle}</span>
                  </button>
                  {openTableId === entry.id ? (
                    <PickerTable
                      entry={entry}
                      onPick={(rowId, columnId) => {
                        if (kind === "text") {
                          const value = getCellDisplayValue(entry.table, rowId, columnId, evaluateTableFormulas(entry.table));
                          if (value.trim()) onPickText(value.trim());
                          return;
                        }
                        const text = cellReferenceText(index, entry.id, entry.table, rowId, columnId, session?.homeTableId);
                        if (text) onPick(text);
                      }}
                    />
                  ) : null}
                </div>
              ))}
              </div>
              ))}
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A concept whose value is a text worth copying: written, and not a bare number («250.00 m²» is copied as written). */
function pickableText(concept: FormulaConceptEntry["concept"]) {
  return concept.value.trim() !== "" && !conceptHasNumericValue(concept, { withUnit: false });
}

/** The cells of a table with their letters and numbers; a click picks one. */
function PickerTable({ entry, onPick }: { entry: FormulaTableEntry; onPick: (rowId: string, columnId: string) => void }) {
  const table = entry.table;
  const columns = getDisplayColumns(table);
  const results = evaluateTableFormulas(table);
  const rows = table.rows.slice(0, PICKER_MAX_ROWS);
  return (
    <div className="overflow-x-auto border-t p-2">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="w-6" />
            {columns.map((column, columnIndex) => (
              <th key={column.id} className="border px-1.5 py-1 text-left font-medium">
                <span className="mr-1 font-mono text-[10px] text-muted-foreground">{columnLetter(columnIndex)}</span>
                {column.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row.id}>
              <td className="pr-1 text-right font-mono text-[10px] text-muted-foreground">{rowIndex + 1}</td>
              {columns.map((column) => (
                <td key={column.id} className="border p-0">
                  <button
                    type="button"
                    className={cn("block min-h-6 w-full px-1.5 py-1 text-left hover:bg-blue-100 dark:hover:bg-blue-500/25")}
                    onClick={() => onPick(row.id, column.id)}
                  >
                    {getCellDisplayValue(table, row.id, column.id, results) || " "}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.rows.length > rows.length ? (
        <p className="mt-1 text-[11px] text-muted-foreground">Se muestran las primeras {rows.length} filas; escribe la celda de las demás, por ejemplo [{entry.name}]!A{rows.length + 1}.</p>
      ) : null}
    </div>
  );
}
