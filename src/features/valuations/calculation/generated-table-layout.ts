/**
 * A table the calculation writes, as the appraiser sets it in the editor like
 * any configurable table: headers renamed and grouped under a double header,
 * columns hidden, moved and given a format, and columns and rows of his own
 * (text or formulas) that print and do not enter the calculation. The
 * calculation keeps writing its cells (they are never typed here); what the
 * appraiser set is applied over them every time, and the table keeps what the
 * calculation wrote, so a column hidden today can be shown again.
 */
import type { Apartado, Block, Concept, ContentRowTagStyle, TableContent } from "../model";
import { resolveContentLayout, setContentRowTagStyle } from "../services/content-layout";
import { generatedRowIds } from "./generated-content";
import { MAX_EXTRA_BOX_ROWS, arrangeBoxes, asSummaryBoxes, summaryCaptionKey, summaryRowKey, usesArrangement } from "./conclusion-boxes";
import { adoptedRowKey, isRatingLabel } from "./income-types";
import {
  TABLE_DECIMALS_MAX,
  columnWidthOf,
  ensureTableV2,
  mergeTablePrintLayout,
  tablePrintLayout,
  getDisplayColumns,
  type ColumnPresentation,
  type GeneratedBoxRows,
  type GeneratedExtraColumn,
  type GeneratedExtraRow,
  type GeneratedHeaderGroup,
  type GeneratedTableNote,
  type TableNote,
  type GeneratedTableLayout,
  type HeaderGroup,
  type StructuralZone,
  type FormulaExpression,
  type TableCellFormat,
  type TableCellV2,
  type TableColumn,
  type TableRow,
  type TableSummaryBox,
  type TableSummaryRow,
  type TablePrintLayout,
  type TablePrintLayoutPatch,
  type TableV2,
  type TableWidthMode,
} from "../services/table";

/** Columns the appraiser may add to one table. */
export const MAX_EXTRA_COLUMNS = 12;
/** Rows the appraiser may add to one table. */
const MAX_EXTRA_ROWS = 30;

/** The table as the calculation wrote it, before what the appraiser set. */
export function sourceOf(table: TableContent | TableV2): TableV2 {
  const normalized = ensureTableV2(table);
  return normalized.schema?.generated?.source ?? normalized;
}

/** What the appraiser set on the table; empty when nothing. */
export function layoutOf(table: TableContent | TableV2): GeneratedTableLayout {
  return ensureTableV2(table).schema?.generated?.layout ?? {};
}

/** Something set: a non-blank text, a number or a flag, or a list or a record with something set. */
const filled = (value: unknown): boolean => {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.values(value).some(filled);
  if (typeof value === "string") return value.trim() !== "";
  return true;
};

const isEmptyLayout = (layout: GeneratedTableLayout) => !Object.values(layout).some(filled)
  // A text cleared is something set, though it is empty.
  && !Object.keys(layout.cellTexts ?? {}).length;

/** Room, indent and alignment the appraiser set on the table. */
const layoutPrint = (layout: GeneratedTableLayout) => tablePrintLayout({ schema: { zones: [], ...layout } });

/** The key of a cell of the calculation in `cellFormats`. */
const cellKey = (rowId: string, columnId: string) => `${rowId}:${columnId}`;

/** A row of a box as the editor lists it: the calculation's or the appraiser's, in its place, shown or hidden. */
export type ArrangedBoxRow = { key: string; row: TableSummaryRow; own: boolean; hidden: boolean };

/**
 * The rows of a box in the order the appraiser left them, with his own rows
 * among them and the hidden ones marked; a row the calculation writes for
 * the first time goes after the row it follows in the calculation's order.
 */
export function arrangedBoxRows(box: TableSummaryBox, layout: GeneratedTableLayout): ArrangedBoxRow[] {
  const arrangement = layout.boxRows?.[box.id] ?? {};
  const hidden = new Set(arrangement.hidden ?? []);
  const natural: ArrangedBoxRow[] = [
    ...box.rows.map((row, index) => ({ key: summaryRowKey(box, row, index), row, own: false, hidden: false })),
    ...(arrangement.extra ?? []).slice(0, MAX_EXTRA_BOX_ROWS).map((extra) => ({
      key: `${box.id}.${extra.id}`, row: { id: extra.id, label: extra.label, value: extra.value }, own: true, hidden: false,
    })),
  ].map((item) => ({ ...item, hidden: hidden.has(item.key) }));
  const order = arrangement.order ?? [];
  if (!order.length) return natural;
  const byKey = new Map(natural.map((item) => [item.key, item]));
  const result: ArrangedBoxRow[] = [];
  for (const key of order) {
    const item = byKey.get(key);
    if (item && !result.includes(item)) result.push(item);
  }
  natural.forEach((item, index) => {
    if (result.includes(item)) return;
    const before = natural.slice(0, index).reverse().find((candidate) => result.includes(candidate));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, item);
  });
  return result;
}

/** The box arrangement with one change: `order` given as keys; a hidden key toggled; an own row added, changed or removed. */
export function withBoxRows(layout: GeneratedTableLayout, boxId: string, change: (current: GeneratedBoxRows) => GeneratedBoxRows): GeneratedTableLayout {
  const { [boxId]: current, ...others } = layout.boxRows ?? {};
  const next = change(current ?? {});
  const kept = filled(next) ? { ...others, [boxId]: next } : others;
  return { ...layout, boxRows: kept };
}

/** The boxes with the labels the appraiser gave them and his rows arranged; the figures stay the calculation's. */
function relabeledBoxes(source: TableV2, boxes: TableSummaryBox[], layout: GeneratedTableLayout): TableSummaryBox[] {
  // Arranged in lines, with boxes of his own or rows taken out: as they print.
  if (usesArrangement(layout)) return asSummaryBoxes(arrangeBoxes(source, boxes, layout), boxes);
  const labels = layout.boxLabels ?? {};
  const label = (key: string, name: string) => labels[key]?.trim() || name;
  return boxes.map((box) => ({
    ...box,
    ...(box.caption !== undefined ? { caption: label(summaryCaptionKey(box), box.caption) } : {}),
    rows: arrangedBoxRows(box, layout).filter((item) => !item.hidden).map(({ key, row, own }) => (own ? row : { ...row, label: label(key, row.label) })),
  }));
}

type LaidColumn = TableColumn | GeneratedExtraColumn;
const isExtra = (column: LaidColumn): column is GeneratedExtraColumn => "values" in column;

/** The columns of the calculation, in order, with the ones added after the column each follows. */
function naturalColumns(source: TableV2, extras: GeneratedExtraColumn[]): LaidColumn[] {
  const columns: LaidColumn[] = [...getDisplayColumns(source)];
  const known = new Set(columns.map((column) => column.id));
  // In the order they were added: each one after the column it follows (or the last one added after it).
  for (const extra of extras) {
    if (extra.after === null || !known.has(extra.after)) {
      columns.push(extra);
    } else {
      let index = columns.findIndex((column) => column.id === extra.after);
      while (index + 1 < columns.length && isExtra(columns[index + 1]) && (columns[index + 1] as GeneratedExtraColumn).after === extra.after) index += 1;
      columns.splice(index + 1, 0, extra);
    }
    known.add(extra.id);
  }
  return columns;
}

/**
 * The columns in the order the appraiser left them; a column the order does
 * not name (one the calculation writes for the first time) goes after the
 * column it follows in the calculation's order.
 */
function orderedColumns(source: TableV2, extras: GeneratedExtraColumn[], order: string[] | undefined): LaidColumn[] {
  const natural = naturalColumns(source, extras);
  if (!order?.length) return natural;
  const byId = new Map(natural.map((column) => [column.id, column]));
  const result: LaidColumn[] = [];
  for (const id of order) {
    const column = byId.get(id);
    if (column && !result.includes(column)) result.push(column);
  }
  natural.forEach((column, index) => {
    if (result.includes(column)) return;
    const before = natural.slice(0, index).reverse().find((candidate) => result.includes(candidate));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, column);
  });
  return result;
}

const EMPTY_CELL: TableCellV2 = { kind: "value", value: "" };

/** A cell of the calculation with the format the appraiser gave it. */
function withCellFormat(cell: TableCellV2 | undefined, format: TableCellFormat | undefined): TableCellV2 {
  const written = cell ?? EMPTY_CELL;
  return format ? { ...written, format } : written;
}

/** A cell of the calculation with the text the appraiser gave it, if its column takes one. */
function withCellText(cell: TableCellV2 | undefined, text: string | undefined): TableCellV2 | undefined {
  return text === undefined || cell?.kind === "formula" ? cell : { ...(cell ?? EMPTY_CELL), kind: "value", value: text };
}

/** The appraiser's rows the calculation does not have: one it took as its own (by its key) is not printed twice. */
/** A figure of the calculation typed over: the appraiser's value or formula, marked, with the format of the cell. */
function typedOverCell(written: TableCellV2 | undefined, typed: TableCellV2 | undefined): TableCellV2 | undefined {
  if (!typed) return undefined;
  const { format: _format, typedOver: _typed, ...rest } = typed;
  return { ...rest, typedOver: true, ...(written?.format ? { format: written.format } : {}) } as TableCellV2;
}

/** The figure of the calculation a cell typed over gives back: the source's cell, as written. */
export function systemCellOf(table: TableV2, rowId: string, columnId: string): TableCellV2 | undefined {
  return sourceOf(table).rows.find((row) => row.id === rowId)?.cells[columnId];
}

export function ownRowsOf(source: TableV2, layout: GeneratedTableLayout): GeneratedExtraRow[] {
  const written = new Set(source.rows.map((row) => row.id));
  return (layout.extraRows ?? []).filter((row) => !written.has(generatedRowIds(source.id, 1, [adoptedRowKey(row.id)])[0]));
}

/** The rows shaded: the calculation's and those of the appraiser's own that read «calificación» (video 8.16, 24:37). */
function shadedRowsOf(shaded: string[] | undefined, rows: TableRow[], extras: GeneratedExtraRow[]): string[] | undefined {
  if (!shaded) return undefined;
  const own = new Set(extras.map((row) => row.id));
  const rating = rows.filter((row) => own.has(row.id) && Object.values(row.cells).some((cell) => cell.kind === "value" && isRatingLabel(cell.value)));
  return [...shaded, ...rating.map((row) => row.id)];
}

/** The rows of the calculation with the appraiser's in their place: each after the row it follows, in the order added. */
function withExtraRows(rows: TableRow[], extras: GeneratedExtraRow[], columnIds: string[]): TableRow[] {
  const result = [...rows];
  const added = new Set<string>();
  for (const extra of extras.slice(0, MAX_EXTRA_ROWS)) {
    const row: TableRow = { id: extra.id, cells: Object.fromEntries(columnIds.map((id) => [id, extra.cells[id] ?? EMPTY_CELL])) };
    let index = extra.after === null ? -1 : result.findIndex((candidate) => candidate.id === extra.after);
    if (extra.last || (extra.after !== null && index === -1)) {
      // After every row of the calculation, or the row it followed is no longer written: it goes last.
      result.push(row);
    } else {
      while (index + 1 < result.length && added.has(result[index + 1].id)) index += 1;
      result.splice(index + 1, 0, row);
    }
    added.add(extra.id);
  }
  return result;
}

/**
 * The zones and header groups of the double headers the appraiser left: each
 * run of columns of a group is its zone; the columns out of any group, one
 * zone per run. A column the calculation writes for the first time joins its
 * own group when the appraiser kept it.
 */
function zonesOfGroups(order: string[], groups: GeneratedHeaderGroup[], source: TableV2, known: Set<string>, title: (id: string, name: string) => string) {
  const groupOf = new Map(groups.flatMap((group) => group.columnIds.map((id) => [id, group.id] as const)));
  const kept = new Set(groups.map((group) => group.id));
  for (const group of source.schema?.headerGroups ?? []) {
    if (!kept.has(group.id)) continue;
    const zone = source.schema?.zones.find((candidate) => candidate.id === group.zoneId);
    for (const id of zone?.columnIds ?? []) if (!known.has(id) && !groupOf.has(id)) groupOf.set(id, group.id);
  }
  const zones: StructuralZone[] = [];
  const headerGroups: HeaderGroup[] = [];
  const placed = new Set<string>();
  let previousKey: string | null = null;
  for (const columnId of order) {
    const groupId = groupOf.get(columnId) ?? "";
    // A group prints its title once: a second run of its columns prints without it.
    const key: string = groupId && placed.has(groupId) && previousKey !== groupId ? `${groupId}~${zones.length}` : groupId;
    if (zones.length && key === previousKey) {
      zones.at(-1)!.columnIds.push(columnId);
      continue;
    }
    const titled = Boolean(groupId) && key === groupId;
    const zoneId = titled ? `zone-${groupId}` : `zone-${zones.length + 1}-${columnId}`;
    zones.push({ id: zoneId, kind: "fixed", columnIds: [columnId] });
    if (titled) {
      placed.add(groupId);
      const group = groups.find((candidate) => candidate.id === groupId)!;
      headerGroups.push({ id: group.id, title: title(group.id, group.title), titleEditable: true, zoneId });
    }
    previousKey = key;
  }
  return { zones, headerGroups };
}

/**
 * The table the calculation wrote with what the appraiser set: headers
 * renamed and grouped, columns hidden (kept, so the editor shows them faded
 * and the dictamen leaves them out), moved and formatted, and his columns and
 * rows in their place. Without anything set, the table as written.
 */
export function applyTableLayout(table: TableContent | TableV2, layout: GeneratedTableLayout): TableContent {
  const source = sourceOf(table);
  if (isEmptyLayout(layout)) return source as unknown as TableContent;
  const labels = layout.labels ?? {};
  const extras = (layout.extraColumns ?? []).slice(0, MAX_EXTRA_COLUMNS);
  const label = (id: string, name: string) => labels[id]?.trim() || name;

  // A column taken out is not shown nor printed; the table keeps what the calculation wrote in it.
  const removed = new Set(layout.removed ?? []);
  const ordered = orderedColumns(source, extras, layout.order).filter((column) => !removed.has(column.id));
  const columnIds = ordered.map((column) => column.id);
  const columns: TableColumn[] = ordered.map((column) => {
    if (isExtra(column)) return { id: column.id, name: column.name.trim() || "Nueva columna", ...(column.format ? { format: column.format } : {}), ...(column.checkBox ? { checkBox: true as const } : {}) };
    const format = layout.formats?.[column.id];
    return { ...column, name: label(column.id, column.name), ...(format ? { format } : {}) };
  });
  const removedRows = new Set(layout.removedRows ?? []);
  const editable = new Set(source.schema?.editableText ?? []);
  const sourceRows = source.rows.filter((row) => !removedRows.has(row.id)).map((row) => ({
    ...row,
    cells: Object.fromEntries(ordered.map((column): [string, TableCellV2] => [
      column.id,
      isExtra(column)
        ? column.cells?.[row.id] ?? { kind: "value", value: column.values[row.id] ?? "" }
        : withCellFormat(
            typedOverCell(row.cells[column.id], layout.cellValues?.[cellKey(row.id, column.id)])
              ?? withCellText(row.cells[column.id], editable.has(column.id) ? layout.cellTexts?.[cellKey(row.id, column.id)] : undefined),
            layout.cellFormats?.[cellKey(row.id, column.id)],
          ),
    ])),
  }));
  const ownRows = ownRowsOf(source, layout);
  const rows = withExtraRows(sourceRows, ownRows, columnIds);

  const schema = source.schema ?? { zones: [] };
  let zones: StructuralZone[];
  let headerGroups: HeaderGroup[] | undefined;
  if (layout.groups || layout.order) {
    // Columns moved or grouped: each run of a group's columns is a zone of its own, so no two zones share an id.
    ({ zones, headerGroups } = zonesOfGroups(columnIds, layout.groups ?? groupsOf(source), source, new Set(layout.order ?? []), label));
  } else {
    // An added column joins the zone (and so the header group) of the column it follows.
    const zoneOf = new Map(schema.zones.flatMap((zone) => zone.columnIds.map((id) => [id, zone.id] as const)));
    for (const column of ordered) {
      if (isExtra(column)) zoneOf.set(column.id, (column.after && zoneOf.get(column.after)) || "");
    }
    zones = schema.zones.length ? groupedZones(columnIds, zoneOf, schema.zones) : [];
    headerGroups = schema.headerGroups?.map((group) => ({ ...group, title: label(group.id, group.title) }));
  }
  const presentation: Record<string, ColumnPresentation> = { ...schema.columnPresentation };
  for (const [id, width] of Object.entries(layout.widths ?? {})) {
    if (width > 0) presentation[id] = { ...presentation[id], width: Math.round(width) };
  }
  const present = new Set(columnIds);
  const hiddenColumns = (layout.hidden ?? []).filter((id) => present.has(id));
  const rowIds = new Set(rows.map((row) => row.id));
  const hiddenRows = (layout.hiddenRows ?? []).filter((id) => rowIds.has(id));
  const shadedRows = shadedRowsOf(schema.shadedRows, rows, ownRows);
  const summaryBoxes = schema.summaryBoxes || layout.boxes?.own?.length ? relabeledBoxes(source, schema.summaryBoxes ?? [], layout) : undefined;
  const notes = layout.notes ? tableNotesOf(source, layout).map(({ key: _key, edited: _edited, removed: _removed, ...note }) => note) : schema.notes;
  const {
    generated: _previous, widthMode: sourceWidth, decimals: sourceDecimals, hideCaption: sourceHideCaption,
    headerGroups: _sourceGroups, hiddenColumns: _hiddenColumns, hiddenRows: _hiddenRows, columnPresentation: _presentation, notes: _notes, ...rest
  } = schema;
  const { schema: _sourceSchema, ...plainSource } = source;
  // "Formato de la tabla": what was chosen wins over the calculation's; the decimals only change how its figures print.
  const widthMode = layout.widthMode ?? sourceWidth;
  const decimals = layout.decimals ?? sourceDecimals;
  // Its title printed or not, room, indent and alignment: what was chosen over the calculation's.
  // Without a choice, a title he gave it prints where the calculation's own does not (the income's rents and deductions).
  const named = Boolean(schema.captionWhenNamed && layout.title?.trim());
  const hideCaption = layout.hideCaption ?? (named ? false : sourceHideCaption);
  const printLayout = { ...tablePrintLayout({ schema }), ...layoutPrint(layout) };
  return {
    ...source,
    title: layout.title?.trim() ? layout.title : source.title,
    columns,
    rows,
    schema: {
      ...rest,
      ...(widthMode === "content" ? { widthMode } : {}),
      ...(decimals !== undefined ? { decimals } : {}),
      ...(hideCaption ? { hideCaption } : {}),
      // Bold, alignment and decimals chosen on a selection of its cells; the figures stay the calculation's.
      ...(layout.cellStyles && Object.keys(layout.cellStyles).length ? { cellStyles: layout.cellStyles } : {}),
      ...printLayout,
      zones,
      ...(headerGroups?.length ? { headerGroups } : {}),
      ...(Object.keys(presentation).length ? { columnPresentation: presentation } : {}),
      ...(hiddenColumns.length ? { hiddenColumns } : {}),
      ...(hiddenRows.length ? { hiddenRows } : {}),
      ...(shadedRows ? { shadedRows } : {}),
      ...(summaryBoxes ? { summaryBoxes } : {}),
      ...(notes?.length ? { notes } : {}),
      generated: { source: { ...plainSource, ...(source.schema ? { schema: withoutGenerated(source.schema) } : {}) }, layout },
    },
  } as unknown as TableContent;
}

const withoutGenerated = (schema: NonNullable<TableV2["schema"]>) => {
  const { generated: _generated, ...rest } = schema;
  return rest;
};

/** The zones in the new order of the columns: a zone keeps its id; an added column out of any zone gets one of its own. */
function groupedZones(order: string[], zoneOf: Map<string, string>, zones: StructuralZone[]): StructuralZone[] {
  const byId = new Map(zones.map((zone) => [zone.id, zone]));
  const result: StructuralZone[] = [];
  for (const columnId of order) {
    const zoneId = zoneOf.get(columnId) || `zone-${columnId}`;
    const last = result.at(-1);
    if (last && last.id === zoneId) {
      last.columnIds.push(columnId);
      continue;
    }
    const zone = byId.get(zoneId);
    result.push(zone ? { ...zone, columnIds: [columnId] } : { id: zoneId, kind: "fixed", columnIds: [columnId] });
  }
  return result;
}

/* ── What the appraiser did in the editor, as a layout ─────────────── */

const sameFormat = (a: TableCellFormat | undefined, b: TableCellFormat | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** A cell worth keeping: a formula, a format of its own or something written. */
const keptCell = (cell: TableCellV2 | undefined): cell is TableCellV2 =>
  Boolean(cell && (cell.kind === "formula" || cell.format || cell.value.trim() !== ""));

/** The double headers of a table, left to right: each group with the columns under it, as shown. */
function groupsOf(table: TableV2): GeneratedHeaderGroup[] {
  const order = getDisplayColumns(table).map((column) => column.id);
  const groups = (table.schema?.headerGroups ?? []).flatMap((group) => {
    const zone = table.schema?.zones.find((candidate) => candidate.id === group.zoneId);
    const columnIds = (zone?.columnIds ?? []).filter((id) => order.includes(id));
    return columnIds.length ? [{ id: group.id, title: group.title, columnIds }] : [];
  });
  return groups.sort((a, b) => order.indexOf(a.columnIds[0]) - order.indexOf(b.columnIds[0]));
}

const sameStructure = (a: GeneratedHeaderGroup[], b: GeneratedHeaderGroup[]) =>
  JSON.stringify(a.map((group) => [group.id, group.columnIds])) === JSON.stringify(b.map((group) => [group.id, group.columnIds]));

/**
 * What the appraiser set on a table the calculation writes, read from the
 * table as he left it in the editor (`shown`), against the table as the
 * calculation wrote it (`source`). Whatever the editor did (renaming,
 * grouping, hiding, moving, adding columns and rows, formulas in them,
 * formats, widths, "Formato de la tabla") becomes the layout the next
 * calculation applies again. The cells of the calculation are never read from
 * `shown`: whatever was typed or pasted over them is dropped, and a column or
 * a row of the calculation taken out is hidden, not lost.
 */
export function layoutFromTable(source: TableV2, shown: TableV2, previous: GeneratedTableLayout = {}): GeneratedTableLayout {
  const sourceColumns = getDisplayColumns(source);
  const sourceById = new Map(sourceColumns.map((column) => [column.id, column]));
  const sourceRows = new Map(source.rows.map((row) => [row.id, row]));
  const shownColumns = getDisplayColumns(shown);
  const shownIds = new Set(shownColumns.map((column) => column.id));
  const shownRowIds = new Set(shown.rows.map((row) => row.id));
  const layout: GeneratedTableLayout = {};

  if (filled(previous.boxLabels)) layout.boxLabels = previous.boxLabels;
  if (filled(previous.boxRows)) layout.boxRows = previous.boxRows;
  if (filled(previous.boxes)) layout.boxes = previous.boxes;
  if (previous.boxFrame) layout.boxFrame = previous.boxFrame;
  if (previous.boxStyle) layout.boxStyle = previous.boxStyle;
  if (previous.notes) layout.notes = previous.notes;
  // As typed, spaces too: the title is written key by key and a space at its end is the next word's (video 8.13, 00:10:
  // «no me deja dar espacio»). The dictamen prints it trimmed.
  if (shown.title.trim() && shown.title !== source.title) layout.title = shown.title;

  const hidden = (shown.schema?.hiddenColumns ?? []).filter((id) => shownIds.has(id));
  if (hidden.length) layout.hidden = [...new Set(hidden)];
  // A column of the calculation the editor no longer has was taken out («Eliminar columna»): it stays out.
  const removed = sourceColumns.filter((column) => !shownIds.has(column.id)).map((column) => column.id);
  if (removed.length) layout.removed = removed;
  const hiddenRows = (shown.schema?.hiddenRows ?? []).filter((id) => shownRowIds.has(id));
  if (hiddenRows.length) layout.hiddenRows = [...new Set(hiddenRows)];
  // A row of the calculation the editor no longer has was taken out («Eliminar fila»): it stays out.
  const removedRows = source.rows.filter((row) => !shownRowIds.has(row.id)).map((row) => row.id);
  if (removedRows.length) layout.removedRows = removedRows;

  const labels: Record<string, string> = {};
  const formats: Record<string, TableCellFormat> = {};
  const widths: Record<string, number> = {};
  for (const column of shownColumns) {
    const written = sourceById.get(column.id);
    const width = columnWidthOf(shown, column.id);
    if (width !== undefined && width !== columnWidthOf(source, column.id)) widths[column.id] = width;
    if (!written) continue;
    if (column.name.trim() && column.name.trim() !== written.name.trim()) labels[column.id] = column.name.trim();
    if (column.format && !sameFormat(column.format, written.format)) formats[column.id] = column.format;
  }

  const order = shownColumns.map((column) => column.id);
  const extraIds = order.filter((id) => !sourceById.has(id));
  const writtenOrder = sourceColumns.filter((column) => shownIds.has(column.id)).map((column) => column.id);
  if (extraIds.length || order.join("|") !== writtenOrder.join("|")) layout.order = order;

  const shownGroups = groupsOf(shown);
  const sourceGroups = groupsOf(source);
  if (!sameStructure(shownGroups, sourceGroups)) {
    layout.groups = shownGroups;
    // With the order too, though no column moved: a column taken out of its group in place (video 8.13, 22:00) is
    // known, so it is not taken for one the calculation writes for the first time and put back under the group.
    layout.order = order;
  } else {
    for (const group of shownGroups) {
      const written = sourceGroups.find((candidate) => candidate.id === group.id);
      if (written && group.title.trim() && group.title.trim() !== written.title.trim()) labels[group.id] = group.title.trim();
    }
  }
  if (Object.keys(labels).length) layout.labels = labels;
  if (Object.keys(formats).length) layout.formats = formats;
  if (Object.keys(widths).length) layout.widths = widths;

  const extraColumns: GeneratedExtraColumn[] = extraIds.map((id) => {
    const column = shownColumns.find((candidate) => candidate.id === id)!;
    const index = order.indexOf(id);
    const values: Record<string, string> = {};
    const cells: Record<string, TableCellV2> = {};
    for (const row of shown.rows) {
      if (!sourceRows.has(row.id)) continue;
      const cell = row.cells[id];
      if (!keptCell(cell)) continue;
      if (cell.kind === "value" && !cell.format) values[row.id] = cell.value;
      else cells[row.id] = cell;
    }
    return {
      id,
      name: column.name.trim() || "Nueva columna",
      after: index > 0 ? order[index - 1] : null,
      values,
      ...(Object.keys(cells).length ? { cells } : {}),
      ...(column.format ? { format: column.format } : {}),
      ...(column.checkBox ? { checkBox: true as const } : {}),
    };
  });
  if (extraColumns.length) layout.extraColumns = extraColumns;

  const extraRows: GeneratedExtraRow[] = [];
  let after: string | null = null;
  const lastWritten = shown.rows.findLastIndex((row) => sourceRows.has(row.id));
  shown.rows.forEach((row, index) => {
    if (sourceRows.has(row.id)) {
      after = row.id;
      return;
    }
    const cells: Record<string, TableCellV2> = {};
    for (const id of order) {
      const cell = row.cells[id];
      if (keptCell(cell)) cells[id] = cell;
    }
    extraRows.push({ id: row.id, after, ...(lastWritten !== -1 && index > lastWritten ? { last: true } : {}), cells });
  });
  if (extraRows.length) layout.extraRows = extraRows;

  const cellTexts: Record<string, string> = {};
  const editable = new Set(source.schema?.editableText ?? []);
  const cellFormats: Record<string, TableCellFormat> = {};
  for (const row of shown.rows) {
    const written = sourceRows.get(row.id);
    if (!written) continue;
    for (const column of shownColumns) {
      if (!sourceById.has(column.id)) continue;
      const cell = row.cells[column.id];
      const format = cell?.format;
      if (format && !sameFormat(format, written.cells[column.id]?.format)) cellFormats[cellKey(row.id, column.id)] = format;
      const own = written.cells[column.id];
      if (editable.has(column.id) && cell?.kind === "value" && own?.kind === "value" && cell.value !== own.value) cellTexts[cellKey(row.id, column.id)] = cell.value;
    }
  }
  if (Object.keys(cellFormats).length) layout.cellFormats = cellFormats;
  if (Object.keys(cellTexts).length) layout.cellTexts = cellTexts;
  // The figures of the calculation typed over: only what the editor marked as his, never a figure read back.
  const cellValues: Record<string, TableCellV2> = {};
  for (const row of shown.rows) {
    if (!sourceRows.has(row.id)) continue;
    for (const column of shownColumns) {
      const cell = row.cells[column.id];
      if (!sourceById.has(column.id) || !cell?.typedOver) continue;
      const { format: _format, ...typed } = cell;
      cellValues[cellKey(row.id, column.id)] = typed as TableCellV2;
    }
  }
  if (Object.keys(cellValues).length) layout.cellValues = cellValues;
  // Bold, italic, underline, alignment and decimals chosen on a selection of cells (video 5.7).
  if (shown.schema?.cellStyles && Object.keys(shown.schema.cellStyles).length) layout.cellStyles = shown.schema.cellStyles;

  // "Formato de la tabla", over what the calculation set.
  const widthOf = (table: TableV2): TableWidthMode => (table.schema?.widthMode === "content" ? "content" : "page");
  if (widthOf(shown) !== widthOf(source)) layout.widthMode = widthOf(shown);
  const decimals = shown.schema?.decimals;
  if (decimals !== undefined && decimals !== source.schema?.decimals) layout.decimals = decimals;
  // Once chosen, kept as chosen: the table the dictamen prints may be written with another default than the one
  // the editor shows (the income approach's rents and deductions), so «Mostrar el título» always says what prints.
  const captionHidden = shown.schema?.hideCaption === true;
  // Where a title of his own prints by itself, only what he clicks is a choice (editGeneratedTable): renaming it is not.
  if (previous.hideCaption !== undefined || (!source.schema?.captionWhenNamed && captionHidden !== (source.schema?.hideCaption === true))) layout.hideCaption = captionHidden;
  const print = tablePrintLayout(shown);
  const writtenPrint = tablePrintLayout(source);
  for (const key of Object.keys(print) as Array<keyof TablePrintLayout>) {
    if (print[key] !== undefined && print[key] !== writtenPrint[key]) Object.assign(layout, { [key]: print[key] });
  }
  return layout;
}

/**
 * An edit of the editor (`edit`) on a table the calculation writes: the
 * calculation's cells stay as it wrote them and everything else the edit did
 * becomes the table's layout, so the next calculation keeps it.
 */
export function editGeneratedTable(table: TableContent, edit: (table: TableContent) => TableContent): TableContent {
  const source = sourceOf(table);
  const edited = ensureTableV2(edit(table));
  const layout = layoutFromTable(source, edited, layoutOf(table));
  // «Mostrar el título en el dictamen» clicked: what was chosen is kept, whatever the calculation's default (video 8.14, 20:44).
  const hidden = edited.schema?.hideCaption === true;
  if (hidden !== (ensureTableV2(table).schema?.hideCaption === true)) layout.hideCaption = hidden;
  return applyTableLayout(source, layout);
}

/* ── The layout when the calculation's columns move ───────────────── */

/**
 * Where each column of the calculation went when it writes the table again:
 * the calculation names some columns by their place (a market's factors,
 * its FRe and its homologated value are col-5, col-6…), so a factor added
 * or taken out moves the ones after it to other ids. A column is followed by
 * what the calculation calls it: the same id with the same name is the same
 * column; one whose id changed is found by its name among the new ones; a
 * renamed one (a factor renamed in its panel) keeps its id. A column the
 * calculation no longer writes maps to an id no column has, so nothing set
 * on it lands on the column that took its place. Null when nothing moved.
 */
export function movedColumns(before: Pick<TableV2, "columns">, after: Pick<TableV2, "columns">): Map<string, string> | null {
  const name = (column: TableColumn) => column.name.trim().toLowerCase();
  const next = new Map(after.columns.map((column) => [column.id, column]));
  const moved = new Map<string, string>();
  const claimed = new Set<string>();
  for (const column of before.columns) {
    const same = next.get(column.id);
    if (same && name(same) === name(column)) {
      moved.set(column.id, column.id);
      claimed.add(column.id);
    }
  }
  for (const column of before.columns) {
    if (moved.has(column.id)) continue;
    const found = after.columns.find((candidate) => !claimed.has(candidate.id) && name(candidate) === name(column));
    if (!found) continue;
    moved.set(column.id, found.id);
    claimed.add(found.id);
  }
  for (const column of before.columns) {
    if (moved.has(column.id)) continue;
    const stays = next.has(column.id) && !claimed.has(column.id);
    moved.set(column.id, stays ? column.id : `${column.id}~sin-columna`);
    if (stays) claimed.add(column.id);
  }
  return [...moved].some(([from, to]) => from !== to) ? moved : null;
}

/** A formula of the appraiser's with its references to the calculation's columns where they went. */
export function expressionOnColumns(expression: FormulaExpression, to: (columnId: string) => string): FormulaExpression {
  const corner = <T extends { columnId: string }>(cell: T): T => ({ ...cell, columnId: to(cell.columnId) });
  switch (expression.type) {
    case "operand": {
      const operand = expression.operand;
      if (operand.type === "cell" && !operand.tableId) return { type: "operand", operand: corner(operand) };
      if (operand.type === "column") return { type: "operand", operand: corner(operand) };
      if (operand.type === "range") return { type: "operand", operand: { ...operand, cells: operand.cells.map(corner) } };
      if (operand.type === "span" && !operand.tableId) return { type: "operand", operand: { ...operand, from: corner(operand.from), to: corner(operand.to) } };
      return expression;
    }
    case "binary":
    case "compare":
      return { ...expression, left: expressionOnColumns(expression.left, to), right: expressionOnColumns(expression.right, to) };
    case "function":
      return { ...expression, args: expression.args.map((arg) => expressionOnColumns(arg, to)) };
    default:
      return expression;
  }
}

/**
 * The layout the appraiser gave the table written as `before`, for the same
 * table written as `after` (video 8.13, 20:46: a factor added and the
 * headers «factor resultante» and the value swapped, the «valor unitario
 * resultante» lost): everything set on a column (its name, place, group,
 * width, format, hidden or taken out, the cells and formulas of the rows and
 * columns of his own that read it) follows the column, not its old id.
 */
export function carriedLayout(layout: GeneratedTableLayout, before: Pick<TableV2, "columns">, after: Pick<TableV2, "columns">): GeneratedTableLayout {
  const moved = movedColumns(before, after);
  if (!moved || isEmptyLayout(layout)) return layout;
  const to = (id: string) => moved.get(id) ?? id;
  const keys = <T,>(record: Record<string, T> | undefined, key: (id: string) => string = to) =>
    record ? Object.fromEntries(Object.entries(record).map(([id, value]) => [key(id), value])) : undefined;
  // "rowId:columnId" (a cell) or "header:columnId"; the title's key has no column.
  const cellKeyTo = (cell: string) => {
    const split = cell.lastIndexOf(":");
    return split === -1 ? cell : `${cell.slice(0, split)}:${to(cell.slice(split + 1))}`;
  };
  const cell = (written: TableCellV2): TableCellV2 =>
    written.kind === "formula" ? { ...written, formula: { ...written.formula, expression: expressionOnColumns(written.formula.expression, to) } } : written;
  const cells = (record: Record<string, TableCellV2>) => Object.fromEntries(Object.entries(record).map(([id, value]) => [id, cell(value)]));
  const next: GeneratedTableLayout = { ...layout };
  const set = <K extends keyof GeneratedTableLayout>(key: K, value: GeneratedTableLayout[K] | undefined) => {
    if (value === undefined) delete next[key];
    else next[key] = value;
  };
  set("hidden", layout.hidden?.map(to));
  set("removed", layout.removed?.map(to));
  set("order", layout.order?.map(to));
  set("labels", keys(layout.labels));
  set("formats", keys(layout.formats));
  set("widths", keys(layout.widths));
  set("cellFormats", keys(layout.cellFormats, cellKeyTo));
  set("cellTexts", keys(layout.cellTexts, cellKeyTo));
  set("cellValues", layout.cellValues ? cells(keys(layout.cellValues, cellKeyTo) ?? {}) : undefined);
  set("cellStyles", keys(layout.cellStyles, cellKeyTo));
  set("groups", layout.groups?.map((group) => ({ ...group, columnIds: group.columnIds.map(to) })));
  set("extraColumns", layout.extraColumns?.map((column) => ({
    ...column,
    after: column.after === null ? null : to(column.after),
    ...(column.cells ? { cells: cells(column.cells) } : {}),
  })));
  set("extraRows", layout.extraRows?.map((row) => ({ ...row, cells: cells(keys(row.cells) ?? {}) })));
  return next;
}

/** Every table of the blocks, by id in lower case (saved ids come back in lower case). */
function tablesById(blocks: Block[]) {
  const tables = new Map<string, TableContent>();
  for (const block of blocks) {
    for (const table of [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]) tables.set(table.id.toLowerCase(), table);
  }
  return tables;
}

/** Every concept of the blocks the appraiser renamed, by id in lower case. */
function renamedConcepts(blocks: Block[]) {
  const renamed = new Map<string, string>();
  for (const block of blocks) {
    for (const concept of [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]) {
      if (concept.generatedLabel !== undefined && concept.label.trim()) renamed.set(concept.id.toLowerCase(), concept.label);
    }
  }
  return renamed;
}

/** The blank lines, «Formato de celda» and «Alineación» the appraiser set on each concept of the blocks, by id in lower case. */
function conceptSpacing(blocks: Block[]) {
  const spacing = new Map<string, Pick<Concept, "spacingBefore" | "spacingAfter" | "cellStyle" | "cellFit" | "align">>();
  for (const block of blocks) {
    for (const concept of [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]) {
      if (concept.spacingBefore || concept.spacingAfter || concept.cellStyle || concept.align) {
        spacing.set(concept.id.toLowerCase(), {
          spacingBefore: concept.spacingBefore,
          spacingAfter: concept.spacingAfter,
          ...(concept.cellStyle ? { cellStyle: concept.cellStyle } : {}),
          ...(concept.cellFit ? { cellFit: concept.cellFit } : {}),
          ...(concept.align ? { align: concept.align } : {}),
        });
      }
    }
  }
  return spacing;
}

/** The concepts printed as labels ("Renglón"), with the style of their row, by concept id in lower case. */
function conceptRowStyles(blocks: Block[]) {
  const styles = new Map<string, ContentRowTagStyle>();
  for (const container of blocks.flatMap((block): Array<Block | Apartado> => [block, ...block.apartados])) {
    if (!container.contentLayout) continue;
    for (const row of resolveContentLayout(container).rows) {
      if (!row.tagStyle) continue;
      for (const column of row.columns) {
        for (const item of column.items) if (item.type === "concept") styles.set(item.id.toLowerCase(), row.tagStyle);
      }
    }
  }
  return styles;
}

/** The container with the rows of the concepts the appraiser printed as labels in that style again. */
function withRowStyles<T extends Block | Apartado>(container: T, styles: Map<string, ContentRowTagStyle>): T {
  if (!styles.size) return container;
  const layout = resolveContentLayout(container);
  const styled = layout.rows.reduce((next, row) => {
    const concept = row.columns.flatMap((column) => column.items).find((item) => item.type === "concept" && styles.has(item.id.toLowerCase()));
    return concept ? setContentRowTagStyle(next, row.id, styles.get(concept.id.toLowerCase())) : next;
  }, layout);
  return styled === layout ? container : { ...container, contentLayout: styled };
}

/**
 * A box the calculation writes under another table now keeps what the
 * appraiser set on it: the physical value closes the last table of the cost
 * approach, which is another one once there are installations or indirects.
 */
function followClosingBoxes(layouts: Map<string, { layout: GeneratedTableLayout; source: TableV2 }>, before: Map<string, TableContent>, after: Map<string, TableContent>) {
  const boxesOf = (tables: Map<string, TableContent>, id: string) => {
    const table = tables.get(id);
    return new Set((table ? sourceOf(table).schema?.summaryBoxes ?? [] : []).map((box) => box.id));
  };
  for (const [from, { layout, source }] of [...layouts]) {
    const now = boxesOf(after, from);
    const gone = [...boxesOf(before, from)].filter((box) => !now.has(box) && box !== "valor");
    for (const box of gone) {
      const to = [...after.keys()].find((id) => id !== from && boxesOf(after, id).has(box) && !boxesOf(before, id).has(box));
      const target = to ? after.get(to) : undefined;
      if (!to || !target) continue;
      const ofBox = <T,>(record: Record<string, T> | undefined) => Object.entries(record ?? {}).filter(([key]) => key === box || key.startsWith(`${box}.`));
      const others = <T,>(record: Record<string, T> | undefined) => Object.fromEntries(Object.entries(record ?? {}).filter(([key]) => !(key === box || key.startsWith(`${box}.`))));
      const styles = ofBox(layout.boxes?.styles);
      const kept = layouts.get(to) ?? { layout: {}, source: sourceOf(before.get(to) ?? target) };
      const moved: GeneratedTableLayout = {
        ...kept.layout,
        boxLabels: { ...kept.layout.boxLabels, ...Object.fromEntries(ofBox(layout.boxLabels)) },
        boxRows: { ...kept.layout.boxRows, ...Object.fromEntries(ofBox(layout.boxRows)) },
        ...(styles.length ? { boxes: { ...kept.layout.boxes, styles: { ...kept.layout.boxes?.styles, ...Object.fromEntries(styles) } } } : {}),
      };
      layouts.set(to, { layout: moved, source: kept.source });
      layouts.set(from, {
        layout: {
          ...layout,
          boxLabels: others(layout.boxLabels),
          boxRows: others(layout.boxRows),
          ...(layout.boxes ? { boxes: { ...layout.boxes, styles: others(layout.boxes.styles) } } : {}),
        },
        source,
      });
    }
  }
}

/**
 * The blocks the calculation just wrote, with what the appraiser set on the
 * blocks they replace: the columns and box labels of the same tables, and the
 * labels, the spacing and the row style ("Renglón") of the same concepts.
 */
export function withTableLayouts(blocks: Block[], previous: Block[]): Block[] {
  const layouts = new Map([...tablesById(previous)].flatMap(([id, table]) => {
    const layout = layoutOf(table);
    return isEmptyLayout(layout) ? [] : [[id, { layout, source: sourceOf(table) }] as const];
  }));
  const labels = renamedConcepts(previous);
  const spacing = conceptSpacing(previous);
  const rowStyles = conceptRowStyles(previous);
  if (!layouts.size && !labels.size && !spacing.size && !rowStyles.size) return blocks;
  followClosingBoxes(layouts, tablesById(previous), tablesById(blocks));
  const apply = (tables: TableContent[]) => tables.map((table) => {
    const kept = layouts.get(table.id.toLowerCase());
    return kept ? applyTableLayout(table, carriedLayout(kept.layout, kept.source, sourceOf(table))) : table;
  });
  const relabel = (concepts: Concept[]) => concepts.map((concept) => {
    const label = labels.get(concept.id.toLowerCase());
    const kept = spacing.get(concept.id.toLowerCase());
    const named = label === undefined ? concept : withConceptLabel(concept, label);
    return kept ? { ...named, ...kept } : named;
  });
  return blocks.map((block) => withRowStyles({
    ...block,
    concepts: relabel(block.concepts),
    tables: apply(block.tables),
    apartados: block.apartados.map((apartado) => withRowStyles({ ...apartado, concepts: relabel(apartado.concepts), tables: apply(apartado.tables) }, rowStyles)),
  }, rowStyles));
}

/**
 * A concept the calculation writes, with the label the appraiser gave it
 * ("Valor por capitalización de rentas" as "Valor por ingresos"): the
 * calculation's own stays in `generatedLabel`, so an empty name gives it back
 * and the next calculation can write it again.
 */
export function withConceptLabel(concept: Concept, name: string): Concept {
  const { generatedLabel, ...rest } = concept;
  const original = generatedLabel ?? concept.label;
  const label = name.trim();
  return !label || label === original ? { ...rest, label: original } : { ...rest, label, generatedLabel: original };
}

/* ── Changes the editor makes ─────────────────────────────────────── */

/** A column of the calculation shown or hidden. */
export function withColumnHidden(layout: GeneratedTableLayout, columnId: string, hidden: boolean): GeneratedTableLayout {
  const current = new Set(layout.hidden ?? []);
  if (hidden) current.add(columnId);
  else current.delete(columnId);
  return { ...layout, hidden: [...current] };
}

/** A header (of a column or a header group) renamed; an empty name gives back the calculation's. */
export function withHeaderLabel(layout: GeneratedTableLayout, id: string, name: string): GeneratedTableLayout {
  const { [id]: _previous, ...labels } = layout.labels ?? {};
  return { ...layout, labels: name.trim() ? { ...labels, [id]: name.trim() } : labels };
}

/** One more column of the appraiser's, after `after` (null: at the end); none past the limit. */
export function withExtraColumn(layout: GeneratedTableLayout, name: string, after: string | null): GeneratedTableLayout {
  const extras = layout.extraColumns ?? [];
  if (extras.length >= MAX_EXTRA_COLUMNS) return layout;
  const used = new Set(extras.map((column) => column.id));
  let index = extras.length + 1;
  while (used.has(`extra-${index}`)) index += 1;
  return { ...layout, extraColumns: [...extras, { id: `extra-${index}`, name: name.trim() || "Nueva columna", after, values: {} }] };
}

/** A column of the appraiser's changed: its name, where it goes or the text of a row. */
export function withExtraColumnChange(
  layout: GeneratedTableLayout,
  columnId: string,
  change: { name?: string; after?: string | null; value?: { rowId: string; text: string } },
): GeneratedTableLayout {
  return {
    ...layout,
    extraColumns: (layout.extraColumns ?? []).map((column) => {
      if (column.id !== columnId) return column;
      const values = { ...column.values };
      if (change.value) {
        if (change.value.text.trim()) values[change.value.rowId] = change.value.text.trim();
        else delete values[change.value.rowId];
      }
      return {
        ...column,
        ...(change.name !== undefined ? { name: change.name.trim() || column.name } : {}),
        ...(change.after !== undefined ? { after: change.after } : {}),
        values,
      };
    }),
  };
}

/** A label of a box renamed (`summaryRowKey` or `summaryCaptionKey`); an empty name gives back the calculation's. */
export function withBoxLabel(layout: GeneratedTableLayout, key: string, name: string): GeneratedTableLayout {
  const { [key]: _previous, ...labels } = layout.boxLabels ?? {};
  return { ...layout, boxLabels: name.trim() ? { ...labels, [key]: name.trim() } : labels };
}

/**
 * "Formato de la tabla" of a table the calculation writes: its width, the
 * decimals its figures print with, whether its title prints, the room before
 * and after it, its indent and alignment. Kept with the rest of the layout, so
 * the next calculation keeps it; `null` gives back the calculation's.
 */
export function withTableFormat(
  layout: GeneratedTableLayout,
  format: { widthMode?: TableWidthMode | null; decimals?: number | null; hideCaption?: boolean | null; print?: TablePrintLayoutPatch },
): GeneratedTableLayout {
  const {
    spacingBefore: _before, spacingAfter: _after, indent: _indent, align: _align,
    headerHeight: _headerHeight, rowHeight: _rowHeight, frame: _frame, rules: _rules, frameHeader: _frameHeader, startOnNewPage: _startOnNewPage, ...rest
  } = layout;
  const next: GeneratedTableLayout = { ...rest, ...mergeTablePrintLayout(layoutPrint(layout), format.print ?? {}) };
  if (format.hideCaption !== undefined) {
    if (format.hideCaption === null) delete next.hideCaption;
    else next.hideCaption = format.hideCaption;
  }
  if (format.widthMode !== undefined) {
    if (format.widthMode === null) delete next.widthMode;
    else next.widthMode = format.widthMode;
  }
  if (format.decimals !== undefined) {
    if (format.decimals === null || !Number.isInteger(format.decimals)) delete next.decimals;
    else next.decimals = Math.max(0, Math.min(TABLE_DECIMALS_MAX, format.decimals));
  }
  return next;
}

/** The style of the cells, headers and title chosen on a selection of the table's cells; undefined takes them all out. */
export function withCellStyles(layout: GeneratedTableLayout, cellStyles: GeneratedTableLayout["cellStyles"]): GeneratedTableLayout {
  const { cellStyles: _previous, ...rest } = layout;
  return cellStyles && Object.keys(cellStyles).length ? { ...rest, cellStyles } : rest;
}

/** A column of the calculation taken out put back, where the calculation writes it. */
export function withColumnRestored(layout: GeneratedTableLayout, columnId: string): GeneratedTableLayout {
  const removed = (layout.removed ?? []).filter((id) => id !== columnId);
  const { removed: _previous, ...rest } = layout;
  return removed.length ? { ...rest, removed } : rest;
}

/** A row of the calculation taken out put back, where the calculation writes it. */
export function withRowRestored(layout: GeneratedTableLayout, rowId: string): GeneratedTableLayout {
  const removedRows = (layout.removedRows ?? []).filter((id) => id !== rowId);
  const { removedRows: _previous, ...rest } = layout;
  return removedRows.length ? { ...rest, removedRows } : rest;
}

/* ── Notes of the table ───────────────────────────────────────────── */

/** What names a note of the calculation: where it prints and its text, as the calculation writes it. */
export const noteKey = (note: Pick<TableNote, "position" | "label" | "text">) => `${note.position}|${note.label ?? ""}|${note.text}`;
/** What a note's key says but its place. */
const noteContent = (key: string) => key.slice(key.indexOf("|") + 1);

/**
 * The notes of a table the calculation writes as they print: the
 * appraiser's list (his own notes, the calculation's with his text, in his
 * order, without the ones he took out) and, after the last one of its place,
 * each note the calculation writes that the list does not know yet.
 */
export function tableNotesOf(source: TableV2, layout: GeneratedTableLayout): GeneratedTableNote[] {
  const written = (source.schema?.notes ?? []).map((note) => ({ ...note, key: noteKey(note) }));
  if (!layout.notes) return written;
  const byKey = new Map(written.map((note) => [note.key, note]));
  // The same note the calculation now writes in another place (its notes go «Justo debajo» since video 9.17, 07:18).
  const byContent = new Map(written.map((note) => [noteContent(note.key), note]));
  const known = new Set<string>();
  const result: GeneratedTableNote[] = [];
  for (const note of layout.notes) {
    if (!note.key) {
      result.push(note);
      continue;
    }
    const current = byKey.get(note.key) ?? byContent.get(noteContent(note.key));
    if (current) known.add(current.key);
    // A note the calculation no longer writes goes with it; one taken out stays out.
    if (!current || note.removed) continue;
    result.push(note.edited ? { ...note, key: note.key } : current);
  }
  for (const note of written) {
    if (known.has(note.key)) continue;
    const after = result.findLastIndex((item) => item.position === note.position);
    result.splice(after === -1 ? result.length : after + 1, 0, note);
  }
  return result;
}

/**
 * The layout with the notes as the appraiser left them: `notes` is the list
 * as shown (each of the calculation's with its key); those of the
 * calculation missing from it are kept as taken out.
 */
export function withTableNotes(layout: GeneratedTableLayout, source: TableV2, notes: GeneratedTableNote[]): GeneratedTableLayout {
  const written = new Map((source.schema?.notes ?? []).map((note) => [noteKey(note), note]));
  const kept = new Set(notes.flatMap((note) => (note.key ? [note.key] : [])));
  const list: GeneratedTableNote[] = notes.map((note) => {
    if (!note.key) return note;
    const original = written.get(note.key);
    const same = original && original.text === note.text && (original.label ?? "") === (note.label ?? "") && original.position === note.position && Boolean(original.small) === Boolean(note.small);
    return same ? { key: note.key, position: note.position, text: note.text } : { ...note, edited: true };
  });
  const removed = [...written.entries()].filter(([key]) => !kept.has(key)).map(([key, note]): GeneratedTableNote => ({ key, position: note.position, text: note.text, removed: true }));
  return { ...layout, notes: [...list, ...removed] };
}

/** A column of the appraiser's taken out, with what was written in it. */
export function withoutExtraColumn(layout: GeneratedTableLayout, columnId: string): GeneratedTableLayout {
  return { ...layout, extraColumns: (layout.extraColumns ?? []).filter((column) => column.id !== columnId) };
}
