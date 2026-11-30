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
import { Check, ChevronDown, ChevronRight, FunctionSquare, Search, Type, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AppSection } from "@/features/valuations/model";
import { SIGNERS_PLACE, SIGNER_SEARCH_WORDS, signerEntries } from "@/features/valuations/services/document-signers";
import { useDocumentSigners } from "./document-signers-context";
import { formatConceptValueForDocument } from "@/features/valuations/services/concept-value-format";
import {
  EMPTY_FORMULA_INDEX,
  buildFormulaIndex,
  cellReferenceText,
  columnLetter,
  conceptReferenceText,
  formulaReferenceHighlights,
  formulaTextProblem,
  isFormulaText,
  withReference,
  type InsertedReference,
  type FormulaReferenceHighlight,
  type FormulaConceptEntry,
  type FormulaIndex,
  type FormulaTableEntry,
} from "@/features/valuations/services/formula-references";
import { getDisplayColumns } from "@/features/valuations/services/table";
import { evaluateTableFormulas, getCellDisplayValue } from "@/features/valuations/services/table-formula-engine";
import { conceptHasNumericValue } from "@/features/valuations/services/valuation-formulas";
import { cn } from "@/lib/utils";

/* ================================================================== */
/*  Context — the formula being written and what it can point at       */
/* ================================================================== */

/** The field whose formula is being written. */
type FormulaSession = {
  /** `cell:<table>:<row>:<column>` or `concept:<id>`. */
  fieldKey: string;
  /** Table of the cell being edited; a concept has none. */
  homeTableId?: string;
};

type FormulaSessionHandlers = {
  insert: (text: string) => void;
  /** Replaces the formula being written with what is typed in the bar. */
  edit: (text: string) => void;
  /** Writes a text of the valuation as the field's value, in place of the formula being written. */
  setText: (text: string) => void;
  apply: () => void;
  cancel: () => void;
  input: () => HTMLInputElement | null;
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
});

export const useFormulaEditing = () => useContext(FormulaEditingContext);

/**
 * Lets the fields under it write formulas that use any value of the
 * valuation. While one is being written it shows a bar: a click on a cell or
 * a concept writes its reference, and "Buscar valor" lists the values of the
 * sections that are not on screen.
 */
export function FormulaEditingProvider({ sections, children }: { sections: AppSection[]; children: ReactNode }) {
  const index = useMemo(() => buildFormulaIndex(sections), [sections]);
  const [session, setSession] = useState<FormulaSession | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerKind, setPickerKind] = useState<PickerKind>("number");
  const [draft, setDraft] = useState<{ fieldKey: string; text: string } | null>(null);
  const handlersRef = useRef<FormulaSessionHandlers | null>(null);
  const keepEditingRef = useRef(false);
  const pickerOpenRef = useRef(false);

  const begin = useCallback<FormulaEditing["begin"]>((next, handlers) => {
    handlersRef.current = handlers;
    setSession((current) => (current?.fieldKey === next.fieldKey && current.homeTableId === next.homeTableId ? current : next));
  }, []);
  const end = useCallback<FormulaEditing["end"]>((fieldKey) => {
    // A formula applied from the bar leaves no field waiting to finish.
    keepEditingRef.current = false;
    setSession((current) => (current?.fieldKey === fieldKey ? null : current));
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
    () => ({ index, session, begin, end, insertReference, keepsEditing, resume, highlights, showDraft }),
    [index, session, begin, end, insertReference, keepsEditing, resume, highlights, showDraft],
  );

  // The formula being written, in large type, and what is wrong with it while it is typed.
  const draftText = session && draft?.fieldKey === session.fieldKey ? draft.text : null;
  const problem = draftText === null ? null : formulaTextProblem(draftText);

  const openPicker = (kind: PickerKind) => {
    keepEditingRef.current = true;
    pickerOpenRef.current = true;
    setPickerKind(kind);
    setPickerOpen(true);
  };
  /** The bar's own field: typing in it writes the formula, as typing in the cell does. */
  const barInputRef = useRef<HTMLInputElement | null>(null);
  const editInBar = (text: string) => {
    // The bar writes a formula: its "=" stays.
    const next = isFormulaText(text) ? text : `=${text.replace(/^\s*/, "")}`;
    handlersRef.current?.edit(next);
    if (session) showDraft(session.fieldKey, next);
  };

  return (
    <FormulaEditingContext.Provider value={editing}>
      {children}
      {session ? (
        <div
          // Over a dialog (the comparable's form) too; under "Buscar valor" while it is open.
          className={cn("fixed inset-x-0 bottom-4 mx-auto grid pointer-events-auto w-[min(56rem,calc(100vw-2rem))] gap-2 rounded-xl border-2 border-blue-300 bg-blue-50 px-4 py-3 text-sm text-blue-900 shadow-xl dark:border-blue-500/60 dark:bg-blue-950 dark:text-blue-100", pickerOpen ? "z-40" : "z-[60]")}
          data-formula-bar=""
          // The bar is used while the field keeps the focus and the caret; only its own text field takes it.
          onMouseDown={(event) => {
            if (event.target === barInputRef.current) {
              // The field being written does not finish when the focus moves to the bar.
              keepEditingRef.current = true;
              return;
            }
            event.preventDefault();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <FunctionSquare className="size-5 shrink-0" />
            <span>
              <strong>Fórmula:</strong> haz clic en una celda o en un concepto para usarlo; otro clic sin operador lo cambia.
            </span>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => openPicker("number")}>
                <Search className="size-4" /> Buscar valor (número)
              </Button>
              <Button type="button" size="sm" variant="outline" className="gap-1" onClick={() => openPicker("text")}>
                <Type className="size-4" /> Buscar texto
              </Button>
              <Button type="button" size="sm" className="gap-1" onClick={() => handlersRef.current?.apply()}>
                <Check className="size-4" /> Aplicar
              </Button>
              <Button type="button" size="sm" variant="ghost" className="gap-1" onClick={() => handlersRef.current?.cancel()}>
                <X className="size-4" /> Cancelar
              </Button>
            </div>
          </div>
          {draftText !== null ? (
            <input
              ref={barInputRef}
              aria-label="Fórmula"
              spellCheck={false}
              autoComplete="off"
              className="w-full rounded-md border border-blue-200 bg-background px-3 py-2 font-mono text-base text-foreground outline-none focus:ring-2 focus:ring-blue-500 dark:border-blue-500/40"
              data-formula-text=""
              value={draftText}
              onChange={(event) => editInBar(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== "Escape") return;
                event.preventDefault();
                keepEditingRef.current = false;
                if (event.key === "Enter") handlersRef.current?.apply();
                else handlersRef.current?.cancel();
              }}
              onBlur={(event) => {
                const field = handlersRef.current?.input() ?? null;
                // Back to the field, or to "Buscar valor": the formula is still being written.
                if (event.relatedTarget === field || pickerOpenRef.current) return;
                keepEditingRef.current = false;
                handlersRef.current?.apply();
              }}
            />
          ) : null}
          {problem ? (
            <p className="rounded-md bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300" role="status" data-formula-problem="">
              {problem}
            </p>
          ) : null}
          <p className="text-xs text-blue-900/80 dark:text-blue-100/80">
            Operadores + − * / ^ y paréntesis. Funciones: SUMA, PROMEDIO, MIN, MAX (de un rango A1:A5 o una columna B:B), LN, LOG (base 10), RAIZ, POTENCIA, REDONDEAR.
          </p>
        </div>
      ) : null}
      <FormulaValuePicker
        index={index}
        kind={pickerKind}
        session={session}
        open={pickerOpen && session !== null}
        onOpenChange={(open) => {
          pickerOpenRef.current = open;
          setPickerOpen(open);
        }}
        onPick={(text) => {
          handlersRef.current?.insert(text);
          pickerOpenRef.current = false;
          setPickerOpen(false);
        }}
        onPickText={(text) => {
          pickerOpenRef.current = false;
          setPickerOpen(false);
          handlersRef.current?.setText(text);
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

/** What applying `draft` sends: what was written when it changed; a lone "=" is a formula nobody wrote. */
export function appliedFormulaDraft(draft: Draft | null): string | null {
  return draft && draft.text !== draft.initial && draft.text.trim() !== "=" ? draft.text : null;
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
  onCommit,
}: {
  fieldKey: string;
  homeTableId?: string;
  /** The formula the field holds, as written with its "=", when it holds one. */
  storedFormulaText: () => string | null;
  /** What was written, when it differs from what the field showed on entering. */
  onCommit: (text: string) => void;
}) {
  const editing = useFormulaEditing();
  const { begin, end, showDraft } = editing;
  const [draft, setDraft] = useState<Draft | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const caretRef = useRef<number | null>(null);
  /** The reference the last click wrote, while nothing was typed after it. */
  const lastReferenceRef = useRef<InsertedReference | null>(null);
  const writingFormula = draft !== null && isFormulaText(draft.text);

  // What the bar's buttons and the clicks on other fields act on: the field as it is now.
  const latestRef = useRef({ draft, onCommit });
  useEffect(() => {
    latestRef.current = { draft, onCommit };
  });

  /** Ends the writing and hands back what was written. The blur that follows finds nothing left to apply. */
  const takeDraft = useCallback(() => {
    const current = latestRef.current.draft;
    latestRef.current = { ...latestRef.current, draft: null };
    lastReferenceRef.current = null;
    setDraft(null);
    return current;
  }, []);
  const commit = useCallback(() => {
    const apply = latestRef.current.onCommit;
    const applied = appliedFormulaDraft(takeDraft());
    if (applied !== null) apply(applied);
  }, [takeDraft]);
  const discard = useCallback(() => {
    takeDraft();
    inputRef.current?.blur();
  }, [takeDraft]);

  useEffect(() => {
    if (!writingFormula) return;
    begin({ fieldKey, homeTableId }, {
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
      setText: (text) => {
        const apply = latestRef.current.onCommit;
        takeDraft();
        apply(text);
        inputRef.current?.blur();
      },
      apply: () => {
        commit();
        inputRef.current?.blur();
      },
      cancel: discard,
      input: () => inputRef.current,
    });
    return () => end(fieldKey);
  }, [begin, commit, discard, end, fieldKey, homeTableId, takeDraft, writingFormula]);

  // The cells the formula names are painted while it is typed.
  const draftText = draft?.text;
  useEffect(() => {
    if (writingFormula && draftText !== undefined) showDraft(fieldKey, draftText);
  }, [draftText, fieldKey, showDraft, writingFormula]);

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
      const next = typedFormulaDraft(draft, text, draft ? null : storedFormulaText());
      setDraft(next);
      return next !== null;
    },
    onMouseDown: (event: MouseEvent<HTMLInputElement>) => {
      // A right click opens the field's menu without entering the field: the menu
      // gives the focus back to where it was, and a formula must not start being written by that.
      if (event.button === 2 && document.activeElement !== event.currentTarget) event.preventDefault();
    },
    onFocus: (_event?: FocusEvent<HTMLInputElement>) => {
      editing.resume();
      if (draft) return;
      const stored = storedFormulaText();
      if (stored !== null) setDraft({ text: stored, initial: stored });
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
      }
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
      setDraft((current) => current ?? { text: storedFormulaText() ?? "=", initial: storedFormulaText() ?? "" });
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      caretRef.current = input.value.length + 1;
    },
  };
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
  const active = editing.session !== null && editing.session.fieldKey !== fieldKey;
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

function matches(query: string, ...texts: string[]) {
  const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const haystack = normalize(texts.join(" "));
  return words.every((word) => haystack.includes(word));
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
  onPickText: (text: string) => void;
  returnFocusTo: () => HTMLElement | null;
}) {
  const [query, setQuery] = useState("");
  const [openTableId, setOpenTableId] = useState<string | null>(null);

  // Section › block › subbloque, in the order of the valuation's sections and of each block as the editor shows it (video 7.3, 5:38).
  const groups = useMemo(() => {
    if (!open) return [];
    type PlaceGroup = { key: string; block: string; apartado?: string; concepts: FormulaConceptEntry[]; tables: FormulaTableEntry[] };
    const bySection = new Map<string, { id: string; title: string; places: Map<string, PlaceGroup> }>();
    const group = (entry: FormulaConceptEntry | FormulaTableEntry) => {
      let section = bySection.get(entry.sectionId);
      if (!section) bySection.set(entry.sectionId, (section = { id: entry.sectionId, title: entry.sectionTitle, places: new Map() }));
      const key = `${entry.blockId}›${entry.place.apartado ?? ""}`;
      let place = section.places.get(key);
      if (!place) section.places.set(key, (place = { key, block: entry.place.block, apartado: entry.place.apartado, concepts: [], tables: [] }));
      return place;
    };
    for (const entry of index.concepts) {
      if (`concept:${entry.id}` === session?.fieldKey) continue;
      // A number for a formula (a text like "Jalisco" would only produce #VALOR!); a text, as written.
      if (kind === "number" ? !conceptHasNumericValue(entry.concept) : !pickableText(entry.concept)) continue;
      if (matches(query, entry.name, entry.sectionTitle, entry.place.block, entry.place.apartado ?? "")) group(entry).concepts.push(entry);
    }
    for (const entry of index.tables) {
      if (!entry.table.rows.length) continue;
      if (matches(query, entry.name, entry.sectionTitle, entry.place.block, entry.place.apartado ?? "")) group(entry).tables.push(entry);
    }
    return [...bySection.values()]
      .map((section) => ({ ...section, places: [...section.places.values()].filter((place) => place.concepts.length || place.tables.length) }))
      .filter((section) => section.places.length);
  }, [index, kind, open, query, session?.fieldKey]);

  // The signers' data are texts of the carátula, with no concept of their own (video 8.16, 15:54: «no puedo encontrar al valuador»).
  const signers = useDocumentSigners();
  const signerData = open ? signerEntries(signers.signatures).filter((entry) => matches(query, entry.label, entry.value, entry.signer, SIGNERS_PLACE, SIGNER_SEARCH_WORDS)) : [];
  const conceptId = session?.fieldKey.startsWith("concept:") ? session.fieldKey.slice("concept:".length) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" finalFocus={() => returnFocusTo() ?? true}>
        <DialogHeader>
          <DialogTitle>{PICKER_COPY[kind].title}</DialogTitle>
          <DialogDescription>{PICKER_COPY[kind].description}</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="Buscar por nombre, sección o bloque" value={query} onChange={(event) => setQuery(event.target.value)} />
        <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
          {groups.length === 0 && !signerData.length ? <p className="text-sm text-muted-foreground">No hay valores con ese nombre.</p> : null}
          {signerData.length ? (
            <section className="space-y-1" data-picker-section={SIGNERS_PLACE}>
              <h3 className="sticky top-0 z-10 rounded-md bg-primary px-2 py-1 text-xs font-semibold uppercase tracking-wide text-primary-foreground">{SIGNERS_PLACE}</h3>
              <p className="px-2 text-xs text-muted-foreground">{conceptId ? "El concepto queda vinculado con el dato del valuador." : "Se copia como texto."}</p>
              {signerData.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className="flex w-full items-baseline justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent"
                  data-picker-signer={entry.key}
                  onClick={() => {
                    onPickText(entry.value);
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
                      onPickText(formatConceptValueForDocument(entry.concept) || entry.concept.value);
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
                    onClick={() => setOpenTableId((current) => (current === entry.id ? null : entry.id))}
                  >
                    {openTableId === entry.id ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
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

/** A concept whose value is a text worth copying: written, and not a bare number. */
function pickableText(concept: FormulaConceptEntry["concept"]) {
  return concept.value.trim() !== "" && !conceptHasNumericValue(concept);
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
