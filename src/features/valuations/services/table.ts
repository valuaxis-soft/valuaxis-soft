/**
 * Table V2 — Canonical Table model with stable row/column identities,
 * typed cells, formula support, and backward-compatible normalization.
 *
 * This module is pure TypeScript — no React, no side effects.
 */

import type { CellAnchors } from "../calculation/free-formula";
import type { ConceptValueFormat } from "../model";
import { parseAgrarianHectares } from "./concept-value-format";

/* ================================================================== */
/*  TABLE V2 CANONICAL TYPES                                           */
/* ================================================================== */

export type TableCellColumnType =
  | "text"
  | "number"
  | "currency"
  | "percent"
  | "date"
  | "measurement"
  | "boolean";

export type TableCellFormat = {
  type: TableCellColumnType;
  /** For currency: "mxn" etc. For measurement: "m", "m2", etc. */
  unit?: ConceptValueFormat;
  /** Custom unit label when type is "measurement" and unit is "custom" */
  customUnit?: string;
  /** Decimal places for number/currency/percent (null = auto) */
  precision?: number | null;
};

/**
 * What a cell of a calculation's page is while it is captured: the figure
 * with all its decimals (the text prints two), the formula the calculation
 * computes it with and the one the appraiser typed over it. Only in the pages
 * as the editor captures them (`CapturePages`); a document never keeps it.
 */
export type CalculatedFigure = {
  /** The figure with its decimals; null while it is not there. */
  value: number | null;
  /** The calculation's own formula, with references to the cells of its pages. */
  formula?: TableFormula;
  /** The formula typed over it, as the capture keeps it; null when a plain number was typed. */
  typed?: string | null;
  /** The step of the calculation that gives it, where a figure typed over it enters (engine/trace.ts). */
  step?: string;
};

export type TableCellV2 =
  | {
      kind: "value";
      value: string;
      format?: TableCellFormat;
      calc?: CalculatedFigure;
      /**
       * The datum of the valuation the cell follows, brought with «Buscar
       * texto» (video 9.12, 08:27): its text is written again whenever that
       * datum changes (cell-links.ts). Typing in the cell takes it off.
       */
      link?: string;
      /** A figure of a table the calculation writes, typed over by the appraiser (see `GeneratedTableLayout.cellValues`). */
      typedOver?: true;
    }
  | {
      kind: "formula";
      formula: TableFormula;
      format?: TableCellFormat;
      /** A formula written over a figure of the calculation (see `GeneratedTableLayout.cellValues`). */
      typedOver?: true;
    };

export type TableColumn = {
  id: string;
  name: string;
  format?: TableCellFormat;
  /** A column of check boxes «( X ) / ( )»: each cell is marked with a click, and a new row brings its «( )». */
  checkBox?: true;
};

export type TableRow = {
  id: string;
  cells: Record<string, TableCellV2>;
};

export type TableV2 = {
  id: string;
  title: string;
  version: 2;
  columns: TableColumn[];
  rows: TableRow[];
  enabled?: boolean;
  /** Optional structural schema — absent = free table */
  schema?: TableSchema;
  /**
   * Results of the table's formulas ("rowId:columnId" → result) as computed
   * across the whole valuation, where a formula may use other tables and
   * concepts. Derived on every change of the document and never saved.
   */
  formulaResults?: Record<string, FormulaResult>;
  /** The results of the formulas in the rows of its boxes, by row key; derived the same way and never saved. */
  boxResults?: Record<string, FormulaResult>;
};

/* ================================================================== */
/*  SCHEMA TYPES (Phase 3A)                                            */
/* ================================================================== */

export type ColumnCapability = {
  removable?: boolean;
  movable?: boolean;
  headerEditable?: boolean;
  clearable?: boolean;
};

export type StructuralZone =
  | { id: string; kind: "fixed"; columnIds: string[] }
  | {
      id: string;
      kind: "dynamic";
      columnIds: string[];
      minColumns?: number;
      maxColumns?: number;
      allowInsert?: boolean;
      allowRemove?: boolean;
      allowReorder?: boolean;
    };

export type HeaderGroup = {
  id: string;
  title: string;
  titleEditable?: boolean;
  zoneId: string;
};

export type TableResultGroup = {
  id: string;
  position: "bottom";
  align?: "start" | "center" | "end";
  items: TableResultItem[];
};

export type TableResultItem = {
  id: string;
  label: string;
  labelEditable?: boolean;
  formula?: TableFormula;
  format?: TableCellFormat;
  required?: boolean;
};

export type ColumnPresentation = {
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  /** How the printed document aligns the cells of the column; left when missing. */
  align?: "left" | "center" | "right";
  /** Figures stay on one line in the printed document. */
  noWrap?: boolean;
  /** Printed in bold: the resultant factors of the calculation tables. */
  bold?: boolean;
  /**
   * The most the column takes in the editor while it follows its content
   * (px): a long line («Características» of a comparable) is cut there with
   * its whole text in the field. Only the editor reads it; the dictamen
   * prints the column as ever, and a width given by hand wins.
   */
  editorMaxWidth?: number;
};

export type TableSummaryRow = {
  /**
   * Names the row inside its box, so the appraiser's label for it follows it
   * when rows before it come and go; absent, its place in the box.
   */
  id?: string;
  label: string;
  value: string;
  /** Printed with an "x" beside it: the option chosen among the rows of the box. */
  mark?: boolean;
  /** "strong" is a boxed partial value; "total" is the dark bar of the final value; "bold" is a concluded value among the rows of a box: label and figure in bold. */
  emphasis?: "strong" | "total" | "bold";
};

/**
 * Labels and values printed with a table as written, without formulas: what
 * the calculation starts from above it, and its subtotals and final value
 * below. Consecutive boxes aligned start, center and end share one line.
 */
export type TableSummaryBox = {
  id: string;
  position: "top" | "bottom";
  align?: "start" | "center" | "end";
  /** Text printed to the left of the box. */
  caption?: string;
  rows: TableSummaryRow[];
};

/**
 * A note printed as written: above the table and its boxes ("top"), right
 * under the table, before its boxes ("table"), or under the boxes ("bottom").
 * A heading prints as a small bold title of its own, before the notes after it.
 */
/**
 * `small`: a source note, printed smaller than the table («Fuente: …»).
 * `justification`: the justification of the factors, written in the
 * capture's own fields: it prints in the tones of the document's palette and
 * is edited in those fields, not in the list of the table's notes.
 * `fromApproach`: with `justification`, the summary the annex of the factors
 * takes from each approach: the editor shows it as it prints, written there.
 */
export type TableNote = {
  position: "top" | "table" | "bottom";
  label?: string;
  text: string;
  heading?: boolean;
  small?: boolean;
  justification?: boolean;
  fromApproach?: boolean;
};

/** A row of the appraiser's own in a box: what it reads and its figure, written or computed. */
export type BoxOwnRow = {
  id: string;
  label: string;
  /** As written; empty when `cell` holds a formula. */
  value: string;
  /** A formula, as a cell's: it may read cells of any table, concepts and other rows of the boxes. */
  cell?: TableCellV2;
};

/** How the appraiser arranged the rows of a box under a table the calculation writes. */
export type GeneratedBoxRows = {
  /** Row keys (`summaryRowKey`) in the order shown; a row not named keeps its place after the one before it. */
  order?: string[];
  /** Row keys left out of the dictamen; the editor shows them faded. */
  hidden?: string[];
  /** Rows of the appraiser's own, by id; their key is `boxId.id`. */
  extra?: BoxOwnRow[];
  /** Rows of the calculation taken out of the box: neither printed nor shown, and put back from the list under the boxes. */
  removed?: string[];
  /** Keys of rows of other boxes dragged to this one. */
  taken?: string[];
};

/** The background of a row of a box, in the colours of the document's palette. */
export type BoxShade = "none" | "pastel" | "solid";

/** The letter of a row or a title of a box, as the «Tamaño» of a formula (video 9.15, 03:31: «aumentar su tamaño, como tipo lo de las fórmulas»). */
export type BoxTextSize = "normal" | "large" | "xlarge";

/**
 * What was chosen for a row of a box, over how the calculation prints it; only
 * what was chosen is kept. The title of a box keeps its own under the key of
 * its caption (`summaryCaptionKey`, video 9.15, 02:37).
 */
export type BoxRowStyle = { bold?: boolean; italic?: boolean; underline?: boolean; shade?: BoxShade; size?: BoxTextSize };

/** Left, centre or right: where a box sits in its line, and where its text sits inside it. */
export type BoxAlign = "start" | "center" | "end";

/**
 * How the figure of a row of a box prints, whatever wrote it (video 9.15,
 * 04:26–06:06): «Unidades de valor» and «Decimales» (`format`), «En letra»
 * (`words`) and «Redondeo» (`rounding`, Excel ROUND digits), which formulas
 * that read the row read too.
 */
export type BoxValueFormat = { format?: TableCellFormat; words?: boolean; rounding?: number };

/** A line of boxes, over or under the table: one to three, from left to right. */
export type BoxLine = {
  id: string;
  position: "top" | "bottom";
  /** Where a box alone in its line sits. */
  align?: "start" | "center" | "end";
  boxes: string[];
};

/**
 * How the appraiser arranged the boxes of a table («recuadros de valores»,
 * videos 9.2, 9.3 and 10.2); absent, the arrangement of the calculation
 * (`defaultBoxLines`). See docs/VALUATION_SECTIONS.md, «Recuadros de
 * valores».
 */
export type BoxArrangement = {
  lines?: BoxLine[];
  /** Boxes of the appraiser's own: their rows are `boxRows[id].extra`. */
  own?: Array<{ id: string; position?: "top" | "bottom" }>;
  /** Boxes left out of the dictamen; the editor shows them faded. */
  hidden?: string[];
  /** Boxes taken out: put back from the list under the boxes. */
  removed?: string[];
  /** Boxes whose title (the calculation's caption) was cleared. */
  untitled?: string[];
  /** By row key. */
  styles?: Record<string, BoxRowStyle>;
  /** How each row's figure prints, by row key. */
  values?: Record<string, BoxValueFormat>;
  /**
   * The figure written over the calculation's in a row it writes, by row key
   * (video 9.17, 00:00: «todo editable»): it prints and is read in its place;
   * emptied, the calculation's figure is back.
   */
  typed?: Record<string, string>;
  /** How each box looks on its own, by box id, over what the table sets for all (`BoxLook`). */
  looks?: Record<string, BoxLook>;
  /**
   * What was chosen for the boxes over the table and for the ones under it,
   * each group on its own (video of 15 Dec 2026: «deberían de ser
   * independientes»). Absent, what the table sets for all (`boxFrame`,
   * `boxStyle`), as a valuation saved before reads.
   */
  groups?: Partial<Record<"top" | "bottom", BoxGroupLook>>;
};

/**
 * The frame, the width and the relief of one group of boxes. Every choice is
 * written, also the ones that mean «none» (`auto`, `false`, `none`), so a
 * group never falls back to what the other one, or the table, has.
 */
export type BoxGroupLook = { frame?: TableFrame | "auto"; fit?: boolean; relief?: "shadow" | "tone" | "none" };

/**
 * The options of one box, as a concept has them (video 10.2, 18:44 and 10:07:
 * «todos los recuadritos de valores, arriba o abajo de la tabla, deben traer
 * sus marcos… ajustar al contenido… y si lo quiero en la izquierda, centrarlo,
 * a la derecha»): its frame, as wide as what it holds, and its place in a
 * line it shares. Absent, what its group sets for all its boxes.
 */
export type BoxLook = {
  frame?: TableFrame;
  fit?: boolean;
  /** «Alineación del recuadro»: its place in a line it shares. */
  align?: BoxAlign;
  /** «Alineación del texto»: where its rows and its title sit inside it (video of 15 Dec 2026); absent, as always, the figures at the right. */
  text?: BoxAlign;
};

/** The boxes of a table of the appraiser's own, kept as the ones of a table the calculation writes. */
export type TableBoxes = Pick<GeneratedTableLayout, "boxLabels" | "boxRows" | "boxes" | "boxFrame" | "boxStyle">;

/**
 * How the boxes of a table look beyond their frame (video 9.11, 03:15 and
 * 19:43): as wide as what each holds instead of sharing their line
 * (`fit`), and a relief so they do not read flat (`relief`): a shadow at
 * their side or a soft tone inside. Absent, as always.
 */
export type TableBoxStyle = { fit?: boolean; relief?: "shadow" | "tone" };

/**
 * A column the appraiser adds to a table the calculation writes: text or
 * formulas that print and do not enter the calculation, by row id.
 */
export type GeneratedExtraColumn = {
  id: string;
  name: string;
  /** The column it prints after; null, at the end (when the layout has no `order`). */
  after: string | null;
  /** Plain text written in each row, by row id. */
  values: Record<string, string>;
  /** Cells with a formula or a format of their own, by row id; over `values`. */
  cells?: Record<string, TableCellV2>;
  /** "Unidades de valor" and "Decimales" of the column. */
  format?: TableCellFormat;
  /** A column of check boxes (`TableColumn.checkBox`). */
  checkBox?: true;
};

/**
 * A row the appraiser adds to a table the calculation writes (a total, a
 * note): its cells, text or formulas, by column id; they print and do not
 * enter the calculation.
 */
export type GeneratedExtraRow = {
  id: string;
  /** The row of the calculation it prints after; null, before the first one. */
  after: string | null;
  /** It was after every row of the calculation (a total, a note): it stays last when the calculation writes more rows. */
  last?: boolean;
  cells: Record<string, TableCellV2>;
};

/**
 * A note of a table the calculation writes as the appraiser left it: one of
 * the calculation's (`key`), with his text when he changed it, or one of his
 * own (no `key`); `removed` keeps a note of the calculation out.
 */
export type GeneratedTableNote = TableNote & { key?: string; removed?: boolean; edited?: boolean };

/** A double header the appraiser set on a table the calculation writes: one title over these columns. */
export type GeneratedHeaderGroup = { id: string; title: string; columnIds: string[] };

/**
 * How the appraiser set a table the calculation writes, as he edits it in
 * the editor like any configurable table: what the calculation writes stays
 * its own, and this is applied over it every time it writes the table again.
 */
export type GeneratedTableLayout = {
  /** Columns left out of the printed table, by id; the editor keeps showing them, faded. */
  hidden?: string[];
  /**
   * Columns of the calculation the appraiser took out («Eliminar columna»,
   * video 8.9): neither printed nor shown; «Volver a mostrar» under the table
   * or Ctrl+Z puts them back.
   */
  removed?: string[];
  /**
   * The notes of the table as the appraiser left them (video 8.7: «que se
   * vean, editables, agregar, quitar, mover»), in their order; absent, the
   * calculation's. Each note of the calculation keeps its key (`noteKey`), so
   * the next calculation writes its text again unless the appraiser changed it.
   */
  notes?: GeneratedTableNote[];
  /** Rows left out of the printed table, by id. */
  hiddenRows?: string[];
  /** Rows of the calculation the appraiser took out («Eliminar fila», video 8.16, 26:25): neither printed nor shown; «Volver a mostrar» puts them back. */
  removedRows?: string[];
  /** Texts of the calculation the appraiser rewrote or cleared, by "rowId:columnId", in the columns of `editableText`. */
  cellTexts?: Record<string, string>;
  /**
   * Figures of the calculation the appraiser typed over, a value or a formula,
   * by "rowId:columnId" (video 9.17, 00:00: «no dejárselos bloqueados en nada
   * de los cálculos… que mejor se muestre la fórmula y lo puedan recalcular»):
   * the table shows and prints his, marked, and the calculation keeps its own
   * in the table's source, to go back to.
   */
  cellValues?: Record<string, TableCellV2>;
  /** Headers renamed, by column id or header group id. */
  labels?: Record<string, string>;
  /** The title the table goes by in the editor (and prints with, when its title prints). */
  title?: string;
  /** The columns as shown, the calculation's and the appraiser's; absent, the calculation's order. */
  order?: string[];
  /** The double headers as the appraiser left them; absent, the calculation's. */
  groups?: GeneratedHeaderGroup[];
  extraColumns?: GeneratedExtraColumn[];
  extraRows?: GeneratedExtraRow[];
  /** "Unidades de valor" and "Decimales" of the calculation's columns, by column id. */
  formats?: Record<string, TableCellFormat>;
  /** "Unidades de valor" and "Decimales" of a cell of the calculation, by "rowId:columnId". */
  cellFormats?: Record<string, TableCellFormat>;
  /** Widths given by hand (px), by column id. */
  widths?: Record<string, number>;
  /**
   * Labels of the boxes under or above the table renamed, by `boxId.rowKey`
   * (see `summaryRowKey`) or `boxId.caption`: "Valor físico de reposición"
   * printed as "Valor neto de reposición", keeping the figure.
   */
  boxLabels?: Record<string, string>;
  /**
   * The rows of each box as the appraiser arranged them, by box id (video
   * 8.7, 13:10: «agregar, quitar, ocultar y reacomodar, como una tablita»):
   * their order by row key, the ones hidden in the dictamen and rows of his
   * own (a label and a value as written, never calculated).
   */
  boxRows?: Record<string, GeneratedBoxRows>;
  /** Where each box goes, the appraiser's own boxes and how their rows print. */
  boxes?: BoxArrangement;
  /** How thick the frame of the boxes prints (video 9.2, 20:05), or none (video 9.10); absent, as always (1.5 px). */
  boxFrame?: TableFrame;
  /** Width and relief of the boxes (video 9.11). */
  boxStyle?: TableBoxStyle;
  /** "Formato de la tabla": how wide it prints, over what the calculation set. */
  widthMode?: TableWidthMode;
  /** "Formato de la tabla": decimals its figures print with (0–4); the calculation's values are kept whole. */
  decimals?: number;
  /** "Formato de la tabla": its title printed above it (false) or not (true); absent, as the calculation set it. */
  hideCaption?: boolean;
  /** Bold, italic, underline, alignment and decimals of cells, headers and the title, chosen with a selection of cells (see `table-cell-style.ts`). */
  cellStyles?: Record<string, TableCellStyle>;
} & TablePrintLayout;

/**
 * How a cell, a column's header or the table's title is printed, chosen on a
 * selection of cells (video 5.7): bold, italic, underline and alignment. Only
 * what was chosen is kept; `false` takes off a weight the cell has by default
 * (a header is bold). `decimals` is for the figures of a table the
 * calculation writes, whose values never change: a configurable table keeps
 * its decimals in the cell's format.
 */
export type TableCellStyle = {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: TableAlign;
  decimals?: number;
};

/**
 * "Formato de la tabla": room before and after the table in the dictamen (px,
 * as the concepts' "Espacio antes/después"), its indent from the left (px) and,
 * when it is narrower than the page, where it sits.
 */
export type TablePrintLayout = {
  spacingBefore?: number;
  spacingAfter?: number;
  indent?: number;
  align?: TableAlign;
  /** Height of the header row and of the rows (video 9.3, 26:08); absent, as the format prints them. */
  headerHeight?: TableRowHeight;
  rowHeight?: TableRowHeight;
  /** The frame around the table and the lines between its rows; absent, as the format prints them. */
  frame?: TableFrame;
  rules?: TableRules;
  /** The frame closes the titles of the columns too, not only the rows (video 9.2, 20:50); absent, only the rows. */
  frameHeader?: boolean;
  /**
   * «Iniciar en nueva página» (video 10.6, 00:17): the table, with what opens
   * it, starts at the top of the next page, as a block or a subbloque can;
   * absent, it follows what is before it as always.
   */
  startOnNewPage?: boolean;
};

/** "compact": as tight as the rate table of the income approach; "normal" and "wide"; a number, the least height of the row in px. */
export type TableRowHeight = "compact" | "normal" | "wide" | number;
/** How thick the frame around a table is; "none", no frame. */
export type TableFrame = "none" | "thin" | "medium" | "thick";
/** How thick the lines between the rows of a table are; "none", no lines. */
export type TableRules = TableFrame;

export type TableAlign = "left" | "center" | "right";

export type GeneratedTableState = { source: TableV2; layout: GeneratedTableLayout };

/** What a capture table of the construction section captures; `unlinked`, the appraiser took it off the cost approach. */
export type TableCaptureMarker = { kind: "types" | "installations"; unlinked?: boolean };

export type TableSchema = {
  presetId?: string;
  zones: StructuralZone[];
  headerGroups?: HeaderGroup[];
  capabilities?: Record<string, ColumnCapability>;
  resultGroups?: TableResultGroup[];
  columnPresentation?: Record<string, ColumnPresentation>;
  summaryBoxes?: TableSummaryBox[];
  /** The boxes the appraiser added to a table of his own. */
  ownBoxes?: TableBoxes;
  /**
   * The columns of a method's settings (the weights A, B and C of the
   * mexican method, its exponent, a residual value, a table of factors): their
   * values are the method's, not the property's, and a template without data
   * keeps them as it keeps the formulas (structure-transfer.ts).
   */
  settingColumns?: string[];
  /** Nothing but its boxes («Recuadro de valores» added to a block): no grid in the editor nor in the dictamen. */
  boxesOnly?: boolean;
  /**
   * A table of the goal programming of «Método» (video 9.15): its comparables
   * and criteria, or the coefficients «Resolver como LINGO» writes
   * (services/goal-program-table.ts). It prints and is edited as any table.
   */
  goalProgram?: "comparables" | "coefficients";
  /** The title names the table in the editor and is not printed above it. */
  hideCaption?: boolean;
  /**
   * The title the calculation gives it does not print, the one the appraiser
   * gave it does, unless he chose otherwise in «Mostrar el título».
   */
  captionWhenNamed?: boolean;
  /**
   * A table the calculation writes, as the appraiser set its columns: the
   * table as the calculation wrote it and the columns hidden, renamed or added
   * (see calculation/generated-table-layout.ts). The table itself is what prints.
   */
  generated?: GeneratedTableState;
  /**
   * A table of the construction section that is the capture of the cost
   * approach (video 5.3): each row a construction type or a special
   * installation (see calculation/construction-capture.ts).
   */
  capture?: TableCaptureMarker;
  /** Notes printed as written: above the table and its boxes, or under them. */
  notes?: TableNote[];
  /**
   * The only rows printed with the alternate color of the table, by id; the
   * others print white. Absent, the rows alternate as in every table (the
   * «calificación» rows of the rate table, 24 nov 2026).
   */
  shadedRows?: string[];
  /**
   * Printed with tight rows, the shaded ones thinner still, so a long table
   * fits its page (the rate table of the income approach, video 8.16, 24:26).
   */
  compact?: boolean;
  /**
   * Columns of a table the calculation writes whose texts the appraiser may
   * rewrite or clear («Concepto» of «Tasa a utilizar»), by id; its figures
   * stay the calculation's.
   */
  editableText?: string[];
  /**
   * Printed whole on one page when it fits one: it moves to the next page
   * instead of breaking by rows (the rate table of the income approach).
   */
  keepTogether?: boolean;
  /**
   * A grid of labels and marks printed as written, like the offer level of the
   * appraiser's format: no header row, no rules or shading, in bold.
   */
  plain?: boolean;
  /** "content": the printed table is as wide as its columns need; absent or "page", the width of the page. */
  widthMode?: TableWidthMode;
  /**
   * What «Aplicar a todo el documento» gave the table last (its heights,
   * frame, lines and width): a new table is made with it even after one of
   * the others was changed apart (video 9.12, 10:02; table-format-scope.ts).
   */
  documentFormat?: TableDocumentFormat;
  /**
   * Decimals the results of the table's formulas are shown with (0–4), in the
   * editor and in print; a cell with a format of its own keeps it. Absent, a
   * result follows its sources.
   */
  decimals?: number;
  /** Columns and rows the editor keeps and the dictamen does not print, by id. */
  hiddenColumns?: string[];
  hiddenRows?: string[];
  /** Bold, italic, underline, alignment (and decimals, in a table the calculation writes) of cells, headers and the title, by `table-cell-style.ts` key. */
  cellStyles?: Record<string, TableCellStyle>;
} & TablePrintLayout;

/** Most decimals the results of a table can be asked to show. */
export const TABLE_DECIMALS_MAX = 4;

export type TableWidthMode = "page" | "content";

/* ================================================================== */
/*  FORMULA AST TYPES                                                  */
/* ================================================================== */

/** A cell a formula reads; the "$" it was written with ($B$2, B$2, $B2) stays with it. */
export type FormulaCellCorner = { rowId: string; columnId: string } & CellAnchors;

export type FormulaCellRef = {
  type: "cell";
  /** The table of the cell; the formula's own table when missing. */
  tableId?: string;
} & FormulaCellCorner;

export type FormulaRowRef = {
  type: "row";
  rowId: string;
};

export type FormulaColumnRef = {
  type: "column";
  columnId: string;
};

export type FormulaRangeRef = {
  type: "range";
  cells: Array<{ rowId: string; columnId: string }>;
};

/**
 * The cells between two corners as the table shows them now (A1:A5): rows
 * and columns inserted between the corners join the range.
 */
export type FormulaSpanRef = {
  type: "span";
  tableId?: string;
  from: FormulaCellCorner;
  to: FormulaCellCorner;
};

/** The value of a concept of the valuation. */
export type FormulaConceptRef = {
  type: "concept";
  conceptId: string;
};

export type FormulaConstantRef = {
  type: "constant";
  value: number;
};

export type FormulaOperand =
  | FormulaCellRef
  | FormulaRowRef
  | FormulaColumnRef
  | FormulaRangeRef
  | FormulaSpanRef
  | FormulaConceptRef
  | FormulaConstantRef;

export type FormulaBinaryOp = "ADD" | "SUBTRACT" | "MULTIPLY" | "DIVIDE" | "MODULO" | "POWER";

export type FormulaCompareOp =
  | "EQUAL"
  | "NOT_EQUAL"
  | "GREATER_THAN"
  | "GREATER_OR_EQUAL"
  | "LESS_THAN"
  | "LESS_OR_EQUAL";

export type FormulaExpression =
  | { type: "operand"; operand: FormulaOperand }
  | { type: "binary"; operator: FormulaBinaryOp; left: FormulaExpression; right: FormulaExpression }
  | { type: "compare"; operator: FormulaCompareOp; left: FormulaExpression; right: FormulaExpression }
  | { type: "function"; name: string; args: FormulaExpression[] }
  | { type: "constant"; value: number };

export type TableFormula = {
  expression: FormulaExpression;
  description?: string;
};

/** Deepest and largest formula read from storage; anything beyond was not written in the editor. */
const STORED_FORMULA_MAX_DEPTH = 64;
const STORED_FORMULA_MAX_NODES = 5_000;

/**
 * A formula read from stored JSON, or undefined when it does not have the
 * shape of one. The evaluator tolerates a malformed formula; this keeps what
 * is not a formula at all out of the model.
 */
export function readStoredFormula(value: unknown): TableFormula | undefined {
  let nodes = 0;
  const isExpression = (candidate: unknown, depth: number): boolean => {
    if (typeof candidate !== "object" || candidate === null || depth > STORED_FORMULA_MAX_DEPTH || ++nodes > STORED_FORMULA_MAX_NODES) return false;
    const node = candidate as Record<string, unknown>;
    switch (node.type) {
      case "constant":
        return typeof node.value === "number";
      case "operand":
        return typeof node.operand === "object" && node.operand !== null && typeof (node.operand as { type?: unknown }).type === "string";
      case "binary":
      case "compare":
        return typeof node.operator === "string" && isExpression(node.left, depth + 1) && isExpression(node.right, depth + 1);
      case "function":
        return typeof node.name === "string" && Array.isArray(node.args) && node.args.every((arg) => isExpression(arg, depth + 1));
      default:
        return false;
    }
  };
  if (typeof value !== "object" || value === null) return undefined;
  const expression = (value as { expression?: unknown }).expression;
  return isExpression(expression, 0) ? { expression: expression as FormulaExpression } : undefined;
}

/* ================================================================== */
/*  FORMULA EVALUATION RESULT                                          */
/* ================================================================== */

export type FormulaResult =
  /** `money`: the value is an amount of money, as far as its sources tell. */
  /** `blank`: every cell and concept it reads is empty; it prints nothing where an empty value prints nothing (print rule 3). */
  /** `unit`: a surface (m², ha) or a unit value ($/m², $/ha) the value is in, as far as its sources tell (print rule 7). */
  | { ok: true; value: number; money?: boolean; blank?: boolean; unit?: ConceptValueFormat }
  | {
      ok: false;
      /** Only because what it reads is empty. */
      blank?: boolean;
      error:
        | "DIVIDE_BY_ZERO"
        | "INVALID_NUMBER"
        | "MISSING_REFERENCE"
        | "DELETED_ROW"
        | "DELETED_COLUMN"
        | "CIRCULAR_REFERENCE"
        | "INVALID_OPERATION"
        | "UNKNOWN_FUNCTION";
      detail?: string;
    };

/* ================================================================== */
/*  LEGACY TABLE (current persisted shape)                             */
/* ================================================================== */

export type TableLegacy = {
  id: string;
  title: string;
  columns: string[];
  columnKeys?: string[];
  rows: string[][];
  boundaryDistanceFormats?: Array<{
    valueFormat?: ConceptValueFormat;
    customUnit?: string;
  }>;
  enabled?: boolean;
};

/* ================================================================== */
/*  LEGACY → V2 NORMALIZATION                                          */
/* ================================================================== */

/**
 * Normalize a legacy TableContent into a canonical TableV2.
 *
 * Legacy shape:
 *   columns: string[]
 *   columnKeys?: string[]
 *   rows: string[][]
 *
 * Normalized shape:
 *   columns: TableColumn[]  (stable IDs)
 *   rows: TableRow[]        (stable IDs, cell map per row)
 *
 * Preserves all existing values. No data loss.
 */
export function normalizeTableToV2(legacy: TableLegacy): TableV2 {
  const columnKeys = legacy.columnKeys ?? legacy.columns.map((_, i) => `column-${i + 1}`);

  const columns: TableColumn[] = legacy.columns.map((name, i) => ({
    id: columnKeys[i] ?? generateColumnId(),
    name,
  }));

  const rows: TableRow[] = legacy.rows.map((row, rowIdx) => {
    const cells: Record<string, TableCellV2> = {};
    columns.forEach((col, colIdx) => {
      const raw = row[colIdx] ?? "";
      cells[col.id] = { kind: "value", value: raw };
    });
    return {
      id: `r-${legacy.id}-${rowIdx}`,
      cells,
    };
  });

  return {
    id: legacy.id,
    title: legacy.title,
    version: 2,
    columns,
    rows,
    enabled: legacy.enabled,
  };
}

/* ================================================================== */
/*  STRICT VALIDATION                                                  */
/* ================================================================== */

let columnIdCounter = 0;
function generateColumnId(): string {
  return `col-${++columnIdCounter}-${Date.now().toString(36)}`;
}

let rowIdCounter = 0;
function generateRowId(): string {
  return `row-${++rowIdCounter}-${Date.now().toString(36)}`;
}

/**
 * Strict structural validation — determines if an object is a fully valid TableV2.
 *
 * Checks beyond version === 2:
 *   - columns is a non-empty array of objects with string id and string name
 *   - rows is an array of objects with string id and an object cells
 *   - every row has a cell entry for every column
 */
export function isValidTableV2(table: unknown): table is TableV2 {
  if (typeof table !== "object" || table === null) return false;
  const t = table as Record<string, unknown>;
  if (t.version !== 2) return false;
  if (!Array.isArray(t.columns) || t.columns.length === 0) return false;
  if (!Array.isArray(t.rows)) return false;

  for (const col of t.columns) {
    if (typeof col !== "object" || col === null) return false;
    const c = col as Record<string, unknown>;
    if (typeof c.id !== "string" || !c.id) return false;
    if (typeof c.name !== "string") return false;
  }

  const colIds = new Set((t.columns as TableColumn[]).map((c) => c.id));

  for (const row of t.rows) {
    if (typeof row !== "object" || row === null) return false;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) return false;
    if (typeof r.cells !== "object" || r.cells === null) return false;
    // Every column must have a cell entry
    for (const colId of colIds) {
      if (!(colId in (r.cells as Record<string, unknown>))) return false;
    }
  }

  return true;
}

/**
 * Legacy table detection — no version field, or has string arrays.
 */
function isLegacyTable(table: unknown): table is TableLegacy {
  if (typeof table !== "object" || table === null) return false;
  const t = table as Record<string, unknown>;
  // Must have string[] columns or string[][] rows
  if (Array.isArray(t.columns) && t.columns.length > 0 && typeof t.columns[0] === "string") return true;
  if (Array.isArray(t.rows) && t.rows.length > 0 && Array.isArray(t.rows[0])) return true;
  return false;
}

/**
 * Check if a TableContent is already V2 shape.
 * NOTE: This only checks version === 2. For structural validity, use isValidTableV2.
 */
export function isTableV2(table: unknown): table is TableV2 {
  return (
    typeof table === "object" &&
    table !== null &&
    "version" in table &&
    (table as TableV2).version === 2
  );
}

/**
 * Repair a partial/broken V2 into a structurally valid TableV2.
 *
 * Handles:
 *   - version: 2 but rows is legacy string[][]
 *   - version: 2 but row.cells is undefined
 *   - version: 2 but columns contain legacy strings
 *   - missing cell entries for current columns
 *
 * What the table, its columns and its rows hold besides (a column's format,
 * width or check boxes, a row's style, the table's schema) is kept: a row
 * short of a cell lost the formats of every column (found with the hectares,
 * video 10.3).
 */
function repairPartialV2(table: Record<string, unknown>): TableV2 {
  const id = typeof table.id === "string" ? table.id : "table-" + generateColumnId();
  const title = typeof table.title === "string" ? table.title : "";

  // Repair columns: must be TableColumn[]
  let columns: TableColumn[];
  if (Array.isArray(table.columns)) {
    columns = table.columns.map((col: unknown) => {
      if (typeof col === "object" && col !== null && "id" in col && "name" in col) {
        const c = col as Record<string, unknown>;
        return {
          ...(c as Partial<TableColumn>),
          id: typeof c.id === "string" && c.id ? c.id : generateColumnId(),
          name: typeof c.name === "string" ? c.name : String(c.name ?? ""),
        };
      }
      // Legacy string column → generate ID
      return {
        id: generateColumnId(),
        name: typeof col === "string" ? col : String(col ?? ""),
      };
    });
  } else {
    columns = [{ id: generateColumnId(), name: "" }];
  }

  if (columns.length === 0) {
    columns = [{ id: generateColumnId(), name: "" }];
  }

  const colIds = columns.map((c) => c.id);

  // Repair rows: must be TableRow[]
  let rows: TableRow[];
  if (Array.isArray(table.rows)) {
    rows = table.rows.map((row: unknown) => {
      // Legacy string[][] row
      if (Array.isArray(row)) {
        const cells: Record<string, TableCellV2> = {};
        colIds.forEach((colId, colIdx) => {
          const raw = (row as unknown[])[colIdx];
          cells[colId] = { kind: "value", value: typeof raw === "string" ? raw : String(raw ?? "") };
        });
        return { id: generateRowId(), cells };
      }
      // Partial V2 row object
      if (typeof row === "object" && row !== null) {
        const r = row as Record<string, unknown>;
        const rowId = typeof r.id === "string" && r.id ? r.id : generateRowId();
        const cells: Record<string, TableCellV2> = {};
        for (const colId of colIds) {
          const existing = typeof r.cells === "object" && r.cells !== null
            ? (r.cells as Record<string, unknown>)[colId]
            : undefined;
          if (typeof existing === "object" && existing !== null && "kind" in existing) {
            cells[colId] = existing as TableCellV2;
          } else {
            cells[colId] = { kind: "value", value: typeof existing === "string" ? existing : "" };
          }
        }
        return { ...(r as Partial<TableRow>), id: rowId, cells };
      }
      // Completely malformed row
      const cells: Record<string, TableCellV2> = {};
      colIds.forEach((colId) => { cells[colId] = { kind: "value", value: "" }; });
      return { id: generateRowId(), cells };
    });
  } else {
    rows = [];
  }

  return {
    ...(table as Partial<TableV2>),
    id,
    title,
    version: 2,
    columns,
    rows,
    enabled: typeof table.enabled === "boolean" ? table.enabled : undefined,
  };
}

/**
 * Ensure a table is in V2 format. If legacy or partial, normalize/repair it.
 *
 * GUARANTEE: the returned object is always a structurally valid TableV2.
 *   - Every column has a stable string id and string name
 *   - Every row has a stable string id
 *   - Every row has a cells entry for every column
 *   - No cell is undefined
 */
export function ensureTableV2(table: unknown): TableV2 {
  if (isValidTableV2(table)) return table;
  if (isTableV2(table)) return repairPartialV2(table as Record<string, unknown>);
  if (isLegacyTable(table)) return normalizeTableToV2(table);
  // Completely unknown input → create minimal valid table
  return repairPartialV2({});
}

/* ================================================================== */
/*  TABLE CREATION                                                     */
/* ================================================================== */

const DEFAULT_COLUMN_NAME = "Nueva columna";

/** Name of a table the appraiser has just added; the printed document does not show it as a caption. */
export const DEFAULT_TABLE_TITLE = "Tabla configurable";

/** Normalize a column/table name: trim whitespace, fallback to default if empty. */
function normalizeTableName(name: string | undefined | null, fallback?: string): string {
  const trimmed = (name ?? "").trim();
  return trimmed.length > 0 ? trimmed : (fallback ?? DEFAULT_COLUMN_NAME);
}

/* ================================================================== */
/*  CANONICAL TABLE OPERATIONS                                         */
/* ================================================================== */

/**
 * Move a column from one index to another (indices in `table.columns`).
 * Formulas name columns by id, so what they read does not change. The zones
 * of a structured table keep their columns and follow the new order inside
 * each one: a column never changes zone by being moved. The editor moves
 * columns with `moveTableColumnTo`, which lets them cross zones.
 */
export function moveTableColumn(table: TableV2, fromIndex: number, toIndex: number): TableV2 {
  if (fromIndex < 0 || fromIndex >= table.columns.length) return table;
  if (toIndex < 0 || toIndex >= table.columns.length) return table;
  if (fromIndex === toIndex) return table;
  const newColumns = [...table.columns];
  const [moved] = newColumns.splice(fromIndex, 1);
  newColumns.splice(toIndex, 0, moved);
  if (!table.schema) return { ...table, columns: newColumns };
  const position = new Map(newColumns.map((column, index) => [column.id, index]));
  const zones = table.schema.zones.map((zone) => ({
    ...zone,
    columnIds: [...zone.columnIds].sort((a, b) => (position.get(a) ?? 0) - (position.get(b) ?? 0)),
  }));
  return { ...table, columns: newColumns, schema: { ...table.schema, zones } };
}

/**
 * Moves a column to the place of `targetColumnId` among the columns as shown,
 * as dragging its header onto that one does: the columns between them shift
 * one place. In a structured table the column joins the zone of the column
 * it lands beside, so a factor dragged out of "Factores de Homologación"
 * leaves the group and a column dragged into it joins it.
 */
export function moveTableColumnTo(table: TableV2, columnId: string, targetColumnId: string): TableV2 {
  if (columnId === targetColumnId) return table;
  const shown = getDisplayColumns(table);
  const from = shown.findIndex((column) => column.id === columnId);
  const to = shown.findIndex((column) => column.id === targetColumnId);
  if (from === -1 || to === -1) return table;
  if (!table.schema?.zones.length) {
    return moveTableColumn(table, table.columns.findIndex((column) => column.id === columnId), table.columns.findIndex((column) => column.id === targetColumnId));
  }
  const order = shown.map((column) => column.id);
  order.splice(from, 1);
  order.splice(to, 0, columnId);
  const targetZone = findZoneForColumn(table.schema, targetColumnId);
  const zoneOf = new Map(table.schema.zones.flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id])));
  if (targetZone) zoneOf.set(columnId, targetZone.id);
  return withColumnOrder(table, order, zoneOf);
}

/**
 * Moves a column right before or right after `targetColumnId`, as the side of
 * the header it is dropped on says (video 8.13, 22:29: dropped beside a
 * double header, it «se metió aquí abajo»). It joins the zone of that column,
 * so dropped on the right half of the last column out of a group it stays
 * out, beside the group, and on the right half of a group's last column it
 * goes in, at its end.
 */
export function moveTableColumnBeside(table: TableV2, columnId: string, targetColumnId: string, side: "before" | "after"): TableV2 {
  if (columnId === targetColumnId) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  if (!shown.includes(columnId) || !shown.includes(targetColumnId)) return table;
  const order = shown.filter((id) => id !== columnId);
  order.splice(order.indexOf(targetColumnId) + (side === "after" ? 1 : 0), 0, columnId);
  if (order.join("|") === shown.join("|") && findZoneForColumn(table.schema ?? { zones: [] }, columnId) === findZoneForColumn(table.schema ?? { zones: [] }, targetColumnId)) return table;
  if (!table.schema?.zones.length) return withColumnOrder(table, order, new Map());
  const zoneOf = new Map(table.schema.zones.flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id])));
  const targetZone = findZoneForColumn(table.schema, targetColumnId);
  if (targetZone) zoneOf.set(columnId, targetZone.id);
  return withColumnOrder(table, order, zoneOf);
}

/**
 * The side of the header it is dropped on a dragged column takes. Among
 * columns under the same double header (or under none) it takes the place of
 * the one it lands on, whichever way it comes: after it going right, before
 * it going left. Its left half used to mean «before», which for the next
 * column to the right is where the dragged one already is, so dragging to
 * the right did nothing (video 8.17, 04:10). Into or out of a double header
 * the half under the pointer still decides (video 8.13, 22:29), but a column
 * dragged into one always moves: joining it where it already is, beside it,
 * looked as if nothing had happened («Meter en el encabezado…» does that).
 */
export function columnDropSide(table: TableV2, columnId: string, targetColumnId: string, pastMiddle: boolean): "before" | "after" {
  const shown = getDisplayColumns(table).map((column) => column.id);
  const target = headerGroupOfColumn(table, targetColumnId);
  if (headerGroupOfColumn(table, columnId)?.id !== target?.id) {
    const half = pastMiddle ? "after" : "before";
    const step = shown.indexOf(targetColumnId) - shown.indexOf(columnId);
    if (target && step === 1) return "after";
    if (target && step === -1) return "before";
    return half;
  }
  return shown.indexOf(targetColumnId) > shown.indexOf(columnId) ? "after" : "before";
}

/**
 * The table with its columns in `order` (ids as shown) and each column in
 * the zone `zoneOf` gives it. `table.columns` follows the order shown, so
 * the stored order and the printed one never disagree.
 */
function withColumnOrder(table: TableV2, order: string[], zoneOf: Map<string, string>): TableV2 {
  const byId = new Map(table.columns.map((column) => [column.id, column]));
  const unshown = table.columns.filter((column) => !order.includes(column.id));
  const columns = [...order.map((id) => byId.get(id)).filter((column): column is TableColumn => Boolean(column)), ...unshown];
  if (!table.schema) return { ...table, columns };
  const zones = table.schema.zones.map((zone) => ({ ...zone, columnIds: order.filter((id) => zoneOf.get(id) === zone.id) }));
  return { ...table, columns, schema: { ...table.schema, zones } };
}

/**
 * Whether a column can take one step to the left (-1) or to the right (1)
 * among the columns as shown. A column moves anywhere unless its own
 * capability or a zone that forbids reordering says otherwise.
 */
export function canMoveTableColumn(table: TableV2, columnId: string, direction: -1 | 1): boolean {
  const columns = getDisplayColumns(table);
  const index = columns.findIndex((column) => column.id === columnId);
  const neighbour = columns[index + direction];
  if (index === -1 || !neighbour) return false;
  return resolveColumnCapability(columnId, table.schema).movable !== false;
}

/** The column one step to the left or to the right of where it is shown; the table as it was when it cannot move. */
export function moveTableColumnBy(table: TableV2, columnId: string, direction: -1 | 1): TableV2 {
  if (!canMoveTableColumn(table, columnId, direction)) return table;
  const columns = getDisplayColumns(table);
  const neighbour = columns[columns.findIndex((column) => column.id === columnId) + direction];
  return moveTableColumnTo(table, columnId, neighbour.id);
}

/** Whether the column can be deleted: its capability allows it, and the table and its zone keep their least columns. */
export function canRemoveTableColumn(table: TableV2, columnId: string): boolean {
  if (table.columns.length <= 1) return false;
  if (resolveColumnCapability(columnId, table.schema).removable === false) return false;
  const zone = table.schema ? findZoneForColumn(table.schema, columnId) : undefined;
  return !(zone?.kind === "dynamic" && zone.minColumns !== undefined && zone.columnIds.length <= zone.minColumns);
}

/**
 * Inserts an empty column to the left or to the right of `columnId` as
 * shown. In a structured table it joins that column's zone, so a column
 * inserted beside a factor sits under the factors' header.
 */
export function insertTableColumnBeside(table: TableV2, columnId: string, side: "left" | "right", name?: string): TableV2 {
  const shown = getDisplayColumns(table);
  const at = shown.findIndex((column) => column.id === columnId);
  if (at === -1) return table;
  // Beside a column of check boxes (the calculation's «Cotización»), the new one is one too (video 9.16, 21:00: «ya no se le marcó»).
  const boxes = isCheckBoxColumn(table, columnId);
  const column: TableColumn = { id: generateColumnId(), name: normalizeTableName(name, `Columna ${table.columns.length + 1}`), ...(boxes ? { checkBox: true as const } : {}) };
  const order = shown.map((item) => item.id);
  order.splice(side === "left" ? at : at + 1, 0, column.id);
  const withColumn: TableV2 = {
    ...table,
    columns: [...table.columns, column],
    rows: table.rows.map((row) => ({ ...row, cells: { ...row.cells, [column.id]: { kind: "value", value: boxes ? CHECK_BOX_OFF : "" } } })),
  };
  if (!table.schema?.zones.length) return withColumnOrder(withColumn, order, new Map());
  const zoneOf = new Map(table.schema.zones.flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id])));
  const zone = findZoneForColumn(table.schema, columnId);
  if (zone) zoneOf.set(column.id, zone.id);
  return withColumnOrder(withColumn, order, zoneOf);
}

/** An empty column after the last one shown, in the last column's zone: the toolbar's "Agregar columna". */
export function appendTableColumn(table: TableV2, name?: string): TableV2 {
  const last = getDisplayColumns(table).at(-1);
  if (!last) return insertTableColumn(table, table.columns.length, name);
  return insertTableColumnBeside(table, last.id, "right", name);
}

/** Whether any cell of the column holds a value or a formula. */
export function columnHasData(table: TableV2, columnId: string): boolean {
  return table.rows.some((row) => {
    const cell = row.cells[columnId];
    return cell?.kind === "formula" || (cell?.kind === "value" && cell.value.trim() !== "");
  });
}

/** Move a row from one index to another. */
export function moveTableRow(table: TableV2, fromIndex: number, toIndex: number): TableV2 {
  if (fromIndex < 0 || fromIndex >= table.rows.length) return table;
  if (toIndex < 0 || toIndex >= table.rows.length) return table;
  if (fromIndex === toIndex) return table;
  const newRows = [...table.rows];
  const [moved] = newRows.splice(fromIndex, 1);
  newRows.splice(toIndex, 0, moved);
  return { ...table, rows: newRows };
}

/** Insert a new column at the given index. */
export function insertTableColumn(table: TableV2, index: number, name?: string): TableV2 {
  const newColId = generateColumnId();
  const newCol: TableColumn = { id: newColId, name: normalizeTableName(name, `Columna ${table.columns.length + 1}`) };
  const newColumns = [...table.columns];
  newColumns.splice(index, 0, newCol);
  const newRows = table.rows.map((row) => ({
    ...row,
    cells: { ...row.cells, [newColId]: { kind: "value" as const, value: "" } },
  }));

  // If schema exists, add the new column to the zone that contains the adjacent column
  let newSchema = table.schema;
  if (newSchema) {
    const schemaRef = newSchema;
    // Find which zone the column at `index` belongs to (or the zone after it)
    let targetZoneId: string | null = null;
    let runningIndex = 0;
    for (const zone of schemaRef.zones) {
      const zoneEnd = runningIndex + zone.columnIds.length;
      if (index <= zoneEnd) {
        targetZoneId = zone.id;
        break;
      }
      runningIndex = zoneEnd;
    }
    // If index is beyond all zones, append to last zone
    if (!targetZoneId && schemaRef.zones.length > 0) {
      targetZoneId = schemaRef.zones[schemaRef.zones.length - 1].id;
    }
    if (targetZoneId) {
      newSchema = {
        ...schemaRef,
        zones: schemaRef.zones.map((z) => {
          if (z.id !== targetZoneId) return z;
          // Calculate the relative index within the zone
          let zoneStart = 0;
          for (const z2 of schemaRef.zones) {
            if (z2.id === targetZoneId) break;
            zoneStart += z2.columnIds.length;
          }
          const relativeIndex = Math.max(0, Math.min(index - zoneStart, z.columnIds.length));
          const newColIds = [...z.columnIds];
          newColIds.splice(relativeIndex, 0, newColId);
          if (z.kind === "dynamic") {
            return { ...z, columnIds: newColIds };
          }
          return { ...z, columnIds: newColIds };
        }),
      };
    }
  }

  return { ...table, columns: newColumns, rows: newRows, schema: newSchema };
}

/**
 * Remove a column by ID. Orphan cell entries are cleaned from all rows, and
 * the schema forgets the column. Formulas that read it keep its id and read
 * #REF! from then on, as a spreadsheet does.
 */
export function removeTableColumn(table: TableV2, columnId: string): TableV2 {
  const newColumns = table.columns.filter((c) => c.id !== columnId);
  const newRows = table.rows.map((row) => {
    const cells = { ...row.cells };
    delete cells[columnId];
    return { ...row, cells };
  });
  if (!table.schema) return { ...table, columns: newColumns, rows: newRows };
  const without = <T,>(record: Record<string, T> | undefined) => {
    if (!record || !(columnId in record)) return record;
    const { [columnId]: _removed, ...rest } = record;
    return rest;
  };
  const schema: TableSchema = {
    ...table.schema,
    zones: table.schema.zones.map((zone) => ({ ...zone, columnIds: zone.columnIds.filter((id) => id !== columnId) })),
    ...(table.schema.capabilities ? { capabilities: without(table.schema.capabilities) } : {}),
    ...(table.schema.columnPresentation ? { columnPresentation: without(table.schema.columnPresentation) } : {}),
  };
  return { ...table, columns: newColumns, rows: newRows, schema };
}

/** Rename a column. Normalizes name to prevent empty persistence. */
export function renameTableColumn(table: TableV2, columnId: string, newName: string): TableV2 {
  const safeName = normalizeTableName(newName, table.columns.find((c) => c.id === columnId)?.name);
  return { ...table, columns: table.columns.map((c) => c.id === columnId ? { ...c, name: safeName } : c) };
}

/** Insert a new row at the given index. */
export function insertTableRow(table: TableV2, index: number): TableV2 {
  const newRowId = generateRowId();
  const cells: Record<string, TableCellV2> = {};
  // A column of check boxes gives the new row its empty box.
  for (const col of table.columns) { cells[col.id] = { kind: "value", value: col.checkBox ? CHECK_BOX_OFF : "" }; }
  const newRows = [...table.rows];
  newRows.splice(index, 0, { id: newRowId, cells });
  return { ...table, rows: newRows };
}

/** Remove a row by index. */
export function removeTableRow(table: TableV2, rowIndex: number): TableV2 {
  return { ...table, rows: table.rows.filter((_, i) => i !== rowIndex) };
}

/**
 * «Eliminar filas» on a selection (video 10.2, 01:35): every row named, in one
 * change, so one «Deshacer» brings them all back. A table never stays without
 * rows: asked to remove them all, it is left as it was.
 */
export function removeTableRows(table: TableV2, rowIds: Iterable<string>): TableV2 {
  const gone = new Set(rowIds);
  const rows = table.rows.filter((row) => !gone.has(row.id));
  return rows.length && rows.length !== table.rows.length ? { ...table, rows } : table;
}

/** The rows a selection of cells reaches (grid points; the header row is -1), once each, in the table's order. */
export function selectedRowsOf(table: Pick<TableV2, "rows">, points: Array<{ row: number }>): string[] {
  const reached = new Set(points.map((point) => point.row));
  return table.rows.filter((_, index) => reached.has(index)).map((row) => row.id);
}

/**
 * Duplicate a row immediately after the given index. A formula of the row is
 * copied too: what it reads from its own row, the copy reads from the new one.
 */
export function duplicateTableRow(table: TableV2, rowIndex: number): TableV2 {
  const source = table.rows[rowIndex];
  if (!source) return table;
  const newRowId = generateRowId();
  const cells: Record<string, TableCellV2> = {};
  for (const col of table.columns) {
    const cell = source.cells[col.id];
    if (cell?.kind === "value") {
      cells[col.id] = { kind: "value", value: cell.value, ...(cell.link ? { link: cell.link } : {}) };
    } else if (cell?.kind === "formula") {
      cells[col.id] = { ...cell, formula: formulaForRow(cell.formula, source.id, newRowId) };
    } else {
      cells[col.id] = { kind: "value", value: "" };
    }
  }
  const newRows = [...table.rows];
  newRows.splice(rowIndex + 1, 0, { id: newRowId, cells });
  return { ...table, rows: newRows };
}

/** Set a cell formula. Pass null to clear. The format chosen for the cell's result stays. */
export function setCellFormula(table: TableV2, rowId: string, columnId: string, formula: TableFormula | null): TableV2 {
  const newRows = table.rows.map((row) => {
    if (row.id !== rowId) return row;
    const cells = { ...row.cells };
    if (formula) {
      const format = cells[columnId]?.format;
      cells[columnId] = { kind: "formula", formula, ...(format ? { format } : {}) };
    } else {
      const existing = cells[columnId];
      cells[columnId] = { kind: "value", value: existing?.kind === "formula" ? "" : (existing as { value?: string })?.value ?? "" };
    }
    return { ...row, cells };
  });
  return { ...table, rows: newRows };
}

/**
 * How the value of a cell is written: the result of its formula, or the
 * number typed in it. `null` lets it follow its sources (a formula) or shows
 * it as typed (a value). A numeric format marks the cell as numeric.
 */
export function setCellResultFormat(table: TableV2, rowId: string, columnId: string, format: TableCellFormat | null): TableV2 {
  return {
    ...table,
    rows: table.rows.map((row) => {
      const cell = row.cells[columnId];
      if (row.id !== rowId || !cell) return row;
      const { format: _previous, ...rest } = cell;
      return { ...row, cells: { ...row.cells, [columnId]: { ...rest, ...(format ? { format } : {}) } as TableCellV2 } };
    }),
  };
}

/** How every value of a column is written and whether it is numeric; `null` makes it free text again. */
export function setColumnFormat(table: TableV2, columnId: string, format: TableCellFormat | null): TableV2 {
  return {
    ...table,
    columns: table.columns.map((column) => {
      if (column.id !== columnId) return column;
      const { format: _previous, ...rest } = column;
      return format ? { ...rest, format } : rest;
    }),
  };
}

/**
 * "Unidades de valor" of a cell or a column, the same list as the concepts'
 * (video 5.7, 16 Nov 2026): "auto" (as typed, or as the formula's sources),
 * "text", a unit of `ConceptValueFormat` or one of the firm's (`firm`).
 */
export type TableValueUnit =
  | { kind: "auto" }
  | { kind: "text" }
  | { kind: "unit"; unit: Exclude<ConceptValueFormat, "custom"> }
  | { kind: "firm"; unit: string };

const UNIT_FORMAT_TYPES: Partial<Record<ConceptValueFormat, TableCellColumnType>> = {
  plain: "number",
  mxn: "currency",
  "mxn-mn": "currency",
  "mxn-m2": "currency",
  "mxn-ha": "currency",
  percent: "percent",
};

/** The unit a format shows, as "Unidades de valor" lists it. */
export function tableValueUnit(format: TableCellFormat | undefined): TableValueUnit {
  if (!format) return { kind: "auto" };
  switch (format.type) {
    case "text":
      return { kind: "text" };
    case "number":
      return { kind: "unit", unit: "plain" };
    case "currency":
      return { kind: "unit", unit: format.unit === "mxn-mn" || format.unit === "mxn-m2" || format.unit === "mxn-ha" ? format.unit : "mxn" };
    case "percent":
      return { kind: "unit", unit: "percent" };
    case "measurement":
      if (format.unit === "custom" || (!format.unit && format.customUnit)) return format.customUnit ? { kind: "firm", unit: format.customUnit } : { kind: "auto" };
      return { kind: "unit", unit: (format.unit ?? "m") as Exclude<ConceptValueFormat, "custom"> };
    default:
      return { kind: "auto" };
  }
}

/** The decimals a format asks for; undefined is "Automático". */
export const tableValueDecimals = (format: TableCellFormat | undefined): number | undefined =>
  typeof format?.precision === "number" ? format.precision : undefined;

/**
 * The format of a cell or column with its "Unidades de valor" and "Decimales":
 * each one changes without touching the other. Automático in both is no format.
 */
export function tableValueFormat(unit: TableValueUnit, decimals: number | undefined): TableCellFormat | null {
  const precision = decimals === undefined ? {} : { precision: Math.max(0, Math.min(TABLE_DECIMALS_MAX, Math.round(decimals))) };
  switch (unit.kind) {
    case "auto":
      return decimals === undefined ? null : { type: "number", ...precision };
    case "text":
      return { type: "text" };
    case "firm":
      return { type: "measurement", unit: "custom", customUnit: unit.unit, ...precision };
    case "unit": {
      const type = UNIT_FORMAT_TYPES[unit.unit] ?? "measurement";
      return { type, ...(type === "measurement" || (type === "currency" && unit.unit !== "mxn") ? { unit: unit.unit } : {}), ...precision };
    }
  }
}

const NUMERIC_FORMAT_TYPES = new Set<TableCellColumnType>(["number", "currency", "percent", "measurement"]);

/**
 * Whether a cell takes numbers only: its own format, its column's format or
 * the factors of a homologation say so. A formula computes a number anyway.
 */
export function isNumericCell(table: TableV2, columnId: string, cell: TableCellV2 | undefined): boolean {
  if (cell?.format) return NUMERIC_FORMAT_TYPES.has(cell.format.type);
  const column = table.columns.find((item) => item.id === columnId);
  if (column?.format) return NUMERIC_FORMAT_TYPES.has(column.format.type);
  return isHomologationFactorColumn(table, columnId);
}

/** Numbers a column without a format needs before its values make it numeric. */
const INFERRED_NUMERIC_MIN = 2;

/**
 * Whether a column without a format holds numbers, judged by what is written
 * in it: at least two numbers (a formula counts as one) and more than twice as
 * many numbers as texts. A column of names, addresses or dates stays text; a
 * column of figures with one typo in it is numeric, so the typo is marked.
 * It only warns: nothing typed is refused or changed.
 */
export function isInferredNumericColumn(table: TableV2, columnId: string): boolean {
  const column = table.columns.find((item) => item.id === columnId);
  if (!column || column.format) return false;
  let numbers = 0;
  let texts = 0;
  for (const row of table.rows) {
    const cell = row.cells[columnId];
    if (!cell) continue;
    if (cell.format) continue;
    if (cell.kind === "formula") {
      numbers += 1;
      continue;
    }
    const written = cell.value.trim();
    if (!written || written.startsWith("=")) continue;
    if (readTypedNumber(written) === null && !isNumberRange(written)) texts += 1;
    else numbers += 1;
  }
  return numbers >= INFERRED_NUMERIC_MIN && numbers > texts * 2;
}

/** The marks of a check box, as the calculation's option tables print them («Nuevo igual ( X )»). */
export const CHECK_BOX_ON = "( X )";
export const CHECK_BOX_OFF = "( )";

/** A cell's text read as a check box: what goes before the mark (empty for a mark alone) and whether it is marked; null when it is not one. */
export function checkBoxOf(text: string): { label: string; checked: boolean } | null {
  const match = /^([^]*?)\s*\(\s*(x?)\s*\)\s*$/iu.exec(text);
  return match ? { label: match[1].trim(), checked: match[2] !== "" } : null;
}

/** The text of a check box marked or unmarked with a click, its label kept. */
export function toggledCheckBox(text: string): string {
  const box = checkBoxOf(text);
  if (!box) return CHECK_BOX_ON;
  const mark = box.checked ? CHECK_BOX_OFF : CHECK_BOX_ON;
  return box.label ? `${box.label} ${mark}` : mark;
}

/** Whether a column is of check boxes: chosen so, or every cell with something written is a box. */
export function isCheckBoxColumn(table: TableV2, columnId: string): boolean {
  const column = table.columns.find((item) => item.id === columnId);
  if (!column) return false;
  if (column.checkBox) return true;
  const written = table.rows.map((row) => row.cells[columnId]).filter((cell): cell is TableCellV2 & { kind: "value" } => cell?.kind === "value" && cell.value.trim() !== "");
  return written.length > 0 && written.every((cell) => checkBoxOf(cell.value) !== null);
}

/**
 * The column made of check boxes, or no longer: on, each cell that is not a
 * box yet gets its «( )» after what it says; off, the cells keep their marks
 * as text (video 9.16, 21:00).
 */
export function setCheckBoxColumn(table: TableV2, columnId: string, on: boolean): TableV2 {
  if (!table.columns.some((column) => column.id === columnId)) return table;
  const columns = table.columns.map((column) => {
    if (column.id !== columnId) return column;
    const { checkBox: _checkBox, ...rest } = column;
    return on ? { ...rest, checkBox: true as const } : rest;
  });
  if (!on) return { ...table, columns };
  return {
    ...table,
    columns,
    rows: table.rows.map((row) => {
      const cell = row.cells[columnId];
      if (cell && cell.kind !== "value") return row;
      const text = cell?.value.trim() ?? "";
      if (text && checkBoxOf(text)) return row;
      return { ...row, cells: { ...row.cells, [columnId]: { ...(cell ?? {}), kind: "value", value: text ? `${text} ${CHECK_BOX_OFF}` : CHECK_BOX_OFF } } };
    }),
  };
}

/** What a numeric cell says when letters are typed in it. */
export const NUMERIC_CELL_MESSAGE = "Este campo es numérico";

/**
 * The problem of what is typed in a numeric cell, if any: text that is not a
 * number ("abc") is marked and left out of the calculations; a number with a
 * unit or a sign ("$ 9,000", "10 %", "-5") is a number. A column without a
 * format is numeric when its values are (`isInferredNumericColumn`).
 */
export function numericCellProblem(table: TableV2, columnId: string, cell: TableCellV2 | undefined): string | null {
  if (!cell || cell.kind !== "value") return null;
  if (!isNumericCell(table, columnId, cell) && (cell.format || !isInferredNumericColumn(table, columnId))) return null;
  const written = cell.value.trim();
  if (!written || written.startsWith("=")) return null;
  // Hectares as the agrarian surveys write them («00-47-80.00») are a figure too.
  return readTypedNumber(written) === null && !isNumberRange(written) && parseAgrarianHectares(written) === null ? NUMERIC_CELL_MESSAGE : null;
}

/**
 * A range of two figures, as the factors' annex writes the values a factor
 * took («0.70 – 0.82»): figures, not a typo, though no calculation reads it
 * as one number (video 9.17, 11:54).
 */
function isNumberRange(written: string): boolean {
  const parts = /^(.+?)\s*[–—]\s*(.+)$/u.exec(written) ?? /^(.+?)\s+-\s+(.+)$/.exec(written);
  return parts !== null && readTypedNumber(parts[1].trim()) !== null && readTypedNumber(parts[2].trim()) !== null;
}

/** Units written right after a figure, without a space: «150m²», «20años». */
const GLUED_UNIT = /^(?:m|m2|m²|m3|m³|ml|mts?|km|km2|km²|cm|mm|ha|in|ft|kg|g|l|lts?|mxn|usd|pesos?|m\.?\s?n\.?|años?|meses?|d[ií]as?)\.?$/iu;

/**
 * The number a value typed in a cell stands for: "$ 9,000.00" is 9000,
 * "169.78 m²" is 169.78, "10%" and "10 %" are 0.1 and "-5%" is -0.05. Text
 * that is not a number with a unit is null.
 */
export function readTypedNumber(written: string): number | null {
  const match = /^(-?)\s*\$?\s*(-?)\s*(\d[\d,]*\.?\d*|\.\d+)(\s*)(.*)$/.exec(written);
  if (!match) return null;
  const [, signBefore, signAfter, digits, space, suffix] = match;
  if (suffix.length > 16 || /\d/.test(suffix.replace(/^(m|km)[23]\b/i, ""))) return null;
  // Letters glued to the figure are a typo ("12a"), unless they are a unit ("150m²", "20años"); after a space, any word is its unit.
  if (!space && /^\p{L}/u.test(suffix) && !GLUED_UNIT.test(suffix)) return null;
  const magnitude = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(magnitude)) return null;
  const signed = signBefore || signAfter ? -magnitude : magnitude;
  return suffix.startsWith("%") ? signed / 100 : signed;
}

/** The same expression with every reference to a cell of row `fromRowId` of its own table, but a row fixed with "$", moved to `toRowId`. */
function expressionForRow(expression: FormulaExpression, fromRowId: string, toRowId: string): FormulaExpression {
  const move = <T extends { rowId: string; fixedRow?: true }>(ref: T): T => (ref.rowId === fromRowId && !ref.fixedRow ? { ...ref, rowId: toRowId } : ref);
  switch (expression.type) {
    case "operand": {
      const operand = expression.operand;
      if (operand.type === "cell" && !operand.tableId) return { type: "operand", operand: move(operand) };
      if (operand.type === "row") return { type: "operand", operand: move(operand) };
      if (operand.type === "range") return { type: "operand", operand: { ...operand, cells: operand.cells.map(move) } };
      if (operand.type === "span" && !operand.tableId) return { type: "operand", operand: { ...operand, from: move(operand.from), to: move(operand.to) } };
      return expression;
    }
    case "binary":
    case "compare":
      return { ...expression, left: expressionForRow(expression.left, fromRowId, toRowId), right: expressionForRow(expression.right, fromRowId, toRowId) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => expressionForRow(arg, fromRowId, toRowId)) };
    default:
      return expression;
  }
}

function formulaForRow(formula: TableFormula, fromRowId: string, toRowId: string): TableFormula {
  return { ...formula, expression: expressionForRow(formula.expression, fromRowId, toRowId) };
}

/** Where a reference copied past the first or the last row points: no row, so it reads #REF! as in Excel. */
const OUTSIDE_ROW_ID = "#REF!";

/**
 * The tables a copied formula may read besides its own, by id: a reference to
 * one of them moves along it as one to the formula's own table does (video
 * 9.15, 00:54: «que vaya bajando el valor en automático… porque no está fija»).
 */
export type FormulaTablesOf = (tableId: string) => TableV2 | undefined;

/** Ids in the order a formula's addresses count them, of the reference's table: the formula's own when it names none. */
const orderOf = (own: string[], tableId: string | undefined, tablesOf: FormulaTablesOf | undefined, along: "rows" | "columns") => {
  if (!tableId) return own;
  const other = tablesOf?.(tableId);
  if (!other) return null;
  return along === "rows" ? other.rows.map((row) => row.id) : getDisplayColumns(other).map((column) => column.id);
};

/**
 * The same expression copied `offset` rows down its own table (up when
 * negative), as a spreadsheet copies a formula: every reference to a cell
 * moves as many rows, except a row fixed with "$" (B$2, $B$2), also one to
 * another table (`tablesOf`, as Excel moves «Hoja2!F1»). Concepts stay where
 * they are; a reference to a table `tablesOf` does not know, too.
 */
function expressionShifted(expression: FormulaExpression, rowIds: string[], offset: number, tablesOf?: FormulaTablesOf): FormulaExpression {
  const shiftRow = (rowId: string, ids: string[]) => {
    const index = ids.indexOf(rowId);
    // A row that is no longer in the table stays a broken reference.
    if (index === -1) return rowId;
    return ids[index + offset] ?? OUTSIDE_ROW_ID;
  };
  const move = <T extends FormulaCellCorner>(corner: T, ids: string[] | null): T => (corner.fixedRow || !ids ? corner : { ...corner, rowId: shiftRow(corner.rowId, ids) });
  switch (expression.type) {
    case "operand": {
      const operand = expression.operand;
      if (operand.type === "cell") return { type: "operand", operand: move(operand, orderOf(rowIds, operand.tableId, tablesOf, "rows")) };
      if (operand.type === "row") return { type: "operand", operand: { ...operand, rowId: shiftRow(operand.rowId, rowIds) } };
      if (operand.type === "range") return { type: "operand", operand: { ...operand, cells: operand.cells.map((cell) => move(cell, rowIds)) } };
      if (operand.type === "span") {
        const ids = orderOf(rowIds, operand.tableId, tablesOf, "rows");
        return { type: "operand", operand: { ...operand, from: move(operand.from, ids), to: move(operand.to, ids) } };
      }
      return expression;
    }
    case "binary":
    case "compare":
      return { ...expression, left: expressionShifted(expression.left, rowIds, offset, tablesOf), right: expressionShifted(expression.right, rowIds, offset, tablesOf) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => expressionShifted(arg, rowIds, offset, tablesOf)) };
    default:
      return expression;
  }
}

/** A written value "Copiar valor a toda la fila/columna" copies: not a formula, not empty. */
const isFillableValue = (cell: TableCellV2 | undefined): cell is Extract<TableCellV2, { kind: "value" }> =>
  cell?.kind === "value" && cell.value.trim() !== "";
/** A cell a copied value goes into: nothing written in it, and no formula. */
const isEmptyCell = (cell: TableCellV2 | undefined) => !cell || (cell.kind === "value" && cell.value.trim() === "");

/**
 * A cell that holds a plain value (not a formula) copies it, with its format,
 * to the empty cells of its column (`fillColumnWithFormula`) or its row
 * (`fillRowWithFormula`); what is already written there is kept.
 *
 * Copies the formula of a cell to the same column of every other row, as
 * dragging it down a spreadsheet does: each reference to a cell of the table
 * moves as many rows as the copy is from the original, so what it reads from
 * its own row each copy reads from its row, and what it reads one row up,
 * one row up from the copy. A row fixed with "$" ($B$2, B$2) does not move;
 * the column of a reference never does, the copies stay in their column.
 * Rows whose cell already holds a value or a formula are skipped unless `overwrite`.
 */
export function fillColumnWithFormula(table: TableV2, rowId: string, columnId: string, options: { overwrite?: boolean; tablesOf?: FormulaTablesOf } = {}): TableV2 {
  const sourceIndex = table.rows.findIndex((row) => row.id === rowId);
  const source = table.rows[sourceIndex]?.cells[columnId];
  if (isFillableValue(source)) {
    return { ...table, rows: table.rows.map((row) => (row.id !== rowId && (options.overwrite || isEmptyCell(row.cells[columnId])) ? { ...row, cells: { ...row.cells, [columnId]: { ...source } } } : row)) };
  }
  if (source?.kind !== "formula") return table;
  const rowIds = table.rows.map((row) => row.id);
  return {
    ...table,
    rows: table.rows.map((row, index) => {
      if (row.id === rowId) return row;
      const current = row.cells[columnId];
      if (!options.overwrite && !isEmptyCell(current)) return row;
      const formula = { ...source.formula, expression: expressionShifted(source.formula.expression, rowIds, index - sourceIndex, options.tablesOf) };
      return { ...row, cells: { ...row.cells, [columnId]: { ...source, formula } } };
    }),
  };
}

/**
 * How many cells of the column (or the row) of a cell "Copiar … a toda la
 * columna/fila" would write over: the others that hold a value or a formula.
 * Asked first when there are any (video 7.4, 10:26).
 */
export function fillReplacedCount(table: TableV2, rowId: string, columnId: string, along: "row" | "column"): number {
  const filled = (cell: TableCellV2 | undefined) => !isEmptyCell(cell);
  if (along === "column") return table.rows.filter((row) => row.id !== rowId && filled(row.cells[columnId])).length;
  const row = table.rows.find((item) => item.id === rowId);
  return row ? getDisplayColumns(table).filter((column) => column.id !== columnId && filled(row.cells[column.id])).length : 0;
}

/**
 * The same expression copied `offset` columns to the right of where it is
 * (to the left when negative), among the columns as the table shows them:
 * every reference to a cell moves as many columns, except a column fixed
 * with "$" ($B2, $B$2), also one to another table (`tablesOf`). Rows never move.
 */
function expressionShiftedColumns(expression: FormulaExpression, columnIds: string[], offset: number, tablesOf?: FormulaTablesOf): FormulaExpression {
  const shiftColumn = (columnId: string, ids: string[]) => {
    const index = ids.indexOf(columnId);
    if (index === -1) return columnId;
    return ids[index + offset] ?? OUTSIDE_ROW_ID;
  };
  const move = <T extends FormulaCellCorner>(corner: T, ids: string[] | null): T => (corner.fixedColumn || !ids ? corner : { ...corner, columnId: shiftColumn(corner.columnId, ids) });
  switch (expression.type) {
    case "operand": {
      const operand = expression.operand;
      if (operand.type === "cell") return { type: "operand", operand: move(operand, orderOf(columnIds, operand.tableId, tablesOf, "columns")) };
      if (operand.type === "column") return { type: "operand", operand: { ...operand, columnId: shiftColumn(operand.columnId, columnIds) } };
      if (operand.type === "range") return { type: "operand", operand: { ...operand, cells: operand.cells.map((cell) => move(cell, columnIds)) } };
      if (operand.type === "span") {
        const ids = orderOf(columnIds, operand.tableId, tablesOf, "columns");
        return { type: "operand", operand: { ...operand, from: move(operand.from, ids), to: move(operand.to, ids) } };
      }
      return expression;
    }
    case "binary":
    case "compare":
      return { ...expression, left: expressionShiftedColumns(expression.left, columnIds, offset, tablesOf), right: expressionShiftedColumns(expression.right, columnIds, offset, tablesOf) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => expressionShiftedColumns(arg, columnIds, offset, tablesOf)) };
    default:
      return expression;
  }
}

/**
 * Copies the formula of a cell to the other columns of its row, as dragging
 * it sideways in a spreadsheet does: each reference to a cell of the table
 * moves as many columns as the copy is from the original, so what it reads
 * from its own column each copy reads from its column. A column fixed with
 * "$" ($B2, $B$2) does not move; the row of a reference never does. Cells
 * that already hold a value or a formula are skipped unless `overwrite`.
 */
export function fillRowWithFormula(table: TableV2, rowId: string, columnId: string, options: { overwrite?: boolean; tablesOf?: FormulaTablesOf } = {}): TableV2 {
  const row = table.rows.find((item) => item.id === rowId);
  const source = row?.cells[columnId];
  if (row && isFillableValue(source)) {
    const cells = { ...row.cells };
    for (const column of getDisplayColumns(table)) if (column.id !== columnId && (options.overwrite || isEmptyCell(cells[column.id]))) cells[column.id] = { ...source };
    return { ...table, rows: table.rows.map((item) => (item.id === rowId ? { ...item, cells } : item)) };
  }
  if (!row || source?.kind !== "formula") return table;
  const columnIds = getDisplayColumns(table).map((column) => column.id);
  const sourceIndex = columnIds.indexOf(columnId);
  if (sourceIndex === -1) return table;
  const cells = { ...row.cells };
  columnIds.forEach((id, index) => {
    if (id === columnId) return;
    const current = cells[id];
    if (!options.overwrite && !isEmptyCell(current)) return;
    const formula = { ...source.formula, expression: expressionShiftedColumns(source.formula.expression, columnIds, index - sourceIndex, options.tablesOf) };
    cells[id] = { ...source, formula };
  });
  return { ...table, rows: table.rows.map((item) => (item.id === rowId ? { ...item, cells } : item)) };
}

export type FormulaSelectionOperation = "SUM" | "AVERAGE" | "ADD" | "SUBTRACT" | "MULTIPLY" | "DIVIDE" | "POWER" | "ROOT" | "MIN" | "MAX" | "LN" | "LOG";

/**
 * Build a formula expression from selected source cells and an operation.
 *
 * POWER raises the first cell to the second one, or to `parameter` when a
 * single cell is selected. ROOT takes the root of the first cell: its index is
 * the second cell or `parameter`, and the square root when there is neither.
 * LN takes one cell; LOG takes one cell (base 10) or a second one as its base.
 */
export function buildFormulaFromSelection(
  operation: FormulaSelectionOperation,
  sources: Array<{ rowId: string; columnId: string }>,
  options: { parameter?: number | null } = {},
): TableFormula | null {
  if (sources.length === 0) return null;

  const args: FormulaExpression[] = sources.map((s) => ({
    type: "operand",
    operand: { type: "cell", rowId: s.rowId, columnId: s.columnId },
  }));

  if (operation === "LN" || operation === "LOG") {
    if (args.length > (operation === "LN" ? 1 : 2)) return null;
    return { expression: { type: "function", name: operation, args } };
  }

  if (operation === "POWER" || operation === "ROOT") {
    if (args.length > 2) return null;
    const parameter = typeof options.parameter === "number" && Number.isFinite(options.parameter) ? options.parameter : null;
    const second: FormulaExpression | null = args[1] ?? (parameter === null ? null : { type: "constant", value: parameter });
    if (operation === "POWER") {
      return second ? { expression: { type: "binary", operator: "POWER", left: args[0], right: second } } : null;
    }
    return { expression: { type: "function", name: "SQRT", args: second ? [args[0], second] : [args[0]] } };
  }

  // Binary operations: chain as nested binary expressions
  if (operation === "ADD" || operation === "SUBTRACT" || operation === "MULTIPLY" || operation === "DIVIDE") {
    if (args.length < 2) return null;
    let expr: FormulaExpression = { type: "binary", operator: operation, left: args[0], right: args[1] };
    for (let i = 2; i < args.length; i++) {
      expr = { type: "binary", operator: operation, left: expr, right: args[i] };
    }
    return { expression: expr };
  }

  // Aggregate functions
  return { expression: { type: "function", name: operation, args } };
}

/* ================================================================== */
/*  SCHEMA HELPERS                                                     */
/* ================================================================== */

/** Get the ordered column IDs from schema zones. */
export function getColumnOrderFromSchema(schema: TableSchema): string[] {
  return schema.zones.flatMap((z) => z.columnIds);
}

/** Find which zone a column belongs to. */
export function findZoneForColumn(schema: TableSchema, columnId: string): StructuralZone | undefined {
  return schema.zones.find((z) => z.columnIds.includes(columnId));
}

/**
 * Resolve the effective capability for a column. Every column of a table
 * the appraiser edits can be moved, deleted and have columns inserted
 * beside it, as in a spreadsheet; only an explicit capability or a dynamic
 * zone that forbids it says otherwise.
 */
export function resolveColumnCapability(
  columnId: string,
  schema?: TableSchema,
): ColumnCapability {
  const override = schema?.capabilities?.[columnId];
  const zone = schema ? findZoneForColumn(schema, columnId) : undefined;
  return {
    removable:    override?.removable    ?? (zone?.kind === "dynamic" ? (zone.allowRemove ?? true) : true),
    movable:      override?.movable      ?? (zone?.kind === "dynamic" ? (zone.allowReorder ?? true) : true),
    headerEditable: override?.headerEditable ?? true,
    clearable:    override?.clearable    ?? true,
  };
}

/** Whether a column can have columns inserted beside it. */
export function canInsertBesideColumn(table: TableV2, columnId: string): boolean {
  const zone = table.schema ? findZoneForColumn(table.schema, columnId) : undefined;
  if (zone?.kind !== "dynamic") return true;
  return zone.allowInsert !== false && (zone.maxColumns === undefined || zone.columnIds.length < zone.maxColumns);
}

/**
 * Whether the column is a factor of a homologation table: a column under
 * the factors' header group, the resultant (Re) included, wherever it was
 * moved to or inserted.
 */
export function isHomologationFactorColumn(table: Pick<TableV2, "schema">, columnId: string): boolean {
  const schema = table.schema;
  if (schema?.presetId !== "homologation" || !schema.headerGroups?.length) return false;
  const zone = findZoneForColumn(schema, columnId);
  return Boolean(zone && schema.headerGroups.some((group) => group.zoneId === zone.id));
}

/**
 * What was already written in the same column of the other rows and starts
 * with `typed`, as a spreadsheet offers while typing: without case or
 * accents, each value once, in the order of the rows. Formulas offer nothing.
 */
/** Digits with their signs, separators and units («1», «$ 1,250.», «10 %», «.5»): a figure being typed, not the start of a text. */
export const isTypedFigure = (text: string) => /^[-+$(]?\s*\$?\s*[\d.,]+\s*%?$/.test(text.trim()) && /\d|^[.,]/.test(text.trim());

export function columnValueSuggestions(table: TableV2, columnId: string, rowId: string, typed: string, limit = 5): string[] {
  const key = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const prefix = key(typed.trimStart());
  // A number is written as typed: «1» and Enter under «12a» took «12a» (FAL-08).
  if (!prefix || prefix.startsWith("=") || isTypedFigure(prefix)) return [];
  const seen = new Set<string>();
  const found: string[] = [];
  for (const row of table.rows) {
    if (row.id === rowId) continue;
    const cell = row.cells[columnId];
    if (cell?.kind !== "value") continue;
    const value = cell.value.trim();
    const normalized = key(value);
    if (!value || value.startsWith("=") || seen.has(normalized) || normalized === prefix || !normalized.startsWith(prefix)) continue;
    seen.add(normalized);
    found.push(value);
    if (found.length === limit) break;
  }
  return found;
}

/* ================================================================== */
/*  HEADER GROUPS AND WIDTH — what the appraiser sets on his own tables */
/* ================================================================== */

/**
 * Whether the appraiser may group the headers of the table: his own tables
 * and the ones the calculation writes (the groups are kept in its layout and
 * stay when it writes the table again); not the homologation preset, whose
 * groups follow its own structure, nor a plain grid.
 */
export function canGroupTableHeaders(table: Pick<TableV2, "schema">): boolean {
  return !table.schema?.presetId && !table.schema?.plain;
}

let groupSequence = 0;
const newGroupId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(groupSequence++).toString(36)}`;

/**
 * A double header: one title over the columns from `fromColumnId` to
 * `toColumnId` as shown (their own headers go in the second row), as merging
 * the cells above them in a spreadsheet. The columns between keep their order;
 * a group they belonged to loses them, and is dropped if it is left empty.
 */
export function groupTableHeaders(table: TableV2, fromColumnId: string, toColumnId: string, title: string): TableV2 {
  if (!canGroupTableHeaders(table)) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  let from = shown.indexOf(fromColumnId);
  let to = shown.indexOf(toColumnId);
  if (from === -1 || to === -1) return table;
  if (from > to) [from, to] = [to, from];
  const zoneOf = new Map((table.schema?.zones ?? []).flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id])));
  const groupZoneId = newGroupId("zone-group");
  // Each run of columns of one zone becomes a zone; the range becomes one of its own.
  const segments: Array<{ key: string; columnIds: string[] }> = [];
  shown.forEach((columnId, index) => {
    const key = index >= from && index <= to ? groupZoneId : zoneOf.get(columnId) ?? "zone-free";
    const last = segments.at(-1);
    if (last && last.key === key) last.columnIds.push(columnId);
    else segments.push({ key, columnIds: [columnId] });
  });
  const previousZones = new Map((table.schema?.zones ?? []).map((zone) => [zone.id, zone]));
  const usedIds = new Set<string>();
  const zones: StructuralZone[] = segments.map((segment) => {
    const previous = previousZones.get(segment.key);
    const id = usedIds.has(segment.key) ? newGroupId(segment.key) : segment.key;
    usedIds.add(id);
    return previous?.kind === "dynamic" ? { ...previous, id, columnIds: segment.columnIds } : { id, kind: "fixed", columnIds: segment.columnIds };
  });
  const zoneIds = new Set(zones.map((zone) => zone.id));
  const headerGroups = [
    ...(table.schema?.headerGroups ?? []).filter((group) => zoneIds.has(group.zoneId)),
    { id: newGroupId("hg"), title: title.trim() || "Grupo", titleEditable: true, zoneId: groupZoneId },
  ];
  return withColumnOrder({ ...table, schema: { ...(table.schema ?? { zones: [] }), zones, headerGroups } }, shown, new Map(zones.flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id]))));
}

/** The table without the header group: its columns keep their own headers, in one row. */
export function ungroupTableHeaders(table: TableV2, groupId: string): TableV2 {
  if (!table.schema?.headerGroups?.some((group) => group.id === groupId)) return table;
  const headerGroups = table.schema.headerGroups.filter((group) => group.id !== groupId);
  return { ...table, schema: { ...table.schema, headerGroups } };
}

/* ── Columns in and out of a double header (video 8.13, 22:00–25:05) ── */

/** The group of each column under a double header, by column id. */
function headerGroupMembership(table: Pick<TableV2, "schema">): Map<string, string> {
  const zones = new Map((table.schema?.zones ?? []).map((zone) => [zone.id, zone]));
  return new Map((table.schema?.headerGroups ?? []).flatMap((group) => (zones.get(group.zoneId)?.columnIds ?? []).map((id): [string, string] => [id, group.id])));
}

/** The double header a column is under, if any. */
export function headerGroupOfColumn(table: Pick<TableV2, "schema">, columnId: string): HeaderGroup | undefined {
  const groupId = headerGroupMembership(table).get(columnId);
  return groupId ? table.schema?.headerGroups?.find((group) => group.id === groupId) : undefined;
}

/** The columns under a double header, as shown. */
export function headerGroupColumns(table: TableV2, groupId: string): string[] {
  const membership = headerGroupMembership(table);
  return getDisplayColumns(table).map((column) => column.id).filter((id) => membership.get(id) === groupId);
}

/**
 * The table with its columns in `order` and each one under the double header
 * `groupOf` gives it (none when missing). Each run of a group's columns is its
 * zone; a group keeps its id, title and zone; a group left without columns is
 * dropped, and a second run of the same group's columns leaves it. The
 * columns out of any group keep the zone they had when they can.
 */
function withHeaderRuns(table: TableV2, order: string[], groupOf: Map<string, string>): TableV2 {
  const groups = new Map((table.schema?.headerGroups ?? []).map((group) => [group.id, group]));
  const previous = new Map((table.schema?.zones ?? []).map((zone) => [zone.id, zone]));
  const groupZones = new Set([...groups.values()].map((group) => group.zoneId));
  const zoneOfColumn = new Map((table.schema?.zones ?? []).flatMap((zone) => zone.columnIds.map((id): [string, string] => [id, zone.id])));
  const runs: Array<{ groupId: string; columnIds: string[] }> = [];
  for (const columnId of order) {
    const groupId = groups.has(groupOf.get(columnId) ?? "") ? groupOf.get(columnId)! : "";
    const last = runs.at(-1);
    if (last && last.groupId === groupId) last.columnIds.push(columnId);
    else runs.push({ groupId, columnIds: [columnId] });
  }
  const placed = new Set<string>();
  const used = new Set<string>();
  const unique = (id: string) => {
    let candidate = id;
    for (let index = 2; used.has(candidate); index += 1) candidate = `${id}-${index}`;
    used.add(candidate);
    return candidate;
  };
  const zones: StructuralZone[] = runs.map((run) => {
    const group = run.groupId && !placed.has(run.groupId) ? groups.get(run.groupId) : undefined;
    if (group) {
      placed.add(group.id);
      used.add(group.zoneId);
      const zone = previous.get(group.zoneId);
      return zone ? { ...zone, columnIds: run.columnIds } : { id: group.zoneId, kind: "fixed", columnIds: run.columnIds };
    }
    const kept = zoneOfColumn.get(run.columnIds[0]);
    const zone = kept && !groupZones.has(kept) && !used.has(kept) ? previous.get(kept) : undefined;
    if (zone) {
      used.add(zone.id);
      return { ...zone, columnIds: run.columnIds };
    }
    return { id: unique(`zone-${run.columnIds[0]}`), kind: "fixed", columnIds: run.columnIds };
  });
  const headerGroups = (table.schema?.headerGroups ?? []).filter((group) => placed.has(group.id));
  const byId = new Map(table.columns.map((column) => [column.id, column]));
  const columns = [...order.flatMap((id) => byId.get(id) ?? []), ...table.columns.filter((column) => !order.includes(column.id))];
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }), zones };
  if (headerGroups.length) schema.headerGroups = headerGroups;
  else delete schema.headerGroups;
  return { ...table, columns, schema };
}

/** Whether the double headers of the table are the appraiser's to rearrange. */
const rearrangeable = (table: TableV2) => canGroupTableHeaders(table) && Boolean(table.schema?.headerGroups?.length);

/**
 * A column at the edge of a double header: under it, as its first or last
 * column (`inside`), or right beside it, out of it. What a drag that leaves
 * a column there is offered: taking it out or putting it in, without moving
 * it (video 8.13, 23:19: «cuando se arrastren me debe dar la opción de
 * sacarla afuera y de dejarla ahí»). Null elsewhere.
 */
export function headerGroupEdge(table: TableV2, columnId: string): { group: HeaderGroup; inside: boolean } | null {
  if (!rearrangeable(table)) return null;
  const own = headerGroupOfColumn(table, columnId);
  if (own) {
    const columns = headerGroupColumns(table, own.id);
    return columns[0] === columnId || columns.at(-1) === columnId ? { group: own, inside: true } : null;
  }
  const shown = getDisplayColumns(table).map((column) => column.id);
  const index = shown.indexOf(columnId);
  for (const neighbour of [shown[index - 1], shown[index + 1]]) {
    if (!neighbour) continue;
    const group = headerGroupOfColumn(table, neighbour);
    if (!group) continue;
    const columns = headerGroupColumns(table, group.id);
    if (columns[0] === neighbour || columns.at(-1) === neighbour) return { group, inside: false };
  }
  return null;
}

/**
 * The double header a column's menu offers it to leave or to join: the one it
 * is under, or the nearest one when it is under none. Null when the table has
 * no double header the appraiser rearranges.
 */
export function headerGroupChoice(table: TableV2, columnId: string): { group: HeaderGroup; inside: boolean } | null {
  if (!rearrangeable(table)) return null;
  const own = headerGroupOfColumn(table, columnId);
  if (own) return { group: own, inside: true };
  const shown = getDisplayColumns(table).map((column) => column.id);
  const index = shown.indexOf(columnId);
  const distance = (group: HeaderGroup) => Math.min(...headerGroupColumns(table, group.id).map((id) => Math.abs(shown.indexOf(id) - index)));
  const nearest = [...(table.schema?.headerGroups ?? [])]
    .filter((group) => headerGroupColumns(table, group.id).length)
    .sort((a, b) => distance(a) - distance(b))[0];
  return nearest ? { group: nearest, inside: false } : null;
}

/**
 * The column out of its double header, right beside it: before the group
 * when it was its first column, after it otherwise. The other columns stay
 * under the group; a group left without columns is dropped.
 */
export function moveColumnOutOfHeaderGroup(table: TableV2, columnId: string): TableV2 {
  const group = rearrangeable(table) ? headerGroupOfColumn(table, columnId) : undefined;
  if (!group) return table;
  const members = headerGroupColumns(table, group.id);
  const rest = members.filter((id) => id !== columnId);
  const order = getDisplayColumns(table).map((column) => column.id).filter((id) => id !== columnId);
  if (rest.length) {
    const first = members[0] === columnId;
    const at = first ? order.indexOf(rest[0]) : order.indexOf(rest.at(-1)!) + 1;
    order.splice(at, 0, columnId);
  } else {
    order.splice(getDisplayColumns(table).findIndex((column) => column.id === columnId), 0, columnId);
  }
  const groupOf = headerGroupMembership(table);
  groupOf.delete(columnId);
  return withHeaderRuns(table, order, groupOf);
}

/**
 * The column beside a double header, out of it: what dropping it on the
 * header's title means (the second row is inside, the title's row is the
 * group as a whole). A group it was under loses it.
 */
export function moveColumnBesideHeaderGroup(table: TableV2, columnId: string, groupId: string, side: "before" | "after"): TableV2 {
  if (!rearrangeable(table) || !table.schema?.headerGroups?.some((group) => group.id === groupId)) return table;
  const members = headerGroupColumns(table, groupId).filter((id) => id !== columnId);
  if (!members.length) return table;
  const order = getDisplayColumns(table).map((column) => column.id).filter((id) => id !== columnId);
  order.splice(side === "before" ? order.indexOf(members[0]) : order.indexOf(members.at(-1)!) + 1, 0, columnId);
  const groupOf = headerGroupMembership(table);
  groupOf.delete(columnId);
  return withHeaderRuns(table, order, groupOf);
}

/**
 * The column under the double header `groupId`: one beside it joins it where
 * it is; one farther goes to its end. A group it was under loses it.
 */
export function moveColumnIntoHeaderGroup(table: TableV2, columnId: string, groupId: string): TableV2 {
  if (!rearrangeable(table) || !table.schema?.headerGroups?.some((group) => group.id === groupId)) return table;
  const members = headerGroupColumns(table, groupId);
  if (members.includes(columnId) || !members.length) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  const before = shown.indexOf(columnId) < shown.indexOf(members[0]);
  const order = shown.filter((id) => id !== columnId);
  order.splice(before ? order.indexOf(members[0]) : order.indexOf(members.at(-1)!) + 1, 0, columnId);
  const groupOf = headerGroupMembership(table);
  groupOf.set(columnId, groupId);
  return withHeaderRuns(table, order, groupOf);
}

/**
 * The double header with all its columns moved to the place of
 * `targetColumnId`, as one (video 8.13, 25:00: «¿cómo muevo en conjunto este
 * apartado?»): after it when it was to the right, before it when it was to
 * the left; a column of another group is passed over with its whole group.
 */
export function moveHeaderGroupTo(table: TableV2, groupId: string, targetColumnId: string): TableV2 {
  if (!rearrangeable(table)) return table;
  const members = headerGroupColumns(table, groupId);
  if (!members.length || members.includes(targetColumnId)) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  if (!shown.includes(targetColumnId)) return table;
  const right = shown.indexOf(targetColumnId) > shown.indexOf(members[0]);
  const targetGroup = headerGroupOfColumn(table, targetColumnId);
  const targetBlock = targetGroup ? headerGroupColumns(table, targetGroup.id) : [targetColumnId];
  const order = shown.filter((id) => !members.includes(id));
  const at = right ? order.indexOf(targetBlock.at(-1)!) + 1 : order.indexOf(targetBlock[0]);
  order.splice(at, 0, ...members);
  return withHeaderRuns(table, order, headerGroupMembership(table));
}

/** The double header one column (or one whole group) to the left (-1) or to the right (1); as it was at the edge of the table. */
export function moveHeaderGroupBy(table: TableV2, groupId: string, direction: -1 | 1): TableV2 {
  const members = headerGroupColumns(table, groupId);
  if (!members.length) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  const neighbour = shown[direction < 0 ? shown.indexOf(members[0]) - 1 : shown.indexOf(members.at(-1)!) + 1];
  return neighbour ? moveHeaderGroupTo(table, groupId, neighbour) : table;
}

/**
 * The columns a double header spans changed to those from `fromColumnId` to
 * `toColumnId` as shown, keeping its title (video 8.13, 22:46: «no me
 * muestra de dónde a dónde; solamente si la quiero eliminar»): the columns
 * that leave it keep their place out of it, the ones that come in leave the
 * group they were under.
 */
export function setHeaderGroupRange(table: TableV2, groupId: string, fromColumnId: string, toColumnId: string): TableV2 {
  if (!rearrangeable(table) || !table.schema?.headerGroups?.some((group) => group.id === groupId)) return table;
  const shown = getDisplayColumns(table).map((column) => column.id);
  let from = shown.indexOf(fromColumnId);
  let to = shown.indexOf(toColumnId);
  if (from === -1 || to === -1) return table;
  if (from > to) [from, to] = [to, from];
  const groupOf = headerGroupMembership(table);
  shown.forEach((id, index) => {
    if (index >= from && index <= to) groupOf.set(id, groupId);
    else if (groupOf.get(id) === groupId) groupOf.delete(id);
  });
  return withHeaderRuns(table, shown, groupOf);
}

/** How wide the table prints: the page's width or its content's. */
export function setTableWidthMode(table: TableV2, widthMode: TableWidthMode): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  if (widthMode === "content") schema.widthMode = "content";
  else delete schema.widthMode;
  return { ...table, schema };
}

/** Most room before or after a table, and most indent, the dictamen takes (px). */
export const TABLE_SPACING_MAX = 96;
export const TABLE_INDENT_MAX = 240;

/** The least and the most height (px) a row can be asked to have. */
export const TABLE_ROW_HEIGHT_PX = { min: 12, max: 80 } as const;

const rowHeightOf = (value: unknown): TableRowHeight | undefined => {
  if (value === "compact" || value === "normal" || value === "wide") return value;
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.max(TABLE_ROW_HEIGHT_PX.min, Math.min(TABLE_ROW_HEIGHT_PX.max, Math.round(value)))
    : undefined;
};

const frameOf = (value: unknown): TableFrame | undefined =>
  value === "none" || value === "thin" || value === "medium" || value === "thick" ? value : undefined;

const clampPx = (value: unknown, max: number) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(max, Math.round(value)) : undefined;

/** "Formato de la tabla" as the dictamen prints it: room before and after, indent and alignment; only what was set. */
export function tablePrintLayout(table: Pick<TableV2, "schema">): TablePrintLayout {
  const schema = table.schema;
  const spacingBefore = clampPx(schema?.spacingBefore, TABLE_SPACING_MAX);
  const spacingAfter = clampPx(schema?.spacingAfter, TABLE_SPACING_MAX);
  const indent = clampPx(schema?.indent, TABLE_INDENT_MAX);
  const align = schema?.align === "center" || schema?.align === "right" ? schema.align : undefined;
  const headerHeight = rowHeightOf(schema?.headerHeight);
  const rowHeight = rowHeightOf(schema?.rowHeight);
  const frame = frameOf(schema?.frame);
  const rules = frameOf(schema?.rules);
  const frameHeader = schema?.frameHeader === true;
  const startOnNewPage = schema?.startOnNewPage === true;
  return {
    ...(spacingBefore ? { spacingBefore } : {}),
    ...(spacingAfter ? { spacingAfter } : {}),
    ...(indent ? { indent } : {}),
    ...(align ? { align } : {}),
    ...(headerHeight !== undefined ? { headerHeight } : {}),
    ...(rowHeight !== undefined ? { rowHeight } : {}),
    ...(frame ? { frame } : {}),
    ...(rules ? { rules } : {}),
    ...(frameHeader ? { frameHeader } : {}),
    ...(startOnNewPage ? { startOnNewPage } : {}),
  };
}

/** «Iniciar en nueva página» of the table: it prints from the top of the next page. */
export const tableStartsOnNewPage = (table: Pick<TableV2, "schema">): boolean => tablePrintLayout(table).startOnNewPage === true;

/** The table with «Iniciar en nueva página» chosen or taken off; off is not stored, so it prints as always. */
export const setTableStartsOnNewPage = (table: TableV2, on: boolean): TableV2 => setTablePrintLayout(table, { startOnNewPage: on ? true : null });

/** The part of "Formato de la tabla" that can be given to every table at once: heights, frame and lines. */
export const TABLE_LINE_FORMAT_KEYS = ["headerHeight", "rowHeight", "frame", "rules", "frameHeader"] as const;
export type TableLineFormat = Pick<TablePrintLayout, (typeof TABLE_LINE_FORMAT_KEYS)[number]>;
/** The heights, frame and lines of a table and how wide it prints: what «Aplicar a…» gives the others. */
export type TableDocumentFormat = TableLineFormat & { widthMode?: "content" };

export function tableLineFormat(table: Pick<TableV2, "schema">): TableLineFormat {
  const { headerHeight, rowHeight, frame, rules, frameHeader } = tablePrintLayout(table);
  return {
    ...(headerHeight !== undefined ? { headerHeight } : {}),
    ...(rowHeight !== undefined ? { rowHeight } : {}),
    ...(frame ? { frame } : {}),
    ...(rules ? { rules } : {}),
    ...(frameHeader ? { frameHeader } : {}),
  };
}

/** The heights, frame and lines of `format`, and no other, as a patch: what it does not choose goes back to the format's own. */
export const lineFormatPatch = (format: TableLineFormat): TablePrintLayoutPatch => ({
  headerHeight: format.headerHeight ?? null,
  rowHeight: format.rowHeight ?? null,
  frame: format.frame ?? null,
  rules: format.rules ?? null,
  frameHeader: format.frameHeader ?? null,
});

/** Printed tight: its rows were asked to be compact, or the calculation prints them so and nothing else was asked. */
export function printsTightRows(table: Pick<TableV2, "schema">): boolean {
  const { rowHeight } = tablePrintLayout(table);
  return rowHeight === undefined ? table.schema?.compact === true : rowHeight === "compact";
}

/** What "Formato de la tabla" changes of the layout; `null`, 0 or "left" gives back the default, which is not stored. */
export type TablePrintLayoutPatch = { [K in keyof TablePrintLayout]?: TablePrintLayout[K] | null };

/** The layout with the patch applied, keeping only what differs from the default. */
export function mergeTablePrintLayout(layout: TablePrintLayout, patch: TablePrintLayoutPatch): TablePrintLayout {
  const merged = { ...layout, ...patch };
  return tablePrintLayout({ schema: { zones: [], ...merged } as TableSchema });
}

/** The table with "Formato de la tabla" changed: room before and after, indent and alignment. */
export function setTablePrintLayout(table: TableV2, patch: TablePrintLayoutPatch): TableV2 {
  const {
    spacingBefore: _before, spacingAfter: _after, indent: _indent, align: _align,
    headerHeight: _headerHeight, rowHeight: _rowHeight, frame: _frame, rules: _rules, frameHeader: _frameHeader, startOnNewPage: _startOnNewPage, ...schema
  } = table.schema ?? { zones: [] };
  return { ...table, schema: { ...schema, ...mergeTablePrintLayout(tablePrintLayout(table), patch) } };
}

/**
 * "Alineación" of the table: a table as wide as the page has no room to sit
 * at the centre or the right, so choosing either one also fits it to its
 * content, and the alignment shows (video 9.6, 02:00: «lo alineé, pero acá no se ve»).
 */
export function alignTable(table: TableV2, align: TableAlign): TableV2 {
  const aligned = setTablePrintLayout(table, { align });
  return align !== "left" && aligned.schema?.widthMode !== "content" ? setTableWidthMode(aligned, "content") : aligned;
}

/** "Mostrar el título en el dictamen": the title printed above the table, or only naming it in the editor. */
export function setTableCaptionShown(table: TableV2, shown: boolean): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  if (shown) delete schema.hideCaption;
  else schema.hideCaption = true;
  return { ...table, schema };
}

/** Decimals the results of the table's formulas show (0–4); `null` lets each result follow its sources. */
export function setTableDecimals(table: TableV2, decimals: number | null): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  if (decimals === null || !Number.isInteger(decimals)) delete schema.decimals;
  else schema.decimals = Math.max(0, Math.min(TABLE_DECIMALS_MAX, decimals));
  return { ...table, schema };
}

/** The decimals the table asks its results to show; undefined when it asks nothing. */
export function tableDecimals(table: Pick<TableV2, "schema">): number | undefined {
  const decimals = table.schema?.decimals;
  return typeof decimals === "number" && Number.isInteger(decimals) ? Math.max(0, Math.min(TABLE_DECIMALS_MAX, decimals)) : undefined;
}

/* ================================================================== */
/*  HIDDEN COLUMNS AND ROWS, WIDTHS AND ORDER — the editor's menus     */
/* ================================================================== */

const withoutId = (ids: string[] | undefined, id: string) => (ids ?? []).filter((item) => item !== id);

/** Hides the column in the dictamen (or shows it again); the editor keeps it, and formulas keep reading it. */
export function setColumnHidden(table: TableV2, columnId: string, hidden: boolean): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  const hiddenColumns = hidden ? [...withoutId(schema.hiddenColumns, columnId), columnId] : withoutId(schema.hiddenColumns, columnId);
  if (hiddenColumns.length) schema.hiddenColumns = hiddenColumns;
  else delete schema.hiddenColumns;
  return { ...table, schema };
}

/** Hides the row in the dictamen (or shows it again); the editor keeps it, and formulas keep reading it. */
export function setRowHidden(table: TableV2, rowId: string, hidden: boolean): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  const hiddenRows = hidden ? [...withoutId(schema.hiddenRows, rowId), rowId] : withoutId(schema.hiddenRows, rowId);
  if (hiddenRows.length) schema.hiddenRows = hiddenRows;
  else delete schema.hiddenRows;
  return { ...table, schema };
}

export const isColumnHidden = (table: Pick<TableV2, "schema">, columnId: string) => Boolean(table.schema?.hiddenColumns?.includes(columnId));
export const isRowHidden = (table: Pick<TableV2, "schema">, rowId: string) => Boolean(table.schema?.hiddenRows?.includes(rowId));

/** The columns the dictamen prints, as shown, without the hidden ones. */
export function printableColumns(table: TableV2): TableColumn[] {
  const columns = getDisplayColumns(table);
  return table.schema?.hiddenColumns?.length ? columns.filter((column) => !isColumnHidden(table, column.id)) : columns;
}

/** The rows the dictamen prints, in their order, without the hidden ones. */
export function printableRows(table: TableV2): TableRow[] {
  return table.schema?.hiddenRows?.length ? table.rows.filter((row) => !isRowHidden(table, row.id)) : table.rows;
}

/** Width of a column in pixels, in the editor and in print; `null` lets it follow its content. */
export function setColumnWidth(table: TableV2, columnId: string, width: number | null): TableV2 {
  const schema: TableSchema = { ...(table.schema ?? { zones: [] }) };
  const { [columnId]: current, ...others } = schema.columnPresentation ?? {};
  const { width: _previous, ...rest } = current ?? {};
  const next: ColumnPresentation = width !== null && Number.isFinite(width) && width > 0 ? { ...rest, width: Math.round(width) } : rest;
  const columnPresentation = Object.keys(next).length ? { ...others, [columnId]: next } : others;
  if (Object.keys(columnPresentation).length) schema.columnPresentation = columnPresentation;
  else delete schema.columnPresentation;
  return { ...table, schema };
}

/** «Autoajustar todas las columnas»: no column keeps a width given by hand, each follows what it holds. */
export function clearColumnWidths(table: TableV2): TableV2 {
  return Object.keys(table.schema?.columnPresentation ?? {}).reduce((cleared, columnId) => (columnWidthOf(cleared, columnId) === undefined ? cleared : setColumnWidth(cleared, columnId, null)), table);
}

/** The most a column takes in the editor on its own (px), when its table says so. */
export function editorMaxWidthOf(table: Pick<TableV2, "schema">, columnId: string): number | undefined {
  const width = table.schema?.columnPresentation?.[columnId]?.editorMaxWidth;
  return typeof width === "number" && Number.isFinite(width) && width > 0 ? width : undefined;
}

/** The width a column was given, in pixels; undefined when it follows its content. */
export function columnWidthOf(table: Pick<TableV2, "schema">, columnId: string): number | undefined {
  const width = table.schema?.columnPresentation?.[columnId]?.width;
  return typeof width === "number" && Number.isFinite(width) && width > 0 ? width : undefined;
}

/**
 * The rows sorted by the values of a column, as a spreadsheet's "Ordenar":
 * numbers before texts, numbers by size, texts alphabetically without case or
 * accents, and empty cells last. Formulas name rows by id, so they keep
 * reading the same cells. A formula cell sorts by its result, when given.
 */
export function sortTableRows(table: TableV2, columnId: string, direction: "asc" | "desc", results?: Map<string, FormulaResult>): TableV2 {
  const key = (row: TableRow): { number: number | null; text: string } => {
    const cell = row.cells[columnId];
    if (cell?.kind === "formula") {
      const result = results?.get(`${row.id}:${columnId}`);
      return { number: result?.ok ? result.value : null, text: "" };
    }
    const text = cell?.kind === "value" ? cell.value.trim() : "";
    const number = readTypedNumber(text);
    return { number, text: number === null ? text : "" };
  };
  const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });
  const sign = direction === "asc" ? 1 : -1;
  const sorted = table.rows.map((row, index) => ({ row, index, key: key(row) })).sort((a, b) => {
    const emptyA = a.key.number === null && !a.key.text;
    const emptyB = b.key.number === null && !b.key.text;
    if (emptyA !== emptyB) return emptyA ? 1 : -1;
    if (emptyA) return a.index - b.index;
    if (a.key.number !== null && b.key.number !== null) return sign * (a.key.number - b.key.number) || a.index - b.index;
    if (a.key.number !== null) return -1;
    if (b.key.number !== null) return 1;
    return sign * collator.compare(a.key.text, b.key.text) || a.index - b.index;
  });
  return { ...table, rows: sorted.map((item) => item.row) };
}

/** Update a header group title. */
export function updateHeaderGroupTitle(schema: TableSchema, groupId: string, newTitle: string): TableSchema {
  return {
    ...schema,
    headerGroups: schema.headerGroups?.map((hg) =>
      hg.id === groupId ? { ...hg, title: newTitle } : hg
    ),
  };
}

/**
 * Get display-ordered columns for a table.
 * For structured tables: columns in zone order.
 * For free tables: tableV2.columns order.
 *
 * This is the SINGLE source of truth for column display order.
 * Used by: header, body, colgroup.
 */
export function getDisplayColumns(tableV2: TableV2): TableColumn[] {
  if (!tableV2.schema?.zones?.length) return tableV2.columns;
  const orderedIds = getColumnOrderFromSchema(tableV2.schema);
  const colMap = new Map(tableV2.columns.map((c) => [c.id, c]));
  return orderedIds.map((id) => colMap.get(id)).filter(Boolean) as TableColumn[];
}

/* ================================================================== */
/*  COLUMN WIDTHS — the editor sized as the printed table              */
/* ================================================================== */

/** Longest stretch of a cell the printed table keeps on one line before it wraps. */
const WRAPPED_CELL_CHARS = 32;
const MIN_COLUMN_CHARS = 4;

const longestWord = (text: string) => text.split(/\s+/).reduce((longest, word) => Math.max(longest, word.length), 0);

/**
 * How many characters wide a header asks its column to be: a long one in
 * two lines, so it takes half its length and never less than its longest
 * word; one broken by hand (Alt+Enter) its longest line.
 */
export function headerLineChars(header: string): number {
  const lines = header.trim().split("\n");
  if (lines.length > 1) return Math.max(...lines.map((line) => line.trim().length));
  return Math.max(longestWord(lines[0]), Math.ceil(lines[0].length / 2));
}

/**
 * How wide each column is, in characters, as the printed table sets it:
 * after its content. A header takes two lines when it is long, so it asks
 * for half its length (and never less than its longest word); a figure that
 * stays on one line asks for all of it, and a text wraps past a short line.
 */
export function estimateColumnChars(columns: Array<{ header: string; cells: string[]; noWrap?: boolean }>): number[] {
  return columns.map(({ header, cells, noWrap }) => {
    const headerChars = headerLineChars(header);
    const cellChars = cells.reduce((widest, text) => {
      const length = text.trim().length;
      return Math.max(widest, noWrap ? length : Math.max(Math.min(length, WRAPPED_CELL_CHARS), longestWord(text)));
    }, 0);
    return Math.max(MIN_COLUMN_CHARS, headerChars, cellChars);
  });
}

/* ================================================================== */
/*  HEADER LAYOUT — shared between Editor and DocumentTable             */
/* ================================================================== */

export type HeaderLayoutCell =
  | { kind: "column"; columnId: string; rowSpan: number; colSpan: number }
  | { kind: "group-title"; group: HeaderGroup; colSpan: number };

export type HeaderLayout = {
  /** Row 0: ungrouped columns with rowSpan=2 + group titles with colSpan */
  topRow: HeaderLayoutCell[];
  /** Row 1: grouped child column IDs (only if there are groups) */
  bottomRow: string[] | null;
  /** Whether this schema has grouped headers */
  hasGroups: boolean;
};

/**
 * Compute the semantic header layout for a table.
 *
 * This is the SINGLE source of truth for header rendering.
 * Both TableEditor and DocumentTable consume this.
 *
 * When schema has no headerGroups → single-row header (bottomRow=null).
 * When schema has headerGroups → two-row header with rowSpan/colSpan.
 */
export function getTableHeaderLayout(tableV2: TableV2): HeaderLayout {
  const schema = tableV2.schema;
  if (!schema?.headerGroups?.length) {
    return { topRow: tableV2.columns.map((c) => ({ kind: "column", columnId: c.id, rowSpan: 1, colSpan: 1 })), bottomRow: null, hasGroups: false };
  }

  // Build a map from zoneId → HeaderGroup (if any)
  const groupByZone = new Map<string, HeaderGroup>();
  for (const hg of schema.headerGroups) {
    groupByZone.set(hg.zoneId, hg);
  }

  // Collect all column IDs that belong to any group
  const groupedColumnIds = new Set<string>();
  for (const hg of schema.headerGroups) {
    const zone = schema.zones.find((z) => z.id === hg.zoneId);
    if (zone) {
      for (const colId of zone.columnIds) groupedColumnIds.add(colId);
    }
  }

  // Build top row by iterating ZONES IN ORDER.
  // This preserves structural zone order:
  //   fixed-start columns → group title → fixed-end columns
  const colMap = new Map(tableV2.columns.map((c) => [c.id, c]));
  const topRow: HeaderLayoutCell[] = [];
  for (const zone of schema.zones) {
    const group = groupByZone.get(zone.id);
    // A zone whose columns were all moved out or deleted prints nothing.
    if (!zone.columnIds.some((id) => colMap.has(id))) continue;
    if (group) {
      // This zone has a header group → emit ONE group-title spanning all its columns
      topRow.push({ kind: "group-title", group, colSpan: zone.columnIds.filter((id) => colMap.has(id)).length });
    } else {
      // Ungrouped zone → emit each column with rowSpan=2
      for (const colId of zone.columnIds) {
        const col = colMap.get(colId);
        if (col) {
          topRow.push({ kind: "column", columnId: col.id, rowSpan: 2, colSpan: 1 });
        }
      }
    }
  }

  // Bottom row: only grouped columns in zone order
  const bottomRow = schema.zones
    .flatMap((zone) => zone.columnIds)
    .filter((id) => groupedColumnIds.has(id) && colMap.has(id));

  return { topRow, bottomRow: bottomRow.length > 0 ? bottomRow : null, hasGroups: true };
}

/* ================================================================== */
/*  HOMOLOGATION PRESET                                                */
/* ================================================================== */

const HOMOLOGY_COLUMN_IDS = {
  fraction: "hom-fraction",
  subjectArea: "hom-subject-area",
  unitValue: "hom-unit-value",
  neg: "hom-factor-neg",
  ubic: "hom-factor-ubic",
  sup: "hom-factor-sup",
  serv: "hom-factor-serv",
  clas: "hom-factor-clas",
  top: "hom-factor-top",
  re: "hom-factor-re",
  netUnitValue: "hom-net-unit-value",
  partialValue: "hom-partial-value",
} as const;

/** What the short headers of the homologation stand for, shown when hovering them. */
export const HOMOLOGATION_HEADER_HINTS: Record<string, string> = {
  [HOMOLOGY_COLUMN_IDS.neg]: "Negociación",
  [HOMOLOGY_COLUMN_IDS.ubic]: "Ubicación",
  [HOMOLOGY_COLUMN_IDS.sup]: "Superficie",
  [HOMOLOGY_COLUMN_IDS.serv]: "Servicios",
  [HOMOLOGY_COLUMN_IDS.clas]: "Clasificación",
  [HOMOLOGY_COLUMN_IDS.top]: "Topografía",
  [HOMOLOGY_COLUMN_IDS.re]: "Factor resultante",
};

/**
 * The headers the homologation table was created with before 9 nov 2026,
 * cut short ("Clas", "Re"), and the names they show now. A table saved with
 * them reads with the whole names; a header the appraiser renamed stays.
 */
const CUT_HOMOLOGATION_HEADERS: Record<string, { cut: string; name: string }> = {
  [HOMOLOGY_COLUMN_IDS.clas]: { cut: "Clas", name: "Clasificación" },
  [HOMOLOGY_COLUMN_IDS.re]: { cut: "Re", name: "Factor resultante" },
};

export function withWholeHomologationHeaders<T extends Pick<TableV2, "columns">>(table: T): T {
  const cut = (column: TableColumn) => CUT_HOMOLOGATION_HEADERS[column.id]?.cut === column.name.trim();
  if (!table.columns.some(cut)) return table;
  return {
    ...table,
    columns: table.columns.map((column) => (cut(column) ? { ...column, name: CUT_HOMOLOGATION_HEADERS[column.id].name } : column)),
  };
}

/** Create the initial homologation table instance with preset schema. */
export function createHomologationTable(): TableV2 {
  const zoneFixedStart = "zone-fixed-start";
  const zoneDynamic = "zone-dynamic";
  const zoneFixedEnd = "zone-fixed-end";

  const columns: TableColumn[] = [
    { id: HOMOLOGY_COLUMN_IDS.fraction, name: "Fracción" },
    { id: HOMOLOGY_COLUMN_IDS.subjectArea, name: "Superficie del Sujeto (m²)" },
    { id: HOMOLOGY_COLUMN_IDS.unitValue, name: "Valor Unitario ($/m²)" },
    { id: HOMOLOGY_COLUMN_IDS.neg, name: "Neg." },
    { id: HOMOLOGY_COLUMN_IDS.ubic, name: "Ubic." },
    { id: HOMOLOGY_COLUMN_IDS.sup, name: "Sup." },
    { id: HOMOLOGY_COLUMN_IDS.serv, name: "Serv." },
    { id: HOMOLOGY_COLUMN_IDS.clas, name: "Clasificación" },
    { id: HOMOLOGY_COLUMN_IDS.top, name: "Top." },
    { id: HOMOLOGY_COLUMN_IDS.re, name: "Factor resultante" },
    { id: HOMOLOGY_COLUMN_IDS.netUnitValue, name: "Valor Unitario Neto $/m²" },
    { id: HOMOLOGY_COLUMN_IDS.partialValue, name: "Valor Parcial $" },
  ];

  const emptyCells: Record<string, TableCellV2> = {};
  for (const col of columns) { emptyCells[col.id] = { kind: "value", value: "" }; }

  const schema: TableSchema = {
    presetId: "homologation",
    zones: [
      { id: zoneFixedStart, kind: "fixed", columnIds: [
        HOMOLOGY_COLUMN_IDS.fraction,
        HOMOLOGY_COLUMN_IDS.subjectArea,
        HOMOLOGY_COLUMN_IDS.unitValue,
      ]},
      { id: zoneDynamic, kind: "dynamic", columnIds: [
        HOMOLOGY_COLUMN_IDS.neg,
        HOMOLOGY_COLUMN_IDS.ubic,
        HOMOLOGY_COLUMN_IDS.sup,
        HOMOLOGY_COLUMN_IDS.serv,
        HOMOLOGY_COLUMN_IDS.clas,
        HOMOLOGY_COLUMN_IDS.top,
        HOMOLOGY_COLUMN_IDS.re,
      ], allowInsert: true, allowRemove: true, allowReorder: true, minColumns: 1 },
      { id: zoneFixedEnd, kind: "fixed", columnIds: [
        HOMOLOGY_COLUMN_IDS.netUnitValue,
        HOMOLOGY_COLUMN_IDS.partialValue,
      ]},
    ],
    headerGroups: [
      { id: "hg-factors", title: "Factores de Homologación", titleEditable: true, zoneId: zoneDynamic },
    ],
    resultGroups: [
      {
        id: "rg-area", position: "bottom", align: "start",
        items: [
          { id: "ri-area", label: "Superficie valuada", labelEditable: true },
        ],
      },
      {
        id: "rg-unit-avg", position: "bottom", align: "center",
        items: [
          { id: "ri-unit-avg", label: "Valor Unitario Medio ($/m²)", labelEditable: true },
        ],
      },
      {
        id: "rg-terrain", position: "bottom", align: "end",
        items: [
          { id: "ri-terrain", label: "A) Valor del Terreno", labelEditable: true },
        ],
      },
    ],
    columnPresentation: {
      [HOMOLOGY_COLUMN_IDS.fraction]: { width: 70 },
      [HOMOLOGY_COLUMN_IDS.subjectArea]: { width: 90 },
      [HOMOLOGY_COLUMN_IDS.unitValue]: { width: 90 },
      [HOMOLOGY_COLUMN_IDS.neg]: { width: 55 },
      [HOMOLOGY_COLUMN_IDS.ubic]: { width: 55 },
      [HOMOLOGY_COLUMN_IDS.sup]: { width: 55 },
      [HOMOLOGY_COLUMN_IDS.serv]: { width: 55 },
      [HOMOLOGY_COLUMN_IDS.clas]: { width: 80 },
      [HOMOLOGY_COLUMN_IDS.top]: { width: 50 },
      [HOMOLOGY_COLUMN_IDS.re]: { width: 70 },
      [HOMOLOGY_COLUMN_IDS.netUnitValue]: { width: 90 },
      [HOMOLOGY_COLUMN_IDS.partialValue]: { width: 90 },
    },
  };

  return {
    id: `homo-${Date.now().toString(36)}`,
    title: "Tabla de Homologación",
    version: 2,
    columns,
    rows: [{ id: `row-${Date.now().toString(36)}`, cells: { ...emptyCells } }],
    enabled: true,
    schema,
  };
}
