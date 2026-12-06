"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { toast } from "sonner";

import { boxGroupsOf, withBoxRowTransferred, type BoxGroup, type BoxTransfer } from "@/features/valuations/calculation/box-transfer";
import type { AppSection } from "@/features/valuations/model";

type BoxTransferEditing = {
  /** Every group of boxes of the section, the one being edited too. */
  groups: BoxGroup[];
  /** Whether it went. */
  move: (transfer: BoxTransfer) => boolean;
};

const BoxTransferContext = createContext<BoxTransferEditing | null>(null);

/** What a row of a box may be passed to out of its own boxes; null out of a section. */
export const useBoxTransfer = () => useContext(BoxTransferContext);

/**
 * The groups of «Recuadros de conclusión de valores» of a section, so a row of
 * the appraiser's passes from one to another (video 9.15, 03:02) as one change,
 * which «Deshacer» takes back whole.
 */
export function BoxTransferScope({ section, readOnly, onSections, children }: {
  section: AppSection;
  readOnly: boolean;
  onSections: (change: (sections: AppSection[]) => AppSection[]) => void;
  children: ReactNode;
}) {
  const groups = useMemo(() => boxGroupsOf(section), [section]);
  const value = useMemo<BoxTransferEditing | null>(() => (readOnly ? null : {
    groups,
    move: (transfer) => {
      // Both groups are of this section: whether it goes is known from it; the formulas that read the row may be anywhere.
      if (!withBoxRowTransferred([section], transfer)) {
        toast.info("No se pudo pasar el renglón: el recuadro de destino ya tiene el máximo de renglones o ya no está.");
        return false;
      }
      onSections((current) => withBoxRowTransferred(current, transfer) ?? current);
      toast.success("Renglón pasado al otro recuadro.", {
        description: transfer.calculated
          ? "Su cifra la sigue escribiendo el cálculo (con «=»). Donde estaba queda oculto en el dictamen: «Mostrar en el dictamen» lo regresa."
          : "Ctrl/⌘+Z lo regresa.",
      });
      return true;
    },
  }), [groups, onSections, readOnly, section]);
  return <BoxTransferContext.Provider value={value}>{children}</BoxTransferContext.Provider>;
}
