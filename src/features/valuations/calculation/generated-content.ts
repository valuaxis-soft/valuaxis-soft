/**
 * What the market and cost pages of the dictamen are built from: the number
 * formats of the appraiser's own format, and tables that carry their header
 * groups, column alignment and summary boxes in the schema, which is saved and
 * reloaded with the document.
 */
import type { Apartado, Block, TableContent } from "../model";
import {
  ensureTableV2,
  getTableHeaderLayout,
  type HeaderGroup,
  type StructuralZone,
  type TableCellV2,
  type TableNote,
  type TableSchema,
  type TableSummaryBox,
  type TableV2,
  type FormulaExpression,
  type TableFormula,
} from "../services/table";
import { parseFormula, type FormulaSyntax } from "./free-formula";
import { OFFER_LEVELS, OFFER_LEVEL_LABELS, type OfferLevel } from "./market-types";

const decimals = (digits: number) => new Intl.NumberFormat("es-MX", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const twoDecimals = decimals(2);
const noDecimals = decimals(0);

export const EMPTY = "—";

/** "$ 9,000.00", as the books print amounts. */
export const money = (value: number) => `$ ${twoDecimals.format(value)}`;
/** Areas, quantities and factors: two decimals, as the books print them. */
export const figure = (value: number | null | undefined, digits = 2) =>
  (value === null || value === undefined ? EMPTY : (digits === 2 ? twoDecimals : decimals(digits)).format(value));
export const whole = (value: number | null | undefined) => (value === null || value === undefined ? EMPTY : noDecimals.format(value));
export const squareMetres = (value: number) => `${twoDecimals.format(value)} m²`;
/** A share captured as a fraction: 1 prints "100%". */
export const percent = (value: number, digits = 0) => `${decimals(digits).format(value * 100)}%`;

export type GeneratedColumn = {
  name: string;
  align?: "left" | "center" | "right";
  /** Figures stay on one line. */
  noWrap?: boolean;
  /** Title of the header group the column sits under; neighbours with the same title share it. */
  group?: string;
  /** Printed in bold: the resultant factors. */
  strong?: boolean;
  /**
   * An id of its own: a column added after the table's first version keeps
   * the others at their place ids (col-1, col-2…), so what the appraiser set
   * on them (names, widths, hidden) stays on the same columns.
   */
  id?: string;
  /**
   * Its cells are texts whatever they hold (a column of a comparable in the
   * machinery characteristics mixes «Suzuki» and «2024»): it is never taken
   * for a numeric column, so nothing in it is marked as a typo (video 9.9, 18:08).
   */
  text?: boolean;
  /** The most it takes in the editor on its own (px); the dictamen does not read it (`ColumnPresentation.editorMaxWidth`). */
  editorMaxWidth?: number;
};

/** A column of text. */
export const textColumn = (name: string, align?: GeneratedColumn["align"]): GeneratedColumn => ({ name, ...(align ? { align } : {}) });
/**
 * How wide the long texts of a comparable show in the editor before they are
 * cut (video obs1, 14 Dec 2026: «Características» took a line of 2,400 px and
 * the row's actions were a long scroll away; «si saliera de 250 está bien»).
 */
export const EDITOR_LONG_TEXT_PX = 250;
/** An address: most of them whole on a wide screen. */
export const EDITOR_ADDRESS_PX = 560;
/** A column of figures: on one line, centered unless told otherwise. */
export const figureColumn = (name: string, options: { align?: GeneratedColumn["align"]; group?: string; strong?: boolean } = {}): GeneratedColumn =>
  ({ name, align: options.align ?? "center", noWrap: true, ...(options.group ? { group: options.group } : {}), ...(options.strong ? { strong: true } : {}) });
/** A resultant factor (FRe): a figure in bold, as the appraiser asked. */
export const resultantColumn = (name: string, group?: string): GeneratedColumn => figureColumn(name, { group, strong: true });

/** A column of amounts, right-aligned. */
export const moneyColumn = (name: string, group?: string): GeneratedColumn => figureColumn(name, { align: "right", group });

/** A row id the appraiser's added columns can follow: the row's reference, in lower case. */
const rowIdPart = (key: string) => key.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The ids of the rows of a table the calculation writes: by what each row is (`rowKeys`), or by its place. */
export function generatedRowIds(id: string, count: number, rowKeys?: string[]): string[] {
  const used = new Set<string>();
  return Array.from({ length: count }, (_, rowIndex) => {
    if (!rowKeys) return `r-${id}-${rowIndex}`;
    const part = rowIdPart(rowKeys[rowIndex] ?? "");
    const unique = part && !used.has(part) ? part : `${part || "fila"}-${rowIndex + 1}`;
    used.add(unique);
    return `r-${id}-k-${unique}`;
  });
}

/** The id of a column of a table the calculation writes, by its place among the ones it wrote. */
export const generatedColumnId = (index: number) => `col-${index + 1}`;

/** The columns and rows of a table the calculation writes, as its formulas name them by position. */
export type FormulaGrid = { id: string; columnIds: string[]; rowIds: string[] };

/**
 * A figure of a page being captured: what it prints, the figure with all its
 * decimals and the formula the calculation computes it with, written with the
 * places of the calculation's own columns and «#» for its own row
 * ("=I#*J#*K#"; a cell of another of its tables, "=[partidas]!L#").
 */
export type GeneratedFigure = { text: string; value: number | null | undefined; formula?: string | null; typed?: string | null; step?: string };
export type GeneratedCell = string | GeneratedFigure;

function cellOf(cell: GeneratedCell | undefined, grid: FormulaGrid, rowIndex: number, tables: Record<string, FormulaGrid> | undefined): TableCellV2 {
  if (cell === undefined || typeof cell === "string") return { kind: "value", value: cell ?? "" };
  const formula = cell.formula ? gridFormula(cell.formula, grid, rowIndex, tables) : null;
  return {
    kind: "value",
    value: cell.text,
    calc: {
      value: typeof cell.value === "number" && Number.isFinite(cell.value) ? cell.value : null,
      ...(formula ? { formula } : {}),
      ...(cell.typed === undefined ? {} : { typed: cell.typed }),
      ...(cell.step ? { step: cell.step } : {}),
    },
  };
}

/** A formula written by positions, stored by the ids of the cells it reads; null when one is not there. */
function gridFormula(text: string, grid: FormulaGrid, rowIndex: number, tables: Record<string, FormulaGrid> = {}): TableFormula | null {
  const named = new Map(Object.entries(tables));
  const syntax = parseFormula(text.replace(/^=/, "").replaceAll("#", String(rowIndex + 1)));
  const cell = (table: string | undefined, position: { row: number; column: number }) => {
    const place = table === undefined ? grid : named.get(table);
    const rowId = place?.rowIds[position.row];
    const columnId = place?.columnIds[position.column];
    if (!place || !rowId || !columnId) throw new Error("Unknown cell");
    return { corner: { rowId, columnId }, ...(table === undefined ? {} : { tableId: place.id }) };
  };
  const read = (node: FormulaSyntax): FormulaExpression => {
    switch (node.type) {
      case "number": return { type: "constant", value: node.value };
      case "unary": return { type: "function", name: node.operator === "-" ? "NEG" : "PERCENT", args: [read(node.operand)] };
      case "binary": return { type: "binary", operator: GRID_OPERATORS[node.operator], left: read(node.left), right: read(node.right) };
      case "group": return { type: "function", name: "PAREN", args: [read(node.inner)] };
      case "call": return { type: "function", name: node.name, args: node.args.map(read) };
      case "cell": {
        const { corner, tableId } = cell(node.table, node.position);
        return { type: "operand", operand: { type: "cell", ...(tableId ? { tableId } : {}), ...corner } };
      }
      case "range": {
        const from = cell(node.table, node.from);
        const to = cell(node.table, node.to);
        return { type: "operand", operand: { type: "span", ...(from.tableId ? { tableId: from.tableId } : {}), from: from.corner, to: to.corner } };
      }
      default: throw new Error("Not a formula of the pages");
    }
  };
  try {
    return syntax ? { expression: read(syntax) } : null;
  } catch {
    return null;
  }
}

const GRID_OPERATORS = { "+": "ADD", "-": "SUBTRACT", "*": "MULTIPLY", "/": "DIVIDE", "^": "POWER" } as const;

/** The letter of a column of the calculation by its place among the ones it writes. */
export const gridColumn = (index: number): string => {
  let letters = "";
  for (let rest = index; rest >= 0; rest = Math.floor(rest / 26) - 1) letters = String.fromCharCode(65 + (rest % 26)) + letters;
  return letters;
};

/**
 * A table with stable column and row ids, so a regenerated table is the same
 * table. The title names it in the editor (a table is saved with a name); the
 * printed document shows no caption above it.
 */
export function generatedTable(
  id: string,
  title: string,
  columns: GeneratedColumn[],
  rows: GeneratedCell[][],
  options: {
    summaryBoxes?: TableSummaryBox[];
    notes?: TableNote[];
    plain?: boolean;
    /**
     * What each row is (a construction's or a comparable's reference), so its
     * id stays when rows are added or removed before it; by position when missing.
     */
    rowKeys?: string[];
    /** "content": printed as wide as its columns need (a brief table), not the width of the page. */
    widthMode?: "content";
    /** The other tables the formulas of its cells name, by the name they name them with. */
    formulaTables?: Record<string, FormulaGrid>;
  } = {},
): TableContent {
  // The columns without an id of their own take the id of their place among them.
  let placed = 0;
  const columnIds = columns.map((column) => column.id ?? generatedColumnId(placed++));
  const zones: StructuralZone[] = [];
  const headerGroups: HeaderGroup[] = [];
  if (columns.some((column) => column.group)) {
    columns.forEach((column, index) => {
      const zone = zones.at(-1);
      if (zone && columns[index - 1].group === column.group) {
        zone.columnIds.push(columnIds[index]);
        return;
      }
      const zoneId = `zone-${zones.length + 1}`;
      zones.push({ id: zoneId, kind: "fixed", columnIds: [columnIds[index]] });
      if (column.group) headerGroups.push({ id: `group-${zoneId}`, title: column.group, zoneId });
    });
  }
  const columnPresentation: NonNullable<TableSchema["columnPresentation"]> = {};
  columns.forEach((column, index) => {
    if (column.align || column.noWrap || column.strong || column.editorMaxWidth) {
      columnPresentation[columnIds[index]] = {
        ...(column.align ? { align: column.align } : {}),
        ...(column.noWrap ? { noWrap: true } : {}),
        ...(column.strong ? { bold: true } : {}),
        ...(column.editorMaxWidth ? { editorMaxWidth: column.editorMaxWidth } : {}),
      };
    }
  });
  const boxes = (options.summaryBoxes ?? []).filter((box) => box.rows.length);
  const rowIds = generatedRowIds(id, rows.length, options.rowKeys);
  const grid: FormulaGrid = { id, columnIds, rowIds };
  const table: TableV2 = {
    id,
    title,
    version: 2,
    columns: columns.map((column, index) => ({ id: columnIds[index], name: column.name, ...(column.text ? { format: { type: "text" as const } } : {}) })),
    rows: rows.map((row, rowIndex) => ({
      id: rowIds[rowIndex],
      cells: Object.fromEntries(columnIds.map((columnId, index): [string, TableCellV2] => [columnId, cellOf(row[index], grid, rowIndex, options.formulaTables)])),
    })),
    enabled: true,
    schema: {
      hideCaption: true,
      zones,
      ...(headerGroups.length ? { headerGroups } : {}),
      columnPresentation,
      ...(boxes.length ? { summaryBoxes: boxes } : {}),
      ...(options.notes?.length ? { notes: options.notes } : {}),
      ...(options.plain ? { plain: true } : {}),
      ...(options.widthMode ? { widthMode: options.widthMode } : {}),
    },
  };
  return table as unknown as TableContent;
}

/**
 * "Nivel de oferta observada durante la investigación de mercado" as the books
 * print it: the six options in two rows of three, read down each column
 * (MUY ALTA over ALTA, MEDIA over MEDIA BAJA, BAJA over NULA), each followed
 * by its mark, with an X on the one observed.
 */
export function offerLevelTable(id: string, intro: string, observed: OfferLevel): TableContent {
  return offerOptionsTable(id, intro, OFFER_LEVELS.map((level) => OFFER_LEVEL_LABELS[level]), OFFER_LEVELS.indexOf(observed));
}

/**
 * The same 3 × 2 grid with the appraiser's own options (up to six, in the
 * order they read down each column) and an X on `observed`; a grid with fewer
 * options leaves the rest of its places blank.
 */
export function offerOptionsTable(id: string, intro: string, labels: string[], observed: number): TableContent {
  const perColumn = 2;
  const pairs = OFFER_LEVELS.length / perColumn;
  return generatedTable(id, "Nivel de oferta",
    Array.from({ length: pairs }, () => [textColumn("Nivel"), figureColumn("Observada")]).flat(),
    Array.from({ length: perColumn }, (_, row) => Array.from({ length: pairs }, (_, pair) => {
      const index = pair * perColumn + row;
      const label = labels[index];
      return label ? [label, index === observed ? "( X )" : "(   )"] : ["", ""];
    }).flat()),
    { plain: true, notes: [{ position: "top", text: intro }] });
}

export function generatedApartado(id: string, title: string, parts: Partial<Pick<Apartado, "concepts" | "tables">>): Apartado {
  return { id, title, enabled: true, concepts: parts.concepts ?? [], tables: parts.tables ?? [], images: [] };
}

/** A block of the dictamen: the title bar of an approach, with its numbered apartados under it. */
export function generatedBlock(id: string, title: string, parts: Partial<Pick<Block, "concepts" | "tables" | "images" | "apartados">>): Block {
  return {
    id,
    title,
    sectionLabel: "",
    enabled: true,
    required: false,
    concepts: parts.concepts ?? [],
    apartados: parts.apartados ?? [],
    tables: parts.tables ?? [],
    images: parts.images ?? [],
  };
}

/**
 * What a table prints: title, header groups, columns with their alignment,
 * cells, summary boxes and notes, and whether it prints as a plain grid. The same for a new table and for one saved and
 * reloaded, whatever the order the stored schema returns its keys in.
 */
export function printedTable(table: TableContent) {
  const normalized = ensureTableV2(table);
  const presentation = normalized.schema?.columnPresentation ?? {};
  return [
    normalized.title,
    normalized.schema?.hideCaption ?? false,
    normalized.schema?.plain ?? false,
    // How its rows print: the shaded ones, tight, whole on a page. A document saved before them takes them.
    normalized.schema?.shadedRows ?? null,
    normalized.schema?.compact ?? false,
    normalized.schema?.keepTogether ?? false,
    normalized.schema?.editableText ?? null,
    normalized.schema?.captionWhenNamed ?? false,
    (normalized.schema?.notes ?? []).map((note) => [
      note.position, note.label ?? null, note.text, note.heading ?? false, note.small ?? false, note.justification ?? false, note.fromApproach ?? false,
    ]),
    getTableHeaderLayout(normalized).topRow.map((cell) => (cell.kind === "group-title" ? [cell.group.title, cell.colSpan] : null)),
    normalized.columns.map((column) => [
      column.name, presentation[column.id]?.align ?? null, presentation[column.id]?.noWrap ?? false, presentation[column.id]?.bold ?? false,
    ]),
    // The rows' ids too: the columns the appraiser adds follow them.
    normalized.rows.map((row) => row.id),
    normalized.rows.map((row) => normalized.columns.map((column) => {
      const cell = row.cells[column.id];
      return cell?.kind === "value" ? cell.value : "";
    })),
    (normalized.schema?.summaryBoxes ?? []).map((box) => [
      box.position,
      box.align ?? "start",
      box.caption ?? null,
      box.rows.map((row) => [row.label, row.value, row.mark ?? null, row.emphasis ?? null]),
    ]),
  ];
}
