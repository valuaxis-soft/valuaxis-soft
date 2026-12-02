"use client";

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type ComponentProps, type ReactNode } from "react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formulaOfText } from "@/features/valuations/calculation/captured-formulas";
import { numericFieldProblem, parseDecimal, percentAsNumberText, percentUnitsText } from "@/features/valuations/calculation/free-formula";
import { excelRound } from "@/features/valuations/engine/rounding";
import { focusCaptureCell } from "./calc-table-context-menu";
import { useFormulaCell } from "@/features/valuations/components/editor/capture-host";
import { CellNotice } from "@/features/valuations/components/editor/cell-notice";
import { useFormulaEditing, useFormulaField } from "@/features/valuations/components/editor/formula-editing";
import { cellAddress, isFormulaText, MISSING_REFERENCE_TEXT, type FormulaIndex } from "@/features/valuations/services/formula-references";
import {
  formulaWithLastValues,
  hasLiveReferences,
  isMissingReference,
  isWaiting,
  liveFormulaText,
  liveFormulaWarning,
  readableFormulaText,
  resolveLiveFormula,
  systemFormulaText,
  type FormulaCellPlace,
  type LiveFormulaOwners,
} from "@/features/valuations/services/live-formulas";

/** A formula's result as the field shows it: the number without the noise of the arithmetic. */
const resultText = (value: number) => String(Number(value.toPrecision(12)));

/** A formula's result with the decimals of its cell, rounded as the calculation rounds (half away from zero). */
export const roundedResultText = (value: number, decimals: number) => excelRound(value, decimals).toFixed(decimals);

/** What a formula gives, as the field shows it out of it; nothing while it does not compute. */
function resultOf(text: string) {
  const value = parseDecimal(text);
  return value === null ? undefined : resultText(value);
}

const grouped = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 4 });

/** An amount or an area with its thousands separator, "1,250,000.5"; what is not a plain number stays as typed. */
export function groupedNumberText(text: string) {
  const plain = text.trim().replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(plain) ? grouped.format(Number(plain)) : text;
}

/**
 * The calculation the fields below belong to (the cost approach, a market…):
 * a field that reads a figure its own calculation produces is circular.
 */
const LiveFormulaOwnerContext = createContext<LiveFormulaOwners>(null);

export function LiveFormulaOwnerProvider({ owner, children }: { owner: LiveFormulaOwners; children: ReactNode }) {
  return <LiveFormulaOwnerContext value={owner}>{children}</LiveFormulaOwnerContext>;
}

/** The calculation the field being rendered belongs to (a cell of a capture table takes it as the panel's fields do). */
export const useLiveFormulaOwner = () => useContext(LiveFormulaOwnerContext);

/** Why a formula left in a field does not compute. */
const UNREAD_FORMULA_MESSAGE = "Esta fórmula no se pudo calcular: corrígela o bórrala";

/**
 * A numeric field of a calculation panel, as a cell of the document's
 * tables: it takes a number or a formula. Typing "=" shows the formula bar
 * of the whole valuation (operations, "Buscar valor", a click on a cell or a
 * concept writes its reference), exactly as in the editor's tables and in
 * the homologation. In a cell the calculation computes while it is empty,
 * entering it shows the calculation's own formula ("=I1*J1*K1"), which is
 * changed there; emptied, the cell is the system's again. The references stay live (services/live-formulas.ts):
 * the field keeps them with the number each one read, so the server computes
 * it as before, and when the data they read changes the field takes the new
 * value, as a cell of the document's tables does. A reference deleted, or one
 * that reads what this field's own calculation produces, keeps its last
 * value and is marked in amber with the reason.
 *
 * Out of the field a formula shows its result, in blue, with the formula in
 * its tooltip; "10%" is written as the 0.1 it counts as, and letters that do
 * not read as a number are marked in red (a warning: nothing is refused).
 * `grouping` (amounts and areas, never folios or ids) shows the thousands
 * separator while the field is not being edited. The panel's `onChange`
 * receives what the field keeps, as from a typed change.
 */
export function FormulaInput({
  value, className, title, onFocus, onBlur, onChange, onKeyDown, grouping = false, percentUnits = false, pending = true, decimals, ...props
}: ComponentProps<typeof Input> & {
  value: string;
  grouping?: boolean;
  /**
   * The decimals a formula's result is shown with, as the system's figure of
   * the same cell (a factor: 0.88, not 0.8835): what is shown is what the
   * calculation takes when it calculates with the precision shown.
   */
  decimals?: number;
  /** The field is written in percent ("3" for 3 %): "3 %" keeps the 3, not the 0.03 of a plain field. */
  percentUnits?: boolean;
  /** Its panel keeps a formula that waits for an empty cell. */
  pending?: boolean;
}) {
  const plainNumber = percentUnits ? percentUnitsText : percentAsNumberText;
  const [editing, setEditing] = useState(false);
  const { index } = useFormulaEditing();
  const owner = useContext(LiveFormulaOwnerContext);
  const slot = useFormulaCell();
  // The cell of the calculation's pages it sits in: its table needs no name, and its own formula shows and is changed there.
  const home = useMemo(() => placeInTable(slot, index), [slot, index]);
  const system = useMemo(() => systemFormulaText(home, index), [home, index]);
  const fieldId = useId();
  /**
   * A formula applied (Enter or leaving the field) reaches the panel after the
   * blur it saves on, which still had the value of before: once the panel holds
   * it, the field blurs again so the panel saves what was applied.
   */
  const appliedRef = useRef<string | null>(null);
  const send = (text: string) => {
    if (text === value) return;
    const target = { value: text } as HTMLInputElement;
    onChange?.({ target, currentTarget: target } as ChangeEvent<HTMLInputElement>);
  };
  const fixed = Boolean(props.disabled || props.readOnly);
  const overridden = value.trim() !== "";
  // Destructured so the compiler does not treat the field's handlers as refs.
  const { inputRef, draftText, writingFormula, change, onMouseDown, onDoubleClick, onPlainKeyDown, ...field } = useFormulaField({
    fieldKey: `formula-input:${fieldId}`,
    homeTableId: home?.tableId,
    storedFormulaText: () => (isFormulaText(value) ? readableFormulaText(value.trim(), index, home) : null),
    systemFormulaText: system,
    overridden,
    label: home ? cellLabel(home, index) ?? props["aria-label"] : props["aria-label"],
    valueText: () => value,
    onCommit: (text) => {
      if (!isFormulaText(text)) {
        // A formula erased or written over with a number (video 7.3, 4:13: «Frente del sujeto» came back):
        // the panel saves it on the blur that follows it, as an applied formula.
        const plain = plainNumber(text);
        appliedRef.current = plain;
        send(plain);
        return;
      }
      const captured = liveFormulaText(text, index, { home, owner, pending });
      if (captured.ok) {
        appliedRef.current = captured.text;
        send(captured.text);
        return;
      }
      // The appraiser's text stays, marked; the reason is told.
      toast.error("La fórmula no se aplicó", { description: captured.message, duration: 12_000 });
      send(text);
    },
  });

  const writing = draftText !== null;
  // The references read again against the document as it is now.
  const live = useMemo(() => (hasLiveReferences(value) ? resolveLiveFormula(value.trim(), index, owner, home) : null), [value, index, owner, home]);
  const followed = live?.changed ? live.text : value;
  useEffect(() => {
    if (appliedRef.current === null || appliedRef.current !== value) return;
    appliedRef.current = null;
    const input = inputRef.current;
    if (input && document.activeElement !== input) input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  useEffect(() => {
    // The data read changed: the field takes the new value, as a cell does, and the panel saves it with the rest.
    if (!live?.changed || fixed || writing || editing) return;
    if (home) appliedRef.current = live.text;
    send(live.text);
  });
  const warning = live && !writing && !editing ? liveFormulaWarning(live.problems) : null;
  const waiting = !writing && !editing && isWaiting(followed);
  // It reads a column or a row deleted: the cell shows #REF!, as a spreadsheet, and gives nothing.
  const missing = !writing && !editing && Boolean(live?.problems.some(isMissingReference));
  const stored = writing || editing ? null : formulaOfText(followed);
  const result = stored === null ? null : parseDecimal(stored);
  // Waiting for a cell, the field shows what counts meanwhile (the system's, as its placeholder); the mark says why.
  const shown = draftText ?? (missing ? MISSING_REFERENCE_TEXT : waiting ? "" : result === null ? followed : decimals === undefined ? resultText(result) : roundedResultText(result, decimals));
  const problem = writing || editing || waiting ? null : isFormulaText(followed) && stored === null ? UNREAD_FORMULA_MESSAGE : numericFieldProblem(followed);
  const readable = (stored || waiting) && hasLiveReferences(followed) ? readableFormulaText(followed.trim(), index, home) : stored;
  const formulaText = readable !== stored && !waiting ? `${readable} (con los valores ${formulaWithLastValues(stored ?? "")})` : readable;
  const notice = problem ? `${problem}: lo escrito no entra en los cálculos.${problem === UNREAD_FORMULA_MESSAGE && live === null ? ` ${followed}` : ""}` : warning;
  // A formula written shows first; the hint of the field, when nothing is written in it.
  const tooltip = notice ? undefined
    : readable ? `${title ? `${title}. ` : ""}Fórmula: ${formulaText}`
      : system && !overridden ? `${system}${title ? `. ${title}` : ""}` : title;

  const warningId = `${fieldId}-aviso`;
  const input = (
    <Input
      // Chrome's history of the field is not offered under a figure (video 7.3: «350/800»).
      autoComplete="off"
      {...props}
      ref={inputRef}
      aria-describedby={notice ? warningId : props["aria-describedby"]}
      inputMode="decimal"
      value={grouping && !editing && !writing ? groupedNumberText(shown) : shown}
      title={tooltip}
      aria-invalid={problem ? true : props["aria-invalid"]}
      data-formula={readable ?? undefined}
      data-system-formula={system ?? undefined}
      data-result={isFormulaText(value) ? resultOf(value) : undefined}
      // What is captured: while the formula waits or the system's shows, the field shows something else.
      data-value={waiting ? followed : undefined}
      data-numeric-problem={problem ?? undefined}
      data-formula-warning={warning ?? undefined}
      className={cn(
        className,
        stored && "text-blue-700 dark:text-blue-300",
        (warning || waiting) && "bg-amber-50 text-amber-800 ring-1 ring-amber-400 dark:bg-amber-950/40 dark:text-amber-300",
        missing && "font-semibold text-destructive dark:text-red-400",
        problem && "text-destructive dark:text-red-400",
        // Room for the mark of the notice.
        notice && "pl-4",
        writingFormula && "font-mono text-blue-700 ring-2 ring-blue-500 dark:text-blue-300",
      )}
      onFocus={(event) => {
        field.onFocus(event);
        setEditing(true);
        onFocus?.(event);
      }}
      onChange={(event) => {
        if (change(event.target.value)) return;
        onChange?.(event);
      }}
      onMouseDown={onMouseDown}
      onDoubleClick={onDoubleClick}
      onKeyDown={(event) => {
        if (writing) {
          field.onKeyDown(event);
          // The formula applied, Enter goes down (Shift+Enter, up), as with a value and as in every table.
          if (event.key === "Enter" && home && !event.altKey && !event.ctrlKey && !event.metaKey) focusCaptureCell(event.currentTarget, event.shiftKey ? -1 : 1);
          return;
        }
        onPlainKeyDown(event);
        onKeyDown?.(event);
      }}
      onBlur={(event) => {
        if (writing) field.onBlur(event);
        else if (value.trim().endsWith("%")) send(plainNumber(value));
        setEditing(false);
        onBlur?.(event);
      }}
    />
  );
  return (
    <CellNotice text={notice} tone={problem ? "error" : "warning"}>
      {input}
      {notice ? <span id={warningId} className="sr-only" data-formula-warning-text>{notice}</span> : null}
    </CellNotice>
  );
}

/** The cell of a field as the index knows it: a table whose ids are not the calculation's names its columns by their place. */
export function placeInTable(slot: FormulaCellPlace | null, index: FormulaIndex): FormulaCellPlace | null {
  if (!slot) return null;
  const entry = index.tableById.get(slot.tableId);
  if (!entry) return null;
  if (!slot.columnId.startsWith("#")) return slot;
  const column = (entry.table.schema?.generated?.source ?? entry.table).columns[Number(slot.columnId.slice(1))];
  return column ? { ...slot, columnId: column.id } : null;
}

/** «L2 · FRe»: the address of a cell and the name of its column, for the formula bar. */
export function cellLabel(place: FormulaCellPlace, index: FormulaIndex): string | null {
  const table = index.tableById.get(place.tableId)?.table;
  const address = table ? cellAddress(table, place.rowId, place.columnId) : null;
  const column = table?.columns.find((item) => item.id === place.columnId);
  return address ? `${address}${column?.name.trim() ? ` · ${column.name.trim()}` : ""}` : null;
}
