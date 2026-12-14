"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";

import { useFormulaCell } from "@/features/valuations/components/editor/capture-host";
import { CellNotice } from "@/features/valuations/components/editor/cell-notice";
import { editCellAtEnd, enterCellOnClick, useFormulaEditing, useFormulaField } from "@/features/valuations/components/editor/formula-editing";
import { isFormulaText, MISSING_REFERENCE_TEXT } from "@/features/valuations/services/formula-references";
import { isWaiting, liveFormulaText, readableFormulaText, systemFormulaText } from "@/features/valuations/services/live-formulas";
import { isUnfinishedFormula, numericFieldProblem, percentAsNumberText } from "@/features/valuations/calculation/free-formula";
import { cn } from "@/lib/utils";
import { CAPTURE_CELL_WRITE_EVENT, focusCaptureCell } from "./calc-table-context-menu";
import { cellLabel, placeInTable, useLiveFormulaOwner } from "./formula-input";
import { LIVE_WARNING_CLASS, useLiveCell } from "./live-cell";

/**
 * A cell of a capture table, as in a spreadsheet: it shows `display` (the
 * value with its decimals), and while focused the text as typed (`value`: a
 * number, a formula such as =0.9/1.05, or a text). What was typed is sent
 * once, when the cell is left or Enter is pressed; Escape gives up the edit.
 * A text cell also sends what is typed after a short pause (LIVE_TEXT_DELAY),
 * so the preview, beside or in its own window, follows without Enter (video
 * 9.11, 00:55); Escape then sends back what the cell held on entering.
 *
 * A numeric cell with a `formulaKey` writes formulas as the document's tables
 * do: typing "=" shows the formula bar with its operations and "Buscar
 * valor", and a click on a cell or a concept of the document writes its
 * reference. The references stay live, as in a field of the panels
 * (services/live-formulas.ts): the formula is sent with each reference as a
 * tag that names it and carries the number it read ("={c:…|150}*1.05"), and
 * when that datum changes the cell sends the formula with the new number. A
 * reference deleted or circular keeps the last number, marked in amber with
 * the reason in its tooltip. Plain arithmetic is sent as typed.
 */
/** The pause after which a text cell sends what is typed while still in it. */
export const LIVE_TEXT_DELAY = 600;

/**
 * What a text cell sends while still being typed in, or null: plain text that
 * differs from what it holds. A number, a formula or a cell that offers the
 * system's formula wait for Enter or for leaving the cell, as in a spreadsheet.
 * A text cell that also takes formulas (a description in Costos) sends its
 * text too: the window apart showed it only after Tab (QA of video 9.11).
 */
export function liveTextToSend(editing: string | null, value: string, options: { numeric?: boolean; editText?: string }): string | null {
  if (editing === null || options.numeric || options.editText !== undefined) return null;
  if (isFormulaText(editing) || editing === value) return null;
  return editing;
}

export function CommitCell(props: {
  value: string;
  display?: string;
  onCommit: (text: string) => void;
  ariaLabel: string;
  disabled?: boolean;
  placeholder?: string;
  /** Left out by «Copiar valor a toda la fila/columna» of the table's menu: "computed" when the system calculates it while empty; true when it is not one more value of its row or column. */
  noFill?: boolean | "computed";
  className?: string;
  /** Figures align right and keep their width. */
  numeric?: boolean;
  /** The display is the formula's result, not something typed: shown muted. */
  computed?: boolean;
  title?: string;
  /** Unique key of the cell among the fields of the document; set, the cell takes formulas with the formula bar. */
  formulaKey?: string;
  /**
   * What the cell shows to edit while it holds nothing typed: the formula the
   * calculation uses for it ("=(408/360)^(1/3)"). Left as it was, nothing is
   * sent, so the calculation keeps computing it.
   */
  editText?: string;
  /** Its panel keeps a formula that waits for an empty cell. */
  pending?: boolean;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  // Escape leaves the cell without sending: the blur that follows must know.
  const cancelled = useRef(false);
  // What the cell held on entering, while what is typed was already sent live: Escape sends it back.
  const entry = useRef<string | null>(null);
  const { index } = useFormulaEditing();
  const withFormulas = Boolean(props.formulaKey);
  const owner = useLiveFormulaOwner();
  const slot = useFormulaCell();
  const home = useMemo(() => (withFormulas ? placeInTable(slot, index) : null), [withFormulas, slot, index]);
  // The formula the calculation computes it with while nothing is typed in it, with the cells it reads.
  const system = useMemo(() => systemFormulaText(home, index), [home, index]);
  const captured = (text: string) => liveFormulaText(text, index, { home, owner, pending: props.pending });
  const formula = useFormulaField({
    fieldKey: props.formulaKey ?? `commit-cell:${props.ariaLabel}`,
    homeTableId: home?.tableId,
    storedFormulaText: () => (withFormulas && isFormulaText(props.value) ? readableFormulaText(props.value.trim(), index, home) : null),
    systemFormulaText: withFormulas ? system : null,
    overridden: props.value.trim() !== "",
    label: home ? cellLabel(home, index) ?? props.ariaLabel : props.ariaLabel,
    valueText: () => (withFormulas ? props.value : ""),
    onCommit: (text) => {
      setEditing(null);
      if (!isFormulaText(text)) {
        props.onCommit(props.numeric ? percentAsNumberText(text) : text);
        return;
      }
      const formulaText = captured(text);
      if (formulaText.ok) {
        props.onCommit(formulaText.text);
        return;
      }
      toast.error("La fórmula no se aplicó", { description: formulaText.message, duration: 12_000 });
    },
  });

  /**
   * What the table's menu writes in the cell (a paste, «Copiar a toda la columna», «Deshacer»)
   * is sent as typed, without entering the cell: typed in one go, a number over a formula, or an
   * emptied formula, was lost (17 nov 2026). See `writeCaptureCell`.
   */
  const send = useEffectEvent((text: string) => {
    if (props.disabled || text === props.value || isUnfinishedFormula(text)) return;
    if (withFormulas && isFormulaText(text)) {
      const formulaText = captured(text);
      if (formulaText.ok) props.onCommit(formulaText.text);
      else toast.error("La fórmula no se aplicó", { description: formulaText.message, duration: 12_000 });
      return;
    }
    props.onCommit(props.numeric ? percentAsNumberText(text) : text);
  });
  const ownRef = useRef<HTMLInputElement | null>(null);
  const fieldRef = withFormulas ? formula.inputRef : ownRef;
  useEffect(() => {
    const element = fieldRef.current;
    if (!element) return;
    const listener = (event: Event) => send((event as CustomEvent<string>).detail);
    element.addEventListener(CAPTURE_CELL_WRITE_EVENT, listener);
    return () => element.removeEventListener(CAPTURE_CELL_WRITE_EVENT, listener);
  });

  // What the formula field holds is its to send: a formula being written, or a number typed over a formula.
  const formulaOwnsEdit = withFormulas && formula.draftText !== null;
  const finish = () => {
    // The formula field sends it, or keeps a formula while the value picker is open.
    if (formulaOwnsEdit) {
      formula.onBlur();
      // Applied or given up with Escape, the cell shows its value again.
      setEditing(null);
      return;
    }
    // A numeric cell writes "10%" as the 0.1 it counts as.
    const typed = editing !== null && props.numeric ? percentAsNumberText(editing) : editing;
    const untouched = !props.value && props.editText !== undefined && typed === props.editText;
    // A live formula read back as written is the one kept. A lone «=» is a formula begun and left: the cell keeps
    // what it had, as a numeric one does, and never stores the sign, which no clearing could take off (video 9.6, 06:34).
    if (!cancelled.current && typed !== null && !isUnfinishedFormula(typed) && typed !== props.value && typed !== live.readable && !untouched) props.onCommit(typed);
    // Given up after part of it was sent live: the cell goes back to what it held.
    if (cancelled.current && entry.current !== null && entry.current !== props.value) props.onCommit(entry.current);
    entry.current = null;
    cancelled.current = false;
    setEditing(null);
  };
  const sendLive = useEffectEvent(() => {
    const text = liveTextToSend(editing, props.value, { numeric: props.numeric, editText: props.editText });
    // A formula being written in the bar is the bar's to send.
    if (text === null || props.disabled || formulaOwnsEdit) return;
    if (entry.current === null) entry.current = props.value;
    props.onCommit(text);
  });
  useEffect(() => {
    if (editing === null) return undefined;
    const timer = window.setTimeout(sendLive, LIVE_TEXT_DELAY);
    return () => window.clearTimeout(timer);
  }, [editing]);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (formulaOwnsEdit) {
      formula.onKeyDown(event);
      // The formula applied, Enter goes down as with a value (video 7.4, 06:33).
      if (event.key === "Enter" && !event.altKey && !event.ctrlKey && !event.metaKey) focusCaptureCell(event.currentTarget, event.shiftKey ? -1 : 1);
      return;
    }
    if (event.key === "Enter") {
      // Sent, and down to the cell below (Shift+Enter, up), as in Excel and in every table of the editor.
      event.preventDefault();
      const cell = event.currentTarget;
      cell.blur();
      if (!event.altKey && !event.ctrlKey && !event.metaKey) focusCaptureCell(cell, event.shiftKey ? -1 : 1);
    }
    if (event.key === "Escape") {
      cancelled.current = true;
      event.currentTarget.blur();
    }
    formula.onPlainKeyDown(event);
  };

  const live = useLiveCell({
    value: props.value,
    enabled: withFormulas,
    fixed: Boolean(props.disabled),
    busy: editing !== null || formula.draftText !== null,
    onFollow: props.onCommit,
    home,
  });
  const waiting = withFormulas && isWaiting(props.value);

  // Letters in a numeric cell: marked in red, and left out of the calculation (a warning only).
  const problem = props.numeric && editing === null && formula.draftText === null ? numericFieldProblem(props.value) : null;
  const notice = problem ? `${problem}: lo escrito no entra en los cálculos.` : live.warning;
  const shown = withFormulas && formula.draftText !== null ? formula.draftText : editing ?? (live.missing ? MISSING_REFERENCE_TEXT : props.display ?? props.value);
  const input = (
    <input
      ref={fieldRef}
      data-commit-cell=""
      aria-label={props.ariaLabel}
      title={notice ? undefined : live.title ? `${props.title ? `${props.title}. ` : ""}${live.title}` : system && !props.value ? `${system}${props.title ? `. ${props.title}` : ""}` : props.title}
      aria-invalid={problem ? true : undefined}
      data-numeric-problem={problem ?? undefined}
      data-no-fill={props.noFill === "computed" ? "computed" : props.noFill ? "" : undefined}
      disabled={props.disabled}
      placeholder={props.placeholder}
      inputMode={props.numeric ? "decimal" : undefined}
      // The formula behind the result shown, for the table's menu ("Copiar fórmula a toda la fila").
      data-formula={live.readable ?? (isFormulaText(props.value) ? props.value.trim() : undefined)}
      data-system-formula={system ?? undefined}
      data-formula-warning={live.warning ?? undefined}
      // What is captured, not what is shown: an empty factor shows the 1.00 it counts as (video 7.4, 05:49).
      data-value={props.value}
      className={cn(
        // A text longer than its column ends in «…» until the cell is entered.
        "h-7 w-full min-w-0 text-ellipsis rounded-sm border border-transparent bg-transparent px-1.5 text-sm outline-none placeholder:text-ellipsis",
        "hover:border-input focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/30 disabled:cursor-default disabled:hover:border-transparent",
        props.numeric && "text-right tabular-nums",
        props.computed && editing === null && "text-muted-foreground italic",
        problem && "border-destructive text-destructive dark:text-red-400",
        withFormulas && formula.writingFormula && "font-mono text-blue-700 ring-2 ring-blue-500 dark:text-blue-300",
        props.className,
        // An italic figure aligned right keeps the room of its last letter.
        props.computed && props.numeric && editing === null && "pr-2.5",
        (live.warning || waiting) && LIVE_WARNING_CLASS,
        notice && "pl-4",
      )}
      value={shown}
      onFocus={() => {
        if (withFormulas) formula.onFocus();
        setEditing(live.readable ?? (props.value || props.editText || ""));
      }}
      onChange={(event) => {
        const text = event.target.value;
        if (withFormulas && formula.change(text)) return;
        setEditing(text);
      }}
      onMouseDown={withFormulas ? formula.onMouseDown : enterCellOnClick}
      onDoubleClick={editCellAtEnd}
      onBlur={finish}
      onKeyDown={onKeyDown}
    />
  );
  if (!withFormulas && !props.numeric) return input;
  // The mark shows in the cell; what it says, in a notice over the page.
  return <CellNotice text={notice} tone={problem ? "error" : "warning"}>{input}</CellNotice>;
}
