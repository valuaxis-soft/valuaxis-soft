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
import type { AppSection, TableContent } from "../model";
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
  withBoxCells,
  withBoxRowHidden,
  withBoxRowPlaced,
  withBoxRowStyle,
  withBoxValueFormat,
  withOwnBoxRow,
  withOwnTableBoxes,
  withoutOwnBoxRow,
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
