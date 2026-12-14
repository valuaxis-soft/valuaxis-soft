/**
 * The right-click menu of every table of the editor, as a spreadsheet's: the
 * same items in the same order in a configurable table (Datos, Terreno,
 * Construcciones, Consideraciones), in a capture table of the calculation
 * panels (Costos, tipos de construcción, homologación, comparables, métodos
 * alternativos) and in a table the calculation writes for the dictamen. What
 * a table cannot do stays in the menu, disabled, with the reason.
 *
 * Pure TypeScript — no React, no side effects. The components render the
 * groups this module gives and run the action chosen.
 */
import { parseDecimal } from "@/features/valuations/calculation/free-formula";

/**
 * What kind of table the menu is for: one the appraiser edits cell by cell
 * (`editable`), one whose cells are captured but whose columns are the
 * calculation's (`capture`), or one the calculation writes (`generated`).
 */
export type TableMenuKind = "editable" | "capture" | "generated";

export type TableMenuAction =
  | "select-all"
  | "cut" | "copy" | "paste" | "paste-values"
  | "insert-row-above" | "insert-row-below" | "insert-column-left" | "insert-column-right" | "delete-row" | "delete-column"
  | "edit-formula" | "fill-column" | "fill-row" | "fill-column-empty" | "fill-row-empty" | "remove-formula"
  | "format" | "format-decimals" | "clear" | "check-box" | "check-box-column"
  | "bold" | "italic" | "underline" | "align" | "clear-format" | "copy-format-column" | "copy-format-row"
  | "rename" | "move-left" | "move-right" | "group-leave" | "group-join" | "column-width" | "column-autofit" | "autofit-columns" | "sort-asc" | "sort-desc" | "hide-column" | "show-column" | "column-format" | "column-decimals"
  | "duplicate-row" | "move-row-up" | "move-row-down" | "hide-row" | "show-row"
  | "table-format" | "caption-show" | "caption-hide" | "table-page-break"
  | "block-rename" | "block-copy" | "block-duplicate" | "block-move" | "block-hide" | "block-show" | "block-page-break" | "block-print-title" | "block-delete";

export type TableMenuItem = {
  action: TableMenuAction;
  label: string;
  disabled?: boolean;
  /** Why the item is disabled, shown as a tooltip. */
  hint?: string;
  destructive?: boolean;
  /** A choice that is on or off («Imprimir título»): shown with its check. */
  checked?: boolean;
  /**
   * The item opens a submenu the component fills: the operations, or the
   * "Unidades de valor" and "Decimales" of a value, the same as a concept's.
   */
  submenu?: "operations" | "units" | "decimals" | "align";
};

export type TableMenuGroup = TableMenuItem[];

/** Why a structural item of a table the calculation lays out is disabled. */
export const GENERATED_STRUCTURE_HINT = "Las filas y columnas de esta tabla las fija el cálculo.";
/** Why a formula item of a table the calculation writes is disabled. */
export const GENERATED_FORMULA_HINT = "Las cifras de esta tabla las escribe el cálculo; cámbialas en su panel.";
/** Why the format items of a capture table are disabled, and where the printed table takes its format. */
export const CAPTURE_FORMAT_HINT = "Esta tabla es de captura. Su formato al imprimir (título, ancho, espacio, sangría y decimales) se elige en «Formato de la tabla» de su bloque en el dictamen.";
/** Why "Unidades de valor" is disabled in a table the calculation writes: its figures carry their unit. */
export const GENERATED_UNITS_HINT = "Las cifras de esta tabla llevan la unidad que escribe el cálculo; aquí se eligen negrita, alineación y decimales.";
/** Why a cell that is not an input cannot be edited. */
export const COMPUTED_CELL_HINT = "Esta cifra la calcula el sistema; no se escribe.";
/** Why a paste item is disabled. */
export const NO_PASTE_HINT = "No hay nada copiado.";
/** Why an item that needs a formula is disabled. */
export const NO_FORMULA_HINT = "La celda no tiene fórmula todavía.";
/** Why "Copiar a toda la columna/fila" is disabled: there is nothing to copy. */
export const EMPTY_CELL_HINT = "La celda está vacía: escribe un valor o una fórmula para copiarlo.";
/** Why a row or a column cannot be deleted. */
export const LAST_COLUMN_HINT = "La tabla no puede quedarse sin columnas.";
export const LAST_ROW_HINT = "La tabla no puede quedarse sin filas.";
export const FIXED_COLUMN_HINT = "Esta columna forma parte de la estructura de la tabla.";
export const NO_NEW_ROWS_HINT = "Esta tabla no toma filas nuevas desde aquí.";

export type CellMenuTarget = {
  kind: "cell";
  /** The cell takes typing (a value or a formula). */
  editable: boolean;
  /** The cell holds a formula: it can be copied to its column and its row. */
  hasFormula: boolean;
  /** The cell holds a written value (not a formula): it is copied to the empty cells of its column and its row. */
  hasValue?: boolean;
  /** Something is in the clipboard to paste. */
  canPaste: boolean;
  canInsertRow: boolean;
  canInsertColumn: boolean;
  canDeleteColumn: boolean;
  canDeleteRow: boolean;
  /**
   * Cells selected with the one clicked (video 5.7); more than one, the
   * items say so and act on all of them: copy, cut, paste, clear and format.
   */
  selected?: number;
  /**
   * Rows the selection reaches, the clicked cell's among them (video 10.2,
   * 01:35: «selecciono varias filas, le doy eliminar filas y solo me elimina
   * una»): more than one, «Eliminar filas» takes all of them.
   */
  rows?: number;
  /** Items disabled for a reason of their own (a row or a column the calculation writes), by action. */
  reasons?: MenuReasons;
};

/** Items of the menu disabled for a reason of their own, by action, over what the table allows. */
export type MenuReasons = Partial<Record<TableMenuAction, string>>;

export type ColumnMenuTarget = {
  kind: "column";
  canInsertBeside: boolean;
  canRename: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  canDelete: boolean;
  hidden: boolean;
  /** The column can be hidden in the dictamen (a generated table hides it with its layout). */
  canHide: boolean;
  /**
   * The double header the column is under (`inside`), or the nearest one it
   * can join: «Sacar de…» or «Meter en…» (video 8.13, 22:00), without
   * dragging it through every column on the way.
   */
  headerGroup?: { title: string; inside: boolean } | null;
  /** Whether it is a column of check boxes «( X ) / ( )»; absent, the item is not offered. */
  checkBoxes?: boolean;
  reasons?: MenuReasons;
};

export type RowMenuTarget = {
  kind: "row";
  canInsert: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  hidden: boolean;
  canHide: boolean;
  canDelete: boolean;
  /** Rows selected with this one; more than one, «Eliminar filas» takes all of them. */
  rows?: number;
  reasons?: MenuReasons;
};

export type BlockMenuTarget = {
  kind: "block";
  canRename: boolean;
  /** Copied and duplicated. */
  canTransfer: boolean;
  /** Moved to another section; absent, as `canTransfer`. */
  canMove?: boolean;
  hidden: boolean;
  canHide: boolean;
  pageBreakBefore: boolean;
  canPageBreak: boolean;
  /** «Imprimir título»: whether the dictamen prints the title; absent, the item is not offered. */
  titlePrinted?: boolean;
  canDelete: boolean;
  /** Why each disabled item is disabled, over the general reasons. */
  hints?: Partial<Record<"rename" | "transfer" | "move" | "hide" | "pageBreak" | "delete", string>>;
};

export type TableMenuTarget = CellMenuTarget | ColumnMenuTarget | RowMenuTarget | BlockMenuTarget;

const disabledWhen = (item: TableMenuItem, disabled: boolean, hint: string): TableMenuItem =>
  disabled ? { ...item, disabled: true, hint } : item;

/**
 * «Seleccionar todo»: every cell of the table, its headers and its title, as
 * Ctrl/⌘+A (video 10.2, 16:19: «la opción de seleccionar todos, celdas y
 * títulos, y ya que ellos vean, a estos no los quiero»). In every menu of a
 * table: a cell's, a header's and a row's.
 */
export const SELECT_ALL_ITEM: TableMenuItem = { action: "select-all", label: "Seleccionar todo (Ctrl+A)" };

/** «Eliminar fila», or «Eliminar filas (n)» on a selection that reaches several rows. */
const deleteRowLabel = (rows: number | undefined) => ((rows ?? 0) > 1 ? `Eliminar filas (${rows})` : "Eliminar fila");

/** Structure items: a generated table has none; the others follow what the table allows. */
const structural = (kind: TableMenuKind) => (item: TableMenuItem, allowed: boolean, hint: string) =>
  disabledWhen(item, kind === "generated" || !allowed, kind === "generated" ? GENERATED_STRUCTURE_HINT : hint);

function cellMenu(kind: TableMenuKind, target: CellMenuTarget): TableMenuGroup[] {
  const structure = structural(kind);
  const editable = kind !== "generated" && target.editable;
  const editableHint = kind === "generated" ? GENERATED_FORMULA_HINT : COMPUTED_CELL_HINT;
  const typing = (item: TableMenuItem, allowed = true, hint = NO_FORMULA_HINT) =>
    disabledWhen(item, !editable || !allowed, editable ? hint : editableHint);
  const canFill = target.hasFormula || Boolean(target.hasValue);
  const fillCopies = target.hasFormula ? "fórmula" : "valor";
  const formatHint = kind === "editable" ? NO_FORMULA_HINT : kind === "capture" ? CAPTURE_FORMAT_HINT : GENERATED_FORMULA_HINT;
  // A capture table does not print: its format is chosen where the dictamen prints it.
  const style = (item: TableMenuItem) => disabledWhen(item, kind === "capture", CAPTURE_FORMAT_HINT);
  const several = (target.selected ?? 0) > 1;
  const onSelection = (label: string) => (several ? `${label} (${target.selected} celdas)` : label);
  return [
    [
      typing({ action: "cut", label: onSelection("Cortar") }),
      { action: "copy", label: onSelection("Copiar") },
      typing({ action: "paste", label: "Pegar" }, target.canPaste, NO_PASTE_HINT),
      typing({ action: "paste-values", label: "Pegar solo valores" }, target.canPaste, NO_PASTE_HINT),
      SELECT_ALL_ITEM,
    ],
    [
      structure({ action: "insert-row-above", label: "Insertar fila arriba" }, target.canInsertRow, NO_NEW_ROWS_HINT),
      structure({ action: "insert-row-below", label: "Insertar fila abajo" }, target.canInsertRow, NO_NEW_ROWS_HINT),
      structure({ action: "insert-column-left", label: "Insertar columna a la izquierda" }, target.canInsertColumn, FIXED_COLUMN_HINT),
      structure({ action: "insert-column-right", label: "Insertar columna a la derecha" }, target.canInsertColumn, FIXED_COLUMN_HINT),
      structure({ action: "delete-row", label: deleteRowLabel(target.rows), destructive: true }, target.canDeleteRow, LAST_ROW_HINT),
      structure({ action: "delete-column", label: "Eliminar columna", destructive: true }, target.canDeleteColumn, LAST_COLUMN_HINT),
    ],
    [
      typing({ action: "edit-formula", label: target.hasFormula ? "Editar fórmula…" : "Insertar fórmula…" }),
      // The formula, or the value written, goes to every cell of its column or row that takes typing,
      // replacing what they hold (asked first, and undone), as Excel's fill (video 7.4, 10:26); or only
      // to the empty ones.
      typing({ action: "fill-column", label: `Copiar ${fillCopies} a toda la columna` }, canFill, EMPTY_CELL_HINT),
      typing({ action: "fill-row", label: `Copiar ${fillCopies} a toda la fila` }, canFill, EMPTY_CELL_HINT),
      typing({ action: "fill-column-empty", label: `Copiar ${fillCopies} solo a las vacías de la columna` }, canFill, EMPTY_CELL_HINT),
      typing({ action: "fill-row-empty", label: `Copiar ${fillCopies} solo a las vacías de la fila` }, canFill, EMPTY_CELL_HINT),
      ...(kind === "editable" ? [typing({ action: "edit-formula", label: "Operaciones", submenu: "operations" })] : []),
      ...(target.hasFormula && kind === "editable" ? [{ action: "remove-formula" as const, label: "Quitar fórmula" }] : []),
    ],
    [
      // "Unidades de valor" and "Decimales", as in the concepts (video 5.7); right there on the value's right click.
      disabledWhen({ action: "format", label: "Unidades de valor", submenu: "units" }, kind !== "editable", kind === "generated" ? GENERATED_UNITS_HINT : formatHint),
      // The decimals of a figure the calculation writes are only how it prints: its value stays.
      disabledWhen({ action: "format-decimals", label: "Decimales", submenu: "decimals" }, kind === "capture", formatHint),
      // On several cells, Supr clears them too.
      typing({ action: "clear", label: onSelection("Limpiar contenido") }),
      // The marks of the calculation's option tables, in any table (video 9.16, 21:00: «si se agrega otro, ya no se le marcó»).
      typing({ action: "check-box", label: onSelection("Casilla ( X ) / ( )") }),
    ],
    [
      // Bold, italic, underline and alignment of the cell or of the cells selected with it (video 5.7).
      style({ action: "bold", label: "Negrita" }),
      style({ action: "italic", label: "Cursiva" }),
      style({ action: "underline", label: "Subrayado" }),
      style({ action: "align", label: "Alineación", submenu: "align" }),
      style({ action: "clear-format", label: "Limpiar formato" }),
      // The format of the cell on its whole column or row, as Excel's brush (video 9.9, 21:00).
      style({ action: "copy-format-column", label: "Copiar formato a toda la columna" }),
      style({ action: "copy-format-row", label: "Copiar formato a toda la fila" }),
    ],
  ];
}

function columnMenu(kind: TableMenuKind, target: ColumnMenuTarget): TableMenuGroup[] {
  const structure = structural(kind);
  const own = (item: TableMenuItem, allowed: boolean, hint: string) =>
    disabledWhen(item, kind !== "editable" || !allowed, kind === "editable" ? hint : GENERATED_STRUCTURE_HINT);
  return [
    [SELECT_ALL_ITEM],
    [
      structure({ action: "insert-column-left", label: "Insertar columna a la izquierda" }, target.canInsertBeside, FIXED_COLUMN_HINT),
      structure({ action: "insert-column-right", label: "Insertar columna a la derecha" }, target.canInsertBeside, FIXED_COLUMN_HINT),
      disabledWhen({ action: "rename", label: "Renombrar" }, !target.canRename, "El nombre de esta columna lo pone el cálculo."),
      structure({ action: "move-left", label: "Mover a la izquierda" }, target.canMoveLeft, "La columna ya es la primera."),
      structure({ action: "move-right", label: "Mover a la derecha" }, target.canMoveRight, "La columna ya es la última."),
      ...(target.headerGroup
        ? [target.headerGroup.inside
          ? { action: "group-leave" as const, label: `Sacar del encabezado «${target.headerGroup.title}»` }
          : { action: "group-join" as const, label: `Meter en el encabezado «${target.headerGroup.title}»` }]
        : []),
      own({ action: "column-width", label: "Ancho de columna…" }, true, ""),
      // The width given by hand dropped: the column follows what it holds again (video obs1, 14 Dec 2026).
      own({ action: "column-autofit", label: "Autoajustar ancho de columna" }, true, ""),
      own({ action: "column-format", label: "Unidades de valor de la columna", submenu: "units" }, true, ""),
      own({ action: "column-decimals", label: "Decimales de la columna", submenu: "decimals" }, true, ""),
      // Every cell of the column a check box, marked with a click (video 9.16, 21:00).
      ...(target.checkBoxes === undefined ? [] : [{ action: "check-box-column" as const, label: "Columna de casillas ( X ) / ( )", checked: target.checkBoxes }]),
      own({ action: "sort-asc", label: "Ordenar A→Z" }, true, ""),
      own({ action: "sort-desc", label: "Ordenar Z→A" }, true, ""),
      disabledWhen(
        target.hidden ? { action: "show-column", label: "Mostrar en el dictamen" } : { action: "hide-column", label: "Ocultar en el dictamen" },
        !target.canHide,
        "Esta columna no se puede ocultar.",
      ),
    ],
    // The title of the column as it prints: bold, italic, underline and alignment, as a cell's (video 9.6, 03:00: «le falta eso… a todas las tablas»).
    // A capture table does not print: its titles take their format where the dictamen prints it.
    [
      { action: "bold", label: "Negrita" },
      { action: "italic", label: "Cursiva" },
      { action: "underline", label: "Subrayado" },
      { action: "align", label: "Alineación", submenu: "align" },
      { action: "clear-format", label: "Limpiar formato" },
    ].map((item) => disabledWhen(item as TableMenuItem, kind === "capture", CAPTURE_FORMAT_HINT)),
    [structure({ action: "delete-column", label: "Eliminar columna", destructive: true }, target.canDelete, LAST_COLUMN_HINT)],
  ];
}

function rowMenu(kind: TableMenuKind, target: RowMenuTarget): TableMenuGroup[] {
  const structure = structural(kind);
  return [
    [SELECT_ALL_ITEM],
    [
      structure({ action: "insert-row-above", label: "Insertar fila arriba" }, target.canInsert, NO_NEW_ROWS_HINT),
      structure({ action: "insert-row-below", label: "Insertar fila abajo" }, target.canInsert, NO_NEW_ROWS_HINT),
      structure({ action: "duplicate-row", label: "Duplicar fila" }, target.canInsert, NO_NEW_ROWS_HINT),
      structure({ action: "move-row-up", label: "Mover arriba" }, target.canMoveUp, "La fila ya es la primera."),
      structure({ action: "move-row-down", label: "Mover abajo" }, target.canMoveDown, "La fila ya es la última."),
      disabledWhen(
        target.hidden ? { action: "show-row", label: "Mostrar fila en el dictamen" } : { action: "hide-row", label: "Ocultar fila en el dictamen" },
        !target.canHide,
        "Las filas de esta tabla las fija el cálculo.",
      ),
    ],
    [structure({ action: "delete-row", label: deleteRowLabel(target.rows), destructive: true }, target.canDelete, LAST_ROW_HINT)],
  ];
}

function blockMenu(target: BlockMenuTarget): TableMenuGroup[] {
  const hints = target.hints ?? {};
  const transferHint = hints.transfer ?? "Este bloque no se copia ni se mueve.";
  const transfer = (item: TableMenuItem) => disabledWhen(item, !target.canTransfer, transferHint);
  return [
    [
      disabledWhen({ action: "block-rename", label: "Renombrar" }, !target.canRename, hints.rename ?? "El título de este bloque lo pone la plantilla."),
      transfer({ action: "block-copy", label: "Copiar" }),
      transfer({ action: "block-duplicate", label: "Duplicar" }),
      disabledWhen({ action: "block-move", label: "Mover a…" }, !(target.canMove ?? target.canTransfer), hints.move ?? transferHint),
      disabledWhen(
        target.hidden ? { action: "block-show", label: "Mostrar en el dictamen" } : { action: "block-hide", label: "Ocultar en el dictamen" },
        !target.canHide,
        hints.hide ?? "Este bloque siempre se imprime.",
      ),
      disabledWhen(
        { action: "block-page-break", label: target.pageBreakBefore ? "Quitar el salto de página antes" : "Salto de página antes" },
        !target.canPageBreak,
        hints.pageBreak ?? "Este bloque sigue al anterior.",
      ),
      ...(target.titlePrinted === undefined ? [] : [{ action: "block-print-title" as const, label: "Imprimir título", checked: target.titlePrinted }]),
    ],
    [disabledWhen({ action: "block-delete", label: "Eliminar bloque…", destructive: true }, !target.canDelete, hints.delete ?? "Este bloque no se puede eliminar.")],
  ];
}

/**
 * A cell of a capture table's row or column, as "Copiar fórmula/valor a toda la fila/columna" sees it;
 * null when it has no field. `text` is what was captured in it, not what it shows: a factor left
 * empty shows the 1.00 it counts as, in italics, and is still empty (video 7.4, 05:49).
 */
export type CaptureFillCell = { takesTyping: boolean; text: string; hasFormula: boolean } | null;

/** "Copiar … a toda la fila/columna" replaces what the cells hold; "… solo a las vacías", only the empty ones. */
export type CaptureFillMode = "all" | "empty";

const isEmptyCapture = (cell: NonNullable<CaptureFillCell>) => !cell.hasFormula && !cell.text.trim();

/**
 * Where "Copiar fórmula/valor a toda la fila/columna" of a capture table writes the
 * formula (or the value) of the cell at `from`: the other cells of the row or column that
 * take typing; with `empty`, only those with nothing captured. A capture's formulas are
 * arithmetic without references (=1345*235), so each copy is the same formula.
 */
export function captureFillTargets(cells: CaptureFillCell[], from: number, mode: CaptureFillMode = "empty"): number[] {
  return cells.flatMap((cell, index) => (index !== from && cell?.takesTyping && (mode === "all" || isEmptyCapture(cell)) ? [index] : []));
}

/**
 * Why a cell of a capture table is left out of "Copiar valor/fórmula a toda
 * la fila/columna": `computed`, its empty value means the system calculates
 * it (a resultant factor, the subject's area from the market, a derived
 * value) and typing there would replace the calculation; `other`, it is not
 * one more value of its row or column (the free text of a comparable). A
 * `computed` cell the appraiser already wrote in is replaced as any other.
 */
export type CaptureNoFill = "computed" | "other";

/** The cells to write, how many of them hold something that is replaced, and how many empty ones were left out because the system calculates them. */
export function captureFillPlan(
  cells: Array<(NonNullable<CaptureFillCell> & { noFill?: CaptureNoFill | null }) | null>, from: number, mode: CaptureFillMode = "empty",
): { targets: number[]; computedSkipped: number; replaced: number } {
  const candidates = captureFillTargets(cells, from, mode);
  const computedEmpty = (index: number) => cells[index]?.noFill === "computed" && isEmptyCapture(cells[index]!);
  const targets = candidates.filter((index) => cells[index]?.noFill !== "other" && !computedEmpty(index));
  return {
    targets,
    computedSkipped: candidates.filter(computedEmpty).length,
    replaced: targets.filter((index) => !isEmptyCapture(cells[index]!)).length,
  };
}

/** What the menu tells after copying: how many cells it filled or replaced and how many calculated ones it left alone. */
export function captureFillSummary(filled: number, computedSkipped: number, along: "row" | "column", replaced = 0) {
  const place = along === "row" ? "fila" : "columna";
  const skipped = computedSkipped
    ? ` Se ${computedSkipped === 1 ? "omitió 1 celda" : `omitieron ${computedSkipped} celdas`} que calcula el sistema; para cambiarla${computedSkipped === 1 ? "" : "s"}, escribe en ella${computedSkipped === 1 ? "" : "s"}.`
    : "";
  if (!filled) return `No hay celdas vacías en la ${place} para copiarlo.${skipped}`;
  const over = replaced ? ` (${replaced === 1 ? "se reemplazó 1 que tenía valor" : `se reemplazaron ${replaced} que tenían valor`})` : "";
  return `Se ${filled === 1 ? "llenó 1 celda" : `llenaron ${filled} celdas`} de la ${place}${over}.${skipped}`;
}

/** What is asked before "Copiar … a toda la fila/columna" writes over cells that hold a value or a formula. */
export function fillReplaceConfirmation(replaced: number, along: "row" | "column", copies: "fórmula" | "valor") {
  const place = along === "row" ? "fila" : "columna";
  const one = replaced === 1;
  return {
    title: one ? `¿Reemplazar 1 celda de la ${place}?` : `¿Reemplazar ${replaced} celdas de la ${place}?`,
    description: `${one ? "Tiene" : "Tienen"} un valor o una fórmula y ${one ? "se sustituye" : "se sustituyen"} por ${copies === "fórmula" ? "la fórmula copiada" : "el valor copiado"}. Puedes deshacerlo con «Deshacer». Para no tocar lo capturado, usa «Copiar ${copies} solo a las vacías».`,
    confirmLabel: "Reemplazar",
  };
}

/* ------------------------------------------------------------------ */
/*  Copy and paste of a capture cell, as Excel's (video 7.4)           */
/* ------------------------------------------------------------------ */

/** What "Copiar" took from a capture cell: its formula, when it has one, and the value it shows. */
export type CopiedCaptureCell = { formula: string | null; value: string };

/** The text "Copiar" puts in the clipboard: the formula, as Excel copies it; the value when there is none. */
export const copiedCaptureText = (copied: CopiedCaptureCell) => copied.formula ?? copied.value;

/**
 * What "Pegar solo valores" writes for the text in the clipboard: the number a
 * formula gives, not the formula without its "=" (video 7.4, 06:54: "=1/1.1"
 * pasted «1/1.1», which no factor reads, and the warning read as a limit). A
 * formula copied here whose references cannot be computed from the clipboard
 * pastes the value it showed. Null when the formula cannot be computed.
 * Anything else pastes as it is.
 */
export function pasteValuesText(text: string, copied?: CopiedCaptureCell | null): string | null {
  const typed = text.trim();
  if (!typed.startsWith("=")) return text;
  const value = parseDecimal(typed);
  if (value !== null) return String(Number(value.toPrecision(12)));
  if (copied && copiedCaptureText(copied).trim() === typed && copied.value.trim()) return copied.value.trim();
  return null;
}

/* ------------------------------------------------------------------ */
/*  The table's own items (video 7.3, 00:00)                           */
/* ------------------------------------------------------------------ */

/** The table a cell, a header, a row or the title belongs to: whether its title prints in the dictamen, and whether it starts a page. */
export type TableFormatMenuTarget = { captionShown: boolean; startsOnNewPage?: boolean };

/**
 * The last group of the right click on a cell, a header, a row's number or the
 * title of a table: "Formato de la tabla…" (title, width, space before and
 * after, indent, alignment and decimals) and its title shown or hidden in the
 * dictamen, where the appraiser looks for them (video 7.3, 00:28).
 */
export function tableFormatGroup(target: TableFormatMenuTarget): TableMenuGroup {
  return [
    { action: "table-format", label: "Formato de la tabla (espacio, sangría, decimales)…" },
    // One choice with its check, as «Imprimir título» of a block (video 8.14, 20:46: «no me aparece la palomita»).
    { action: target.captionShown ? "caption-hide" : "caption-show", label: "Mostrar el título en el dictamen", checked: target.captionShown },
    // As «Iniciar en nueva página» of a block (video 10.6, 00:17), checked when chosen.
    { action: "table-page-break", label: "Iniciar en nueva página", checked: target.startsOnNewPage === true },
    // In every menu of every table: no column keeps a width given by hand (video obs1: «para las tablas… que no haya espacios de más»).
    { action: "autofit-columns", label: "Autoajustar todas las columnas" },
  ];
}

/** The groups of a menu with the table's own group at the end, when it has one. */
export const withTableFormatGroup = (groups: TableMenuGroup[], target: TableFormatMenuTarget | null | undefined): TableMenuGroup[] =>
  (target ? [...groups, tableFormatGroup(target)] : groups);

/** The groups of the menu for what was right-clicked, in the order they are shown; a separator goes between groups. */
export function tableContextMenu(kind: TableMenuKind, target: TableMenuTarget): TableMenuGroup[] {
  switch (target.kind) {
    case "cell":
      return withReasons(cellMenu(kind, target), target.reasons);
    case "column":
      return withReasons(columnMenu(kind, target), target.reasons);
    case "row":
      return withReasons(rowMenu(kind, target), target.reasons);
    case "block":
      return blockMenu(target);
  }
}

/** The items with a reason of their own disabled, saying it. */
function withReasons(groups: TableMenuGroup[], reasons: MenuReasons | undefined): TableMenuGroup[] {
  if (!reasons) return groups;
  return groups.map((group) => group.map((item) => {
    const reason = reasons[item.action];
    return reason ? { ...item, disabled: true, hint: reason } : item;
  }));
}
