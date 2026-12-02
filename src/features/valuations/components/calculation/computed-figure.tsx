"use client";

import { useId, type ReactNode } from "react";

import { useFormulaEditing } from "../editor/formula-editing";

/** A figure the system calculates, as the gray cells of the tables, with its formula on hover (video 8.14, 17:40: «si tú pones el cursor que te diga la fórmula»). */
export function ComputedFigure({ formula, note = "La calcula el sistema con los datos de las tablas de este enfoque.", children }: { formula: string; note?: string; children: ReactNode }) {
  const { begin, end } = useFormulaEditing();
  const id = useId();
  return (
    // Entered (a click, Tab), its formula is read in the bar, as a cell of a spreadsheet's.
    <span
      className="block w-full rounded-sm bg-muted/70 px-1.5 py-1 text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      title={formula}
      data-computed-formula={formula}
      tabIndex={0}
      onFocus={(event) => {
        const field = event.currentTarget;
        begin({ fieldKey: id, label: "Cifra calculada", readOnly: { text: formula, note } }, {
          insert: () => undefined, edit: () => undefined, setText: () => undefined, apply: () => undefined, cancel: () => undefined, clear: () => undefined, input: () => field,
        });
      }}
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest("[data-formula-bar]"))) end(id);
      }}
    >
      {children}
    </span>
  );
}
