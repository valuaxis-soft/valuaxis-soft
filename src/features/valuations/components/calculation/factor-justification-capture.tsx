"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const FOLD_KEY = "valuaxis:justificacion";
const subscribeNothing = () => () => undefined;

function readFold(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

/** Only the ones left open are kept. */
function writeFold(key: string, open: boolean) {
  try {
    if (open) window.localStorage.setItem(key, "1");
    else window.localStorage.removeItem(key);
  } catch {
    // A private window: folded each time.
  }
}

/**
 * «Justificación de los factores utilizados» in the editor: right under the
 * homologation table and its notes, before its values, where the dictamen
 * prints it (video 8.13, 02:02: «va debajo de esta tabla, antes de la
 * conclusión… tiene que tener coherencia de dónde aparece en el formato»).
 * The same frame in every market and in machinery; the fields are each
 * approach's. It folds with the arrow of the characteristics of the subject
 * and the comparables, and is folded, with text or without it, until he opens
 * it (video 8.16, 20:50: «la flechita como en los indirectos… no quiero ver
 * siempre desplegado esto»); from then on it stays as he left it, in each
 * valuation and market.
 */
export function FactorJustificationCapture(props: {
  children: ReactNode;
  readOnly: boolean;
  /** Something is written in it: the folded title says so. */
  filled: boolean;
  /** Where it is («<avalúo>:TERRENO_VENTA»): folded or not, as he left it there. */
  memoryKey: string;
  /** Whether it prints; absent, it always does when it has text. */
  shown?: boolean;
  onShownChange?: (shown: boolean) => void;
}) {
  const shown = props.shown !== false;
  const storageKey = `${FOLD_KEY}:${props.memoryKey}`;
  const stored = useSyncExternalStore(subscribeNothing, () => readFold(storageKey), () => false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? stored;
  const setOpen = (next: boolean) => {
    if (next === open) return;
    setChosen(next);
    writeFold(storageKey, next);
  };
  return (
    <section
      className="relative rounded-md border border-l-4 border-l-primary/60 bg-primary/5 p-3"
      aria-label="Justificación de los factores utilizados"
      data-market-justification=""
    >
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} data-justification-fold="">
        {/* Its arrow at the left of the title, as every part that folds; the title leaves room for the box beside it. */}
        <summary className="cursor-pointer pr-52 text-sm font-semibold text-primary">
          <DisclosureChevron className="mr-1.5 inline-block align-[-3px]" />
          Justificación de los factores utilizados
          {!open ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">{props.filled ? "Tiene texto: clic para verla." : "Sin texto: clic para escribirla."}</span>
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
