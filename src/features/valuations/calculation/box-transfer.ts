/**
 * A row of the appraiser's own passed from the boxes of one table to the
 * boxes of another of the same section (video 9.15, 03:02: «ahorita puedo
 * dentro del mismo recuadro, pero no me permite a otro… que se pueda pasar
 * entre los recuadros»). Each «Recuadros de conclusión de valores» is its own
 * table; the row leaves one and is written in the other with its name, its
 * figure or formula, its format and how its figure prints, and every formula
 * of the valuation that read it reads it in its new place.
 *
 * Pure TypeScript — no React, no side effects.
 */
import type { AppSection, Block, ContentLayoutRowV2, TableContent } from "../model";
import { CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW, resolveContentLayout } from "../services/content-layout";
import {
  ensureTableV2,
  type FormulaExpression,
  type FormulaOperand,
  type GeneratedTableLayout,
  type TableCellV2,
  type TableFormula,
  type TableV2,
} from "../services/table";
import {
  arrangeBoxes,
  boxLayoutOf,
  boxRowReferenceId,
  printsOnlyBoxes,
  splitRowKey,
  summaryCaptionKey,
  withBoxCells,
  withBoxHidden,
  withBoxMoved,
  withBoxRowHidden,
  withBoxRowPlaced,
  withBoxRowStyle,
  withBoxValueFormat,
  withOwnBox,
  withOwnBoxRow,
  withOwnTableBoxes,
  withoutOwnBoxRow,
  type BoxTarget,
} from "./conclusion-boxes";

export type BoxTransfer = {
  fromTable: string;
  rowKey: string;
  toTable: string;
  toBox: string;
  /** A row the calculation writes: it goes as a row that reads it, and hides where it was. */
  calculated?: boolean;
};

/** A group of boxes of a section a row may go to: its table, how it is named and its boxes. */
export type BoxGroup = { tableId: string; title: string; boxes: Array<{ id: string; label: string }> };

type Container = { tables: TableContent[] };

const containersOf = (sections: AppSection[]): Container[] =>
  sections.flatMap((section) => section.blocks.flatMap((block): Container[] => [block, ...block.apartados]));

/** The groups of boxes of a section, in the order they are written: every table that shows boxes. */
export function boxGroupsOf(section: AppSection): BoxGroup[] {
  let unnamed = 0;
  return containersOf([section]).flatMap((container) => container.tables.flatMap((content) => {
    const table = ensureTableV2(content);
    const boxes = arrangeBoxes(table).lines.flatMap((line) => line.boxes);
    if (!boxes.length) return [];
    const only = printsOnlyBoxes(table);
    unnamed += only ? 1 : 0;
    const first = boxes.find((box) => box.title)?.title;
    const title = only ? `Recuadros de conclusión ${unnamed}${first ? ` · ${first}` : ""}` : `Recuadros de «${table.title.trim() || "tabla"}»`;
    return [{ tableId: table.id, title, boxes: boxes.map((box) => ({ id: box.id, label: box.title || box.rows[0]?.label || "Recuadro vacío" })) }];
  }));
}

const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A formula of one table read from another: its own cells named by their table, the new table's own by none. */
function rebasedOperand(operand: FormulaOperand, from: string, to: string): FormulaOperand {
  if (operand.type !== "cell" && operand.type !== "span") return operand;
  const tableId = operand.tableId ?? from;
  if (tableId === to) {
    const { tableId: _table, ...own } = operand;
    return own as FormulaOperand;
  }
  return { ...operand, tableId };
}

function mapExpression(expression: FormulaExpression, map: (operand: FormulaOperand) => FormulaOperand): FormulaExpression {
  switch (expression.type) {
    case "operand":
      return { ...expression, operand: map(expression.operand) };
    case "binary":
    case "compare":
      return { ...expression, left: mapExpression(expression.left, map), right: mapExpression(expression.right, map) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => mapExpression(arg, map)) };
    default:
      return expression;
  }
}

const mapFormula = (formula: TableFormula, map: (operand: FormulaOperand) => FormulaOperand): TableFormula => ({ ...formula, expression: mapExpression(formula.expression, map) });

const mapCell = (cell: TableCellV2 | undefined, map: (operand: FormulaOperand) => FormulaOperand): TableCellV2 | undefined =>
  cell?.kind === "formula" ? { ...cell, formula: mapFormula(cell.formula, map) } : cell;

/** A table with every formula it holds changed: its cells, its boxes' rows and what was added to a table of the calculation. */
function tableWithFormulas(table: TableV2, map: (operand: FormulaOperand) => FormulaOperand): TableV2 {
  const rows = table.rows.map((row) => ({ ...row, cells: Object.fromEntries(Object.entries(row.cells).map(([id, cell]) => [id, mapCell(cell, map)!])) }));
  const withBoxes = withOwnTableBoxes({ ...table, rows }, (layout) => withBoxCells(layout, (row) => (row.cell ? { ...row, cell: mapCell(row.cell, map) } : row)) as GeneratedTableLayout);
  const generated = withBoxes.schema?.generated;
  if (!generated) return withBoxes;
  const { extraColumns, extraRows } = generated.layout;
  const layout: GeneratedTableLayout = {
    ...generated.layout,
    ...(extraColumns ? { extraColumns: extraColumns.map((column) => (column.cells ? { ...column, cells: Object.fromEntries(Object.entries(column.cells).map(([id, cell]) => [id, mapCell(cell, map)!])) } : column)) } : {}),
    ...(extraRows ? { extraRows: extraRows.map((row) => ({ ...row, cells: Object.fromEntries(Object.entries(row.cells).map(([id, cell]) => [id, mapCell(cell, map)!])) })) } : {}),
  };
  return { ...withBoxes, schema: { ...withBoxes.schema!, generated: { ...generated, layout } } };
}

const asContent = (table: TableV2) => table as unknown as TableContent;

/**
 * The sections with the row passed; null when it cannot go (not a row of his
 * own, the target box full or not found), and nothing changes.
 */
export function withBoxRowTransferred(sections: AppSection[], transfer: BoxTransfer): AppSection[] | null {
  const { fromTable, rowKey, toTable, toBox } = transfer;
  if (fromTable === toTable) return null;
  const all = containersOf(sections).flatMap((container) => container.tables);
  const sourceContent = all.find((table) => table.id === fromTable);
  const targetContent = all.find((table) => table.id === toTable);
  if (!sourceContent || !targetContent) return null;
  const source = ensureTableV2(sourceContent);
  const target = ensureTableV2(targetContent);
  const sourceLayout = boxLayoutOf(source);
  const { box: born, row: rowId } = splitRowKey(rowKey);
  const written = sourceLayout.boxRows?.[born]?.extra?.find((extra) => extra.id === rowId);
  if (!written) return withCalculatedBoxRowLinked(sections, source, target, transfer);
  const targetBoxes = arrangeBoxes(target);
  if (!targetBoxes.lines.some((line) => line.boxes.some((box) => box.id === toBox))) return null;
  const cell = written.cell ? mapCell(written.cell, (operand) => rebasedOperand(operand, fromTable, toTable)) : undefined;
  const added = withOwnBoxRow(boxLayoutOf(target), toBox, { label: written.label, value: written.value, ...(cell ? { cell } : {}) });
  if (!added.key) return null;
  const newKey = added.key;
  const style = sourceLayout.boxes?.styles?.[rowKey];
  const valueFormat = sourceLayout.boxes?.values?.[rowKey];
  const hidden = Object.values(sourceLayout.boxRows ?? {}).some((rows) => rows.hidden?.includes(rowKey));

  const movedTarget = withOwnTableBoxes(target, (layout) => {
    let next = withBoxRowPlaced(withOwnBoxRow(layout, toBox, { label: written.label, value: written.value, ...(cell ? { cell } : {}) }).layout, targetBoxes, toBox, newKey);
    if (style) next = withBoxRowStyle(next, newKey, style);
    if (valueFormat) next = withBoxValueFormat(next, newKey, valueFormat);
    if (hidden) next = withBoxRowHidden(next, newKey, true);
    return next;
  });
  const movedSource = withOwnTableBoxes(source, (layout) => withoutOwnBoxRow(layout, rowKey));

  // What read the row in its old place reads it in the new one.
  const before = boxRowReferenceId(fromTable, rowKey);
  const after = boxRowReferenceId(toTable, newKey);
  const renamed = (operand: FormulaOperand): FormulaOperand => (operand.type === "concept" && sameId(operand.conceptId, before) ? { ...operand, conceptId: after } : operand);
  const reads = (table: TableV2) => JSON.stringify(table).toLowerCase().includes(before);

  const tableOf = (content: TableContent): TableContent => {
    const moved = content.id === fromTable ? movedSource : content.id === toTable ? movedTarget : null;
    if (moved) return asContent(tableWithFormulas(moved, renamed));
    const table = ensureTableV2(content);
    return reads(table) ? asContent(tableWithFormulas(table, renamed)) : content;
  };
  const containerOf = <C extends Container & { concepts: Array<{ formula?: TableFormula }> }>(container: C): C => ({
    ...container,
    tables: container.tables.map(tableOf),
    concepts: container.concepts.map((concept) => (concept.formula && JSON.stringify(concept.formula).toLowerCase().includes(before) ? { ...concept, formula: mapFormula(concept.formula, renamed) } : concept)),
  });
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...containerOf(block), apartados: block.apartados.map(containerOf) })),
  }));
}

/**
 * A row the calculation writes, taken to the boxes of another table (video
 * 9.17, 06:32: «según yo sí podía arrastrar… ahora no puedo»): the
 * calculation keeps writing it where it was, so it goes as a row of his own
 * that reads it («=» the row, its figure always the calculation's), with its
 * name, format and how its figure prints. The row where it was is hidden
 * from the dictamen by its own boxes' editor, the way its eye hides it, so
 * the calculation's table keeps it («Mostrar en el dictamen» brings it back).
 */
function withCalculatedBoxRowLinked(sections: AppSection[], source: TableV2, target: TableV2, transfer: BoxTransfer): AppSection[] | null {
  const { fromTable, rowKey, toTable, toBox } = transfer;
  const row = arrangeBoxes(source).lines.flatMap((line) => line.boxes.flatMap((box) => box.rows)).find((item) => item.key === rowKey && !item.own && !item.at);
  if (!row) return null;
  const targetBoxes = arrangeBoxes(target);
  if (!targetBoxes.lines.some((line) => line.boxes.some((box) => box.id === toBox))) return null;
  const cell: TableCellV2 = { kind: "formula", formula: { expression: { type: "operand", operand: { type: "concept", conceptId: boxRowReferenceId(fromTable, rowKey) } } } };
  const ownRow = { label: row.label, value: "", cell };
  const added = withOwnBoxRow(boxLayoutOf(target), toBox, ownRow);
  if (!added.key) return null;
  const newKey = added.key;
  // It looks as it did: the style it shows (the calculation's own, a strong row, or the one he chose) goes with it.
  const style = { ...row.style };
  const valueFormat = boxLayoutOf(source).boxes?.values?.[rowKey];
  const linkedTarget = withOwnTableBoxes(target, (layout) => {
    let next = withBoxRowStyle(withBoxRowPlaced(withOwnBoxRow(layout, toBox, ownRow).layout, targetBoxes, toBox, newKey), newKey, style);
    if (valueFormat) next = withBoxValueFormat(next, newKey, valueFormat);
    return next;
  });
  const tableOf = (content: TableContent): TableContent => (content.id === toTable ? asContent(linkedTarget) : content);
  const containerOf = <C extends Container>(container: C): C => ({ ...container, tables: container.tables.map(tableOf) });
  return sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...containerOf(block), apartados: block.apartados.map(containerOf) })),
  }));
}

/* ── A whole box, anywhere ─────────────────────────────────────────── */

/** A box passed whole to the boxes of another table, at `target` of its lines (at their end without one). */
export type WholeBoxTransfer = { fromTable: string; boxId: string; toTable: string; target?: BoxTarget };

type LaidOut = Parameters<typeof resolveContentLayout>[0];

/** The sections with one table changed, wherever it is; the rest as they were. */
function withTable(sections: AppSection[], tableId: string, change: (table: TableV2) => TableV2): AppSection[] {
  const holder = <C extends Container>(container: C): C => (container.tables.some((table) => table.id === tableId)
    ? { ...container, tables: container.tables.map((table) => (table.id === tableId ? asContent(change(ensureTableV2(table))) : table)) }
    : container);
  return sections.map((section) => ({ ...section, blocks: section.blocks.map((block) => ({ ...holder(block), apartados: block.apartados.map(holder) })) }));
}

const tableIn = (sections: AppSection[], tableId: string) => containersOf(sections).flatMap((container) => container.tables).find((table) => table.id === tableId);

/** A box of the appraiser's own and its place gone; its rows are already elsewhere. */
function withoutOwnBox(layout: GeneratedTableLayout, boxId: string): GeneratedTableLayout {
  const { [boxId]: _rows, ...boxRows } = layout.boxRows ?? {};
  const lines = (layout.boxes?.lines ?? []).map((line) => ({ ...line, boxes: line.boxes.filter((id) => id !== boxId) })).filter((line) => line.boxes.length);
  return { ...layout, boxRows, boxes: { ...layout.boxes, own: (layout.boxes?.own ?? []).filter((item) => item.id !== boxId), lines } };
}

/**
 * A box passed whole to the boxes of another table (video 10.2, 13:21, and
 * video 10.3, 04:20: «los recuadros de valores también que se puedan
 * arrastrar… a otra sección, ponerlo a un lado»): it arrives as a box of the
 * appraiser's own with its title and the title's format, and each of its
 * rows goes as a row passes (`withBoxRowTransferred`): his own with what
 * they hold, the calculation's as rows that read it. Where it was, his own
 * box is gone; one of the calculation's stays, hidden from the dictamen, so
 * «Mostrar en el dictamen» brings it back. Null when nothing could go.
 */
export function withBoxTransferred(sections: AppSection[], move: WholeBoxTransfer): AppSection[] | null {
  const { fromTable, boxId, toTable } = move;
  if (fromTable === toTable) return null;
  const sourceContent = tableIn(sections, fromTable);
  const targetContent = tableIn(sections, toTable);
  if (!sourceContent || !targetContent) return null;
  const source = ensureTableV2(sourceContent);
  const box = arrangeBoxes(source).lines.flatMap((line) => line.boxes).find((item) => item.id === boxId);
  if (!box) return null;
  const created = withOwnBox(boxLayoutOf(ensureTableV2(targetContent)), "bottom", false);
  if (!created.id) return null;
  const newBox = created.id;
  const caption = summaryCaptionKey({ id: newBox });
  const titleStyle = boxLayoutOf(source).boxes?.styles?.[summaryCaptionKey(box)];
  let next = withTable(sections, toTable, (table) => withOwnTableBoxes(table, (layout) => {
    let placed = withOwnBox(layout, "bottom", false).layout;
    if (box.title) placed = { ...placed, boxLabels: { ...placed.boxLabels, [caption]: box.title } };
    return titleStyle ? withBoxRowStyle(placed, caption, titleStyle) : placed;
  }));
  let moved = 0;
  for (const row of box.rows) {
    // A row of a closing table is a row of that table; a hidden one of the calculation does not print anyway.
    if (row.at || (row.hidden && !row.own)) continue;
    const after = withBoxRowTransferred(next, { fromTable, rowKey: row.key, toTable, toBox: newBox, ...(row.own ? {} : { calculated: true }) });
    if (!after) continue;
    next = after;
    moved += 1;
  }
  if (!moved) return null;
  next = withTable(next, fromTable, (table) => withOwnTableBoxes(table, (layout) => {
    const left = arrangeBoxes(table).lines.flatMap((line) => line.boxes).find((item) => item.id === boxId);
    if (box.own) return left?.rows.length ? layout : withoutOwnBox(layout, boxId);
    return withBoxHidden(layout, boxId, true);
  }));
  const target = move.target;
  if (target) next = withTable(next, toTable, (table) => withOwnTableBoxes(table, (layout) => withBoxMoved(layout, arrangeBoxes(table), newBox, target)));
  return next;
}

/** Where a table is: its section, its block and, inside one, its subbloque. */
export type TableAddress = { sectionId: string; blockId: string; apartadoId?: string };

/** The container's layout with `added` beside `beside`, on `side`; on a row of its own under it when that row is full. */
function layoutWithBeside(container: LaidOut, beside: string, added: string, side: "left" | "right") {
  const isTable = (id: string) => (ref: { type: string; id: string }) => ref.type === "table" && ref.id === id;
  // The resolver puts what a layout does not know in its last row: it leaves it to be placed here.
  const rows = resolveContentLayout(container).rows
    .map((row) => ({ ...row, columns: row.columns.map((column) => ({ ...column, items: column.items.filter((ref) => !isTable(added)(ref)) })).filter((column) => column.items.length) }))
    .filter((row) => row.columns.length);
  const at = rows.findIndex((row) => row.columns.some((column) => column.items.some(isTable(beside))));
  const column = { id: `c-${added}`, items: [{ type: "table" as const, id: added }] };
  const own: ContentLayoutRowV2 = { id: `r-${added}`, columns: [column] };
  if (at === -1) return { version: 2 as const, rows: [...rows, own] };
  const row = rows[at];
  if (row.columns.length >= CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW) return { version: 2 as const, rows: [...rows.slice(0, at + 1), own, ...rows.slice(at + 1)] };
  const index = row.columns.findIndex((item) => item.items.some(isTable(beside)));
  const columns = [...row.columns];
  columns.splice(side === "right" ? index + 1 : index, 0, column);
  return { version: 2 as const, rows: rows.map((item, position) => (position === at ? { ...row, columns } : item)) };
}

/**
 * The boxes of a table put beside it (video 10.2, 13:21: «¿por qué no tengo
 * los puntitos aquí para poderlo acomodar acá?… ahí queda fijo y si no es
 * que lo divido en dos, no se viera bien»): `fresh`, a table of boxes alone
 * with no box yet, goes in the table's row on `side`, and the boxes pass to
 * it whole (`withBoxTransferred`). It is then a table like any other: it is
 * dragged, moved to another subbloque or section, and prints where it
 * stands. Null when no box could go.
 */
export function withBoxesBesideTable(sections: AppSection[], address: TableAddress, tableId: string, boxIds: string[], fresh: TableContent, side: "left" | "right" = "right"): AppSection[] | null {
  const place = <C extends Container & LaidOut>(container: C): C => {
    if (!container.tables.some((table) => table.id === tableId)) return container;
    const withFresh = { ...container, tables: [...container.tables, fresh] };
    return { ...withFresh, contentLayout: layoutWithBeside(withFresh, tableId, fresh.id, side) };
  };
  const placed = sections.map((section) => (section.id !== address.sectionId ? section : {
    ...section,
    blocks: section.blocks.map((block): Block => {
      if (block.id !== address.blockId) return block;
      if (!address.apartadoId) return place(block);
      return { ...block, apartados: block.apartados.map((apartado) => (apartado.id === address.apartadoId ? place(apartado) : apartado)) };
    }),
  }));
  if (!tableIn(placed, fresh.id)) return null;
  let next = placed;
  let moved = 0;
  for (const boxId of boxIds) {
    const after = withBoxTransferred(next, { fromTable: tableId, boxId, toTable: fresh.id });
    if (!after) continue;
    next = after;
    moved += 1;
  }
  return moved ? next : null;
}
