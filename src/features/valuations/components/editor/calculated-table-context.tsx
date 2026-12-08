"use client";

import { createContext, useContext } from "react";

import type { MenuReasons } from "../../services/table-context-menu";
import type { DeleteConfirmation } from "./delete-confirm";

/** Why a cell the calculation writes is not typed, as the cells of the capture panels say it. */
export const CALCULATED_CELL_HINT = "Esta cifra la calcula el sistema con los datos que capturas en el cálculo.";
/** The same, in a table whose blank cells are the capture of its calculation. */
export const CALCULATED_IN_PLACE_HINT = "Esta cifra la calcula el sistema con lo que capturas en las celdas en blanco de la tabla.";
/** The same, in a capture table of the construction section. */
export const CAPTURE_CELL_HINT = "Vinculada con el enfoque de costos: el VUR es VUT − Edad y el valor unitario se captura en el enfoque de costos; aquí solo se muestran, por eso no se escriben ni se borran en esta tabla. Cámbialos allá, o desvincula la tabla para escribir aquí lo tuyo.";
const CALCULATED_COLUMN_HINT = "Esta columna la escribe el cálculo: ocúltala en el dictamen en lugar de eliminarla.";
const CALCULATED_ROW_HINT = "Esta fila la escribe el cálculo, en su orden: ocúltala en el dictamen en lugar de eliminarla o moverla.";
const CALCULATED_SORT_HINT = "Las filas de esta tabla siguen el orden del cálculo.";
const CAPTURE_COLUMN_HINT = "Esta columna entra al enfoque de costos: ocúltala en el dictamen en lugar de eliminarla.";
const CAPTURE_COMPUTED_COLUMN_HINT = "Esta columna la calcula el sistema: ocúltala en el dictamen en lugar de eliminarla.";
/** Why a table the calculation writes is not removed. */
export const CALCULATED_TABLE_REMOVE_HINT = "Esta tabla la escribe el cálculo: ocúltala con su bloque o quita el enfoque del dictamen en su panel.";

/**
 * A table the calculation writes, edited like any configurable table: which
 * of its rows and columns the calculation writes. Their cells show the
 * figures and are not typed; the rows and columns are hidden, not deleted.
 * Without it (`null`), every cell, row and column is the appraiser's.
 */
export type CalculatedTableLock = {
  row: (rowId: string) => boolean;
  column: (columnId: string) => boolean;
  /** The calculation is captured in the blank cells of this table (capture-host.tsx), not in a panel. */
  inPlace?: boolean;
  /** The place of a column among the ones the calculation wrote; -1 for the appraiser's. */
  columnPlace?: (columnId: string) => number;
  /** A column of the calculation the appraiser may take out («Eliminar columna», video 8.9); the rest are hidden, not deleted. */
  removable?: (columnId: string) => boolean;
  /** A row of the calculation the appraiser may take out («Eliminar fila», video 8.16); the rest are hidden, not deleted. */
  rowRemovable?: (rowId: string) => boolean;
  /** A row the calculation drops itself when it is taken out (its panel tells it, with its own «Deshacer»); the rest only leave the table. */
  rowTaken?: (rowId: string) => boolean;
  /** A text of the calculation the appraiser may rewrite or clear; its figures are not. */
  editableText?: (columnId: string) => boolean;
  /** Hiding the table in the dictamen: kept with its block, as the calculation writes the table again. */
  onHiddenChange?: (hidden: boolean) => void;
  /** What the trash of the table does, when its calculation lets it be taken out. */
  tableRemoval?: () => { title: string; description: string; confirmLabel: string; run: () => void } | null;
  /**
   * A capture table of the construction section: its rows are the
   * appraiser's (inserted, duplicated, moved and deleted) and only the
   * columns of the system are locked.
   */
  capture?: CaptureTableLock;
  /** The formula of a figure the calculation writes, in words, when the table holds none of its own (the rate's result). */
  cellFormula?: (rowId: string, columnId: string) => string | null;
};

export type CaptureTableLock = {
  /** Columns whose data enter the cost approach: hidden, not deleted. */
  keyColumn: (columnId: string) => boolean;
  /** What deleting a row asks first; null when it goes at once. */
  rowRemoval: (rowId: string) => DeleteConfirmation | null;
  /** Why the table is not removed. */
  removeHint: string;
  /** The reference of a row (its #, T-1…): it is one of a kind, so it is taken when its cell is left and not at each key. */
  refColumn?: (columnId: string) => boolean;
  /** Why a reference cannot be the one of that row; null when it can. */
  refProblem?: (rowId: string, ref: string) => string | null;
  /** The formula a figure of the system is computed with, as the table names its cells. */
  formula?: (rowId: string, columnId: string) => string | null;
};

const CalculatedTableContext = createContext<CalculatedTableLock | null>(null);

export const CalculatedTableProvider = CalculatedTableContext.Provider;

/** The lock of the table being edited; null in the appraiser's own tables. */
export const useCalculatedTable = () => useContext(CalculatedTableContext);

/** What a column's menu does not offer on a table the calculation writes. */
export function calculatedColumnReasons(lock: CalculatedTableLock | null, columnId: string): MenuReasons | undefined {
  if (!lock) return undefined;
  if (lock.capture) return captureColumnReasons(lock, columnId);
  return {
    "sort-asc": CALCULATED_SORT_HINT,
    "sort-desc": CALCULATED_SORT_HINT,
    ...(lock.column(columnId) && !lock.removable?.(columnId) ? { "delete-column": CALCULATED_COLUMN_HINT } : {}),
  };
}

/** What a row's menu does not offer on a table the calculation writes. */
export function calculatedRowReasons(lock: CalculatedTableLock | null, rowId: string): MenuReasons | undefined {
  if (!lock?.row(rowId) || lock.capture) return undefined;
  return {
    ...(lock.rowRemovable?.(rowId) ? {} : { "delete-row": CALCULATED_ROW_HINT }),
    "duplicate-row": CALCULATED_ROW_HINT,
    "move-row-up": CALCULATED_ROW_HINT,
    "move-row-down": CALCULATED_ROW_HINT,
  };
}

/** What a cell's menu does not offer: deleting the row or the column the calculation writes. */
export function calculatedCellReasons(lock: CalculatedTableLock | null, rowId: string, columnId: string): MenuReasons | undefined {
  if (!lock) return undefined;
  if (lock.capture) return captureColumnReasons(lock, columnId);
  const reasons: MenuReasons = {
    ...(lock.row(rowId) && !lock.rowRemovable?.(rowId) ? { "delete-row": CALCULATED_ROW_HINT } : {}),
    ...(lock.column(columnId) && !lock.removable?.(columnId) ? { "delete-column": CALCULATED_COLUMN_HINT } : {}),
  };
  return Object.keys(reasons).length ? reasons : undefined;
}

/** On a capture table, only the columns of the cost approach and of the system keep their place. */
function captureColumnReasons(lock: CalculatedTableLock, columnId: string): MenuReasons | undefined {
  if (lock.column(columnId)) return { "delete-column": CAPTURE_COMPUTED_COLUMN_HINT };
  if (lock.capture?.keyColumn(columnId)) return { "delete-column": CAPTURE_COLUMN_HINT };
  return undefined;
}

/** A cell the calculation writes and nobody types: its figures, and its texts unless the appraiser may rewrite them. */
export const isCalculatedCell = (lock: CalculatedTableLock | null, rowId: string, columnId: string) =>
  Boolean(lock?.row(rowId) && lock.column(columnId) && !lock.editableText?.(columnId));

/** Why a gray cell is neither typed nor cleared where it is, as its tooltip says it. */
export function lockedCellReason(lock: CalculatedTableLock | null): string {
  if (lock?.capture) return CAPTURE_CELL_HINT;
  return lock?.inPlace ? CALCULATED_IN_PLACE_HINT : CALCULATED_CELL_HINT;
}
