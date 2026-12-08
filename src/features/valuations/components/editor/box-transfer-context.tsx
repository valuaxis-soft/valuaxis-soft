"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { toast } from "sonner";

import {
  boxGroupsOf,
  withBoxRowTransferred,
  withBoxTransferred,
  withBoxesBesideTable,
  type BoxGroup,
  type BoxTransfer,
  type TableAddress,
  type WholeBoxTransfer,
} from "@/features/valuations/calculation/box-transfer";
import type { AppSection, TableContent } from "@/features/valuations/model";
import { createConclusionBoxes } from "../workspace/model/content-factories";

type BoxTransferEditing = {
  /** Every group of boxes of the section, the one being edited too. */
  groups: BoxGroup[];
  /** Whether it went. */
  move: (transfer: BoxTransfer) => boolean;
  /** A whole box to the boxes of another table (video 10.3, 04:20); whether it went. */
  moveBox: (transfer: WholeBoxTransfer) => boolean;
  /** Boxes of a table put beside it, in a table of boxes of their own (video 10.2, 13:21); whether they went. */
  besideTable: (tableId: string, boxIds: string[], side: "left" | "right") => boolean;
};

const BoxTransferContext = createContext<BoxTransferEditing | null>(null);

/** What a row of a box may be passed to out of its own boxes; null out of a section. */
export const useBoxTransfer = () => useContext(BoxTransferContext);

/** Where the table is in the section. */
function addressOf(section: AppSection, tableId: string): TableAddress | null {
  for (const block of section.blocks) {
    if (block.tables.some((table) => table.id === tableId)) return { sectionId: section.id, blockId: block.id };
    const apartado = block.apartados.find((item) => item.tables.some((table) => table.id === tableId));
    if (apartado) return { sectionId: section.id, blockId: block.id, apartadoId: apartado.id };
  }
  return null;
}

/** A table of boxes alone with no box yet: the boxes passed to it are its own. */
function emptyBoxesTable(): TableContent {
  const table = createConclusionBoxes();
  const { ownBoxes: _boxes, ...schema } = (table as unknown as { schema: Record<string, unknown> }).schema;
  return { ...table, schema } as unknown as TableContent;
}

/**
 * The groups of «Recuadros de conclusión de valores» of a section, so a row of
 * the appraiser's passes from one to another (video 9.15, 03:02) as one change,
 * which «Deshacer» takes back whole; a whole box too, and the boxes of a table
 * put beside it (videos 10.2 and 10.3).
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
    moveBox: (transfer) => {
      if (!withBoxTransferred([section], transfer)) {
        toast.info("No se pudo pasar el recuadro: los recuadros de destino ya tienen el máximo o ya no están.");
        return false;
      }
      onSections((current) => withBoxTransferred(current, transfer) ?? current);
      toast.success("Recuadro pasado a los otros recuadros.", { description: "Las cifras del cálculo se siguen leyendo de donde estaban (con «=»). Ctrl/⌘+Z lo regresa." });
      return true;
    },
    besideTable: (tableId, boxIds, side) => {
      const address = addressOf(section, tableId);
      if (!address) return false;
      const fresh = emptyBoxesTable();
      if (!withBoxesBesideTable([section], address, tableId, boxIds, fresh, side)) {
        toast.info("No se pudieron poner los recuadros al lado de la tabla.");
        return false;
      }
      onSections((current) => withBoxesBesideTable(current, address, tableId, boxIds, fresh, side) ?? current);
      toast.success(side === "right" ? "Recuadros a la derecha de la tabla." : "Recuadros a la izquierda de la tabla.", {
        description: "Ahora son una tabla de recuadros: se arrastra por sus puntitos a cualquier lugar, también a otra sección con «Mover a…». Ctrl/⌘+Z lo regresa.",
      });
      return true;
    },
  }), [groups, onSections, readOnly, section]);
  return <BoxTransferContext.Provider value={value}>{children}</BoxTransferContext.Provider>;
}
