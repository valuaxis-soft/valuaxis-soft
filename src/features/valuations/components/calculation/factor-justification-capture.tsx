"use client";

import { useState, type ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";

/**
 * «Justificación de los factores utilizados» in the editor: right under the
 * homologation table and its notes, before its values, where the dictamen
 * prints it (video 8.13, 02:02: «va debajo de esta tabla, antes de la
 * conclusión… tiene que tener coherencia de dónde aparece en el formato»).
 * The same frame in every market and in machinery; the fields are each
 * approach's. It folds with the arrow of the characteristics of the subject
 * and the comparables, and starts folded while nothing is written in it
 * (video 8.16, 20:50: «la flechita como en los indirectos… no quiero ver
 * siempre desplegado esto»).
 */
export function FactorJustificationCapture(props: {
  children: ReactNode;
  readOnly: boolean;
  /** Something is written in it: it starts unfolded. */
  filled: boolean;
  /** Whether it prints; absent, it always does when it has text. */
  shown?: boolean;
  onShownChange?: (shown: boolean) => void;
}) {
  const shown = props.shown !== false;
  // Folded or not as it starts; from then on, as the appraiser leaves it (typing in it never folds it).
  const [open, setOpen] = useState(props.filled);
  return (
    <section
      className="relative rounded-md border border-l-4 border-l-primary/60 bg-primary/5 p-3"
      aria-label="Justificación de los factores utilizados"
      data-market-justification=""
    >
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} data-justification-fold="">
        {/* Its arrow at the left of the title, as every part that folds; the title leaves room for the box beside it. */}
        <summary className="cursor-pointer pr-52 text-sm font-semibold text-primary">
          Justificación de los factores utilizados
          {!open ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">{props.filled ? "Con texto" : "Sin texto"}: clic para desplegarla.</span>
          ) : null}
        </summary>
        <div className="mt-2 grid gap-2">
          <p className="text-xs text-muted-foreground">
            {shown
              ? "Se imprime aquí, justo debajo de la tabla de homologación y antes de sus valores, y su resumen va en «Factores de homologación»."
              : "No se imprime en este enfoque; su resumen sí va en «Factores de homologación»."}
          </p>
          {props.children}
        </div>
      </details>
      <div className="absolute top-3 right-3">
        {props.onShownChange ? (
          <label className="flex items-center gap-1.5 text-xs">
            <Checkbox checked={shown} disabled={props.readOnly} onCheckedChange={(checked) => props.onShownChange?.(checked === true)} />
            Se imprime en el dictamen
          </label>
        ) : null}
      </div>
    </section>
  );
}
