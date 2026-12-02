"use client";

import { useId, type ReactNode } from "react";

import { rowName } from "@/features/valuations/services/formula-references";
import { useFormulaCell } from "../editor/capture-host";
import { useFormulaEditing } from "../editor/formula-editing";

/** The bar's title of a figure with no name of its own nor a row that names it. */
export const COMPUTED_FIGURE_TITLE = "Cifra calculada";

/**
 * A figure the system calculates, as the gray cells of the tables, with its
 * formula on hover (video 8.14, 17:40: «si tú pones el cursor que te diga la
 * fórmula»). The formula bar titles it with `label`, or else with the name of
 * the row of the table it sits in (QA of videos 9.2 and 9.3: Ingresos X.5
 * said «Cifra calculada» where Costos and Mercado name the row).
 */
export function ComputedFigure({ formula, label, note = "La calcula el sistema con los datos de las tablas de este enfoque.", children }: { formula: string; label?: string; note?: string; children: ReactNode }) {
  const { begin, end, index } = useFormulaEditing();
  const place = useFormulaCell();
  const id = useId();
  const title = () => {
    const table = place ? index.tableById.get(place.tableId)?.table : undefined;
    return label?.trim() || (table && place ? rowName(table, place.rowId) : null) || COMPUTED_FIGURE_TITLE;
  };
  return (
    // Entered (a click, Tab), its formula is read in the bar, as a cell of a spreadsheet's.
    <span
      className="block w-full rounded-sm bg-muted/70 px-1.5 py-1 text-right tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      title={formula}
      data-computed-formula={formula}
      tabIndex={0}
      onFocus={(event) => {
        const field = event.currentTarget;
        begin({ fieldKey: id, label: title(), readOnly: { text: formula, note } }, {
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
