"use client";

import { useId, type ComponentProps } from "react";

import { useFormulaEditing } from "../editor/formula-editing";
import { COMPUTED_FIGURE_TITLE } from "./computed-figure";

/**
 * A figure of a conclusion box the calculation writes and the panel holds
 * (a value with its rounding: V.N.R., V.F.R., a subtotal…): entered with a
 * click or Tab, its formula is read in the bar, as a calculated cell's and
 * as the figures of Ingresos (video 9.3, 25:08). Without a formula it is the
 * figure alone.
 */
export function FormulaFigure({ formula, label = COMPUTED_FIGURE_TITLE, children, ...props }: ComponentProps<"span"> & { formula: string | null; label?: string }) {
  const { begin, end } = useFormulaEditing();
  const fieldKey = `cifra-calculada:${useId()}`;
  if (!formula) return <span {...props}>{children}</span>;
  return (
    <span
      {...props}
      className={`${props.className ?? ""} outline-none focus-visible:ring-2 focus-visible:ring-ring/50`}
      tabIndex={0}
      title={props.title ?? formula}
      data-box-formula={formula}
      onFocus={(event) => {
        const field = event.currentTarget;
        begin({ fieldKey, label: label.charAt(0).toUpperCase() + label.slice(1), readOnly: { text: formula, note: "La calcula el sistema con los datos de las tablas de este enfoque." } }, {
          insert: () => undefined, edit: () => undefined, setText: () => undefined, apply: () => undefined, cancel: () => undefined, clear: () => undefined, input: () => field,
        });
      }}
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof HTMLElement && event.relatedTarget.closest("[data-formula-bar]"))) end(fieldKey);
      }}
    >
      {children}
    </span>
  );
}
