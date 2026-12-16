/**
 * «Recuadros de valores» (videos 9.2 and 9.3 of 1 Dec 2026; named so in video 10.2):
 * the boxes over and under a table, all of them one same thing whatever wrote
 * them — the calculation (subtotals, statistics, the concluded value), the
 * rows of a closing table of the income approach, or the appraiser.
 *
 * What the calculation writes (`summaryBoxes`, the rows of the table) stays
 * as it writes it; what the appraiser arranged (order, places, names, own
 * rows and boxes, formats) is applied over it every time it is read, so a
 * valuation saved before all this reads with nothing lost and nothing to
 * migrate. The editor and the dictamen (print rules, entry 3) read the same
 * arrangement from here.
 *
 * Pure TypeScript — no React, no side effects.
 */
import {
  printableColumns,
  type BoxArrangement,
  type BoxGroupLook,
  type BoxLine,
  type BoxLook,
  type BoxOwnRow,
  type BoxRowStyle,
  type BoxShade,
  type BoxTextSize,
  type BoxValueFormat,
  type FormulaExpression,
  type GeneratedBoxRows,
  type GeneratedTableLayout,
  type TableBoxStyle,
  type TableBoxes,
  type TableCellV2,
  type TableSummaryBox,
  type TableSummaryRow,
  type TableFrame,
  type TableV2,
} from "../services/table";
import { cellStyleKey, tableCellStyle } from "../services/table-cell-style";

/** Rows of his own the appraiser may add to one box. */
export const MAX_EXTRA_BOX_ROWS = 20;
/** Boxes of his own the appraiser may add to one table. */
export const MAX_OWN_BOXES = 12;
/** Boxes in one line (video 9.2, 25:08: «permitimos hasta tres datos por fila»). */
export const MAX_BOXES_PER_LINE = 3;

type Align = NonNullable<TableSummaryBox["align"]>;
type Position = TableSummaryBox["position"];

/** The key of a row of a box in `boxLabels`: its id, or its place in the box. */
export const summaryRowKey = (box: Pick<TableSummaryBox, "id">, row: Pick<TableSummaryRow, "id">, index: number) => `${box.id}.${row.id ?? index}`;

/** The key of a box's caption in `boxLabels`. */
export const summaryCaptionKey = (box: Pick<TableSummaryBox, "id">) => `${box.id}.caption`;

/** The box the rows of a closing table print in. */
export const TABLE_ROWS_BOX = "filas";

/** The box a row was born in, and its id there: own rows are kept there whatever box shows them. */
export function splitRowKey(key: string): { box: string; row: string } {
  const at = key.indexOf(".");
  return at === -1 ? { box: key, row: "" } : { box: key.slice(0, at), row: key.slice(at + 1) };
}

/* ── Tables that print as boxes ────────────────────────────────────── */

/**
 * The closing tables of the income approach, boxes since video 9.3 (28:40):
 * by id, so the ones saved before read as boxes too.
 */
const BOXED_TABLE_IDS = /^motor-ingresos-tabla-(tasa-utilizar|resultado|tasa-anualidad)$/;

/**
 * Whether a table prints (and is edited) as a box: one of the closing tables,
 * with its label and its figure and nothing else. One the appraiser gave more
 * columns, a double header or hid a column of stays the table he made of it.
 */
export function isBoxedTable(table: Pick<TableV2, "id" | "columns" | "schema">): boolean {
  if (!BOXED_TABLE_IDS.test(table.id.toLowerCase())) return false;
  return table.columns.length === 2 && !table.schema?.hiddenColumns?.length && !table.schema?.headerGroups?.length;
}

/** How thick the frame of a table's boxes is when the appraiser chose it (none too, video 9.10); otherwise the 1.5 px they always had. */
export const BOX_FRAME_PX: Record<NonNullable<TableBoxes["boxFrame"]>, number> = { none: 0, thin: 1, medium: 2, thick: 3 };

/**
 * What was chosen for the boxes over the table, or under it, alone (video of
 * 15 Dec 2026: «pongo marco a un grupo y se me cambia igual a este; deberían
 * de ser independientes»). Before, one frame, one width and one relief for
 * every box of the table, which a valuation saved then still reads.
 */
const groupLookOf = (table: TableV2, position: Position | undefined): BoxGroupLook => (position ? boxLayoutOf(table).boxes?.groups?.[position] ?? {} : {});

/** The frame of the boxes of a group (`position`), or of every box of the table as it was saved before each group had its own. */
export function boxFrameOf(table: TableV2, position?: Position): NonNullable<TableBoxes["boxFrame"]> | null {
  const own = groupLookOf(table, position).frame;
  if (own === "auto") return null;
  const frame = own ?? boxLayoutOf(table).boxFrame;
  return frame === "none" || frame === "thin" || frame === "medium" || frame === "thick" ? frame : null;
}

/** Width and relief of the boxes of a group (video 9.11), read safely; without `position`, the table's of before. */
export function boxStyleOf(table: TableV2, position?: Position): TableBoxStyle {
  const group = groupLookOf(table, position);
  const style = boxLayoutOf(table).boxStyle;
  const fit = typeof group.fit === "boolean" ? group.fit : style?.fit === true;
  const relief = group.relief ?? style?.relief;
  return {
    ...(fit ? { fit: true } : {}),
    ...(relief === "shadow" || relief === "tone" ? { relief } : {}),
  };
}

/** The frame, the width or the relief of one group of boxes; the other group keeps what it shows. */
export function withBoxGroupLook<L extends TableBoxes>(layout: L, position: Position, patch: BoxGroupLook): L {
  return withArrangement(layout, (boxes) => ({ ...boxes, groups: { ...boxes.groups, [position]: { ...boxes.groups?.[position], ...patch } } }));
}

/** The boxes with their width and relief changed; what is left empty is taken off. */
export function withBoxStyle<L extends TableBoxes>(layout: L, patch: { fit?: boolean | null; relief?: TableBoxStyle["relief"] | null }): L {
  const { boxStyle: current, ...rest } = layout;
  const fit = patch.fit === undefined ? current?.fit : patch.fit ?? undefined;
  const relief = patch.relief === undefined ? current?.relief : patch.relief ?? undefined;
  const style: TableBoxStyle = { ...(fit ? { fit: true } : {}), ...(relief ? { relief } : {}) };
  return (Object.keys(style).length ? { ...rest, boxStyle: style } : rest) as L;
}

/** The boxes with the thickness of their frame chosen; null gives back the one of always. */
export function withBoxFrame<L extends TableBoxes>(layout: L, frame: TableBoxes["boxFrame"] | null): L {
  const { boxFrame: _frame, ...rest } = layout;
  return (frame ? { ...rest, boxFrame: frame } : rest) as L;
}

const FRAMES: readonly TableFrame[] = ["none", "thin", "medium", "thick"];
const ALIGNS: readonly Align[] = ["start", "center", "end"];

/** What was chosen for one box, read safely: an unknown value is as if nothing was chosen. */
export function boxLookOf(look: BoxLook | undefined): BoxLook {
  return {
    ...(look?.frame && FRAMES.includes(look.frame) ? { frame: look.frame } : {}),
    ...(typeof look?.fit === "boolean" ? { fit: look.fit } : {}),
    ...(look?.align && ALIGNS.includes(look.align) ? { align: look.align } : {}),
    ...(look?.text && ALIGNS.includes(look.text) ? { text: look.text } : {}),
  };
}

/** The frame a box prints with: its own, or the one chosen for the boxes of its group; null, the one of always. */
export const boxFrameFor = (table: TableV2, box: Pick<BoxView, "look">, position?: Position): TableFrame | null => box.look.frame ?? boxFrameOf(table, position);

/** Where a box sits in its line and whether it is as wide as what it holds. */
export type BoxPlace = { align: Align; fit: boolean; margin: "left" | "right" | "both" | null };

/**
 * How the boxes of a line sit, in the editor and in the dictamen alike (video
 * 10.2, 10:07: «si quiero un dato a la izquierda y un dato a la derecha,
 * ajustado al contenido, debería dejarme»). Alone in its line a box is as wide
 * as what it holds, where the line says. Sharing it, each one fits what it
 * holds when chosen for it (or for all the boxes of the table) and sits where
 * chosen; one that was not placed sits by its order: the first at the left,
 * the last at the right and one between them in the middle, as the boxes of
 * the despacho's Excel. `positional` false keeps the boxes packed to the left,
 * as a dictamen concluded before printed them (print rules, entry 7). A line
 * put on a side keeps the boxes not placed on it; the line sits there
 * (`justify-*` of its container). `margin`: the automatic margin that places
 * it in a flex line. `ownLeft` (print rules, entry 12): a box placed at the
 * left of a line put in the centre or at the right goes there; before, it
 * stayed packed with the others («Alineación izquierda no hizo nada», video
 * of 15 Dec 2026).
 */
export function placeBoxes(line: Pick<BoxLineView, "align" | "boxes">, tableFit: boolean, positional = true, ownLeft = true): BoxPlace[] {
  if (line.boxes.length === 1) return [{ align: line.align, fit: true, margin: line.align === "center" ? "both" : line.align === "end" ? "left" : null }];
  const last = line.boxes.length - 1;
  // A line put on a side (center or right) keeps the boxes not placed together on it, and the line itself sits there
  // (video 10.2, 03:40: «lo quiero cargados a la derecha y me los pone en el centro»).
  const sided = positional && line.align !== "start";
  const places = line.boxes.map((box, index) => {
    const fit = box.look.fit ?? tableFit;
    const byOrder: Align = !positional ? "start" : sided ? line.align : index === 0 ? "start" : index === last ? "end" : "center";
    return { align: box.look.align ?? byOrder, fit, own: box.look.align !== undefined };
  });
  return places.map(({ own, ...place }, index) => {
    // A box that stretches to share the line takes the room itself, and one of a line on a side goes with the line: no margin moves it.
    if (!place.fit || (sided && !own)) return { ...place, margin: null };
    const before = places[index - 1];
    const next = places[index + 1];
    if (place.align === "center") return { ...place, margin: "both" };
    // At the left of a line put on another side: it leaves the others there, unless the next one comes to the left with it.
    if (place.align === "start" && sided && ownLeft) return { ...place, margin: next?.own && next.fit && next.align === "start" ? null : "right" };
    // The first of the boxes to the right pushes them all there; a box at the left after one in the middle starts after it.
    if (place.align === "end") return { ...place, margin: before?.align === "end" ? null : "left" };
    return { ...place, margin: null };
  });
}

/** One box with its own frame, width or place chosen; null gives back the table's. */
export function withBoxLook<L extends TableBoxes>(layout: L, boxId: string, patch: { frame?: TableFrame | null; fit?: boolean | null; align?: Align | null; text?: Align | null }): L {
  return withArrangement(layout, (boxes) => {
    const current = boxLookOf(boxes.looks?.[boxId]);
    const next: BoxLook = { ...current };
    for (const key of ["frame", "fit", "align", "text"] as const) {
      if (patch[key] === undefined) continue;
      if (patch[key] === null) delete next[key];
      else (next as Record<string, unknown>)[key] = patch[key];
    }
    const { [boxId]: _previous, ...others } = boxes.looks ?? {};
    const looks = Object.keys(boxLookOf(next)).length ? { ...others, [boxId]: boxLookOf(next) } : others;
    const { looks: _looks, ...rest } = boxes;
    return Object.keys(looks).length ? { ...rest, looks } : rest;
  });
}

/** Every box over the table, or under it, shown or left out of the dictamen at once (video 10.3, 10:16: «falta el ojito… para cada recuadro de valor»). */
export function withBoxGroupHidden<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, position: Position, hidden: boolean): L {
  const ids = arranged.lines.filter((line) => line.position === position).flatMap((line) => line.boxes.map((box) => box.id));
  return ids.reduce<L>((next, id) => withBoxHidden(next, id, hidden), layout);
}

/** Nothing of the grid of the table is shown: only its boxes. */
export const printsOnlyBoxes = (table: TableV2) => table.schema?.boxesOnly === true || isBoxedTable(table);

/* ── What there is ─────────────────────────────────────────────────── */

/** What the appraiser set on the boxes of a table, his own or the calculation's. */
export function boxLayoutOf(table: TableV2): TableBoxes {
  return table.schema?.generated?.layout ?? table.schema?.ownBoxes ?? {};
}

type SeedRow = { key: string; row: TableSummaryRow; own: boolean; hidden: boolean; cell?: TableCellV2; at?: { row: string; label: string; value: string } };
type SeedBox = { id: string; position: Position; align: Align; caption: string; own: boolean; rows: SeedRow[] };

const ownRow = (boxId: string, extra: BoxOwnRow): SeedRow => ({
  key: `${boxId}.${extra.id}`,
  row: { id: extra.id, label: extra.label, value: extra.value },
  own: true,
  hidden: false,
  ...(extra.cell ? { cell: extra.cell } : {}),
});

const cellText = (cell: TableCellV2 | undefined) => (cell?.kind === "value" ? cell.value : "");

/** The boxes as they come, the calculation's first and the appraiser's after them. */
function seedBoxes(table: TableV2, written: TableSummaryBox[], layout: TableBoxes): SeedBox[] {
  const extrasOf = (boxId: string) => (layout.boxRows?.[boxId]?.extra ?? []).slice(0, MAX_EXTRA_BOX_ROWS).map((extra) => ownRow(boxId, extra));
  const seeds: SeedBox[] = written.map((box) => ({
    id: box.id,
    position: box.position,
    align: box.align ?? "start",
    caption: box.caption ?? "",
    own: false,
    rows: [...box.rows.map((row, index): SeedRow => ({ key: summaryRowKey(box, row, index), row, own: false, hidden: false })), ...extrasOf(box.id)],
  }));
  const ownBoxes: SeedBox[] = (layout.boxes?.own ?? []).slice(0, MAX_OWN_BOXES).map((box) => ({
    id: box.id, position: box.position ?? "bottom", align: "start", caption: "", own: true, rows: extrasOf(box.id),
  }));
  if (!isBoxedTable(table)) return [...seeds, ...ownBoxes];
  // A closing table: its rows are the first ones of one box that the value of the approach closes.
  const [labelColumn, valueColumn] = printableColumns(table);
  const source = new Set((table.schema?.generated?.source ?? table).rows.map((row) => row.id));
  const hiddenRows = new Set(table.schema?.hiddenRows ?? []);
  const rows = labelColumn && valueColumn ? table.rows.map((row): SeedRow => {
    const value = row.cells[valueColumn.id];
    return {
      key: `${TABLE_ROWS_BOX}.${row.id}`,
      row: { id: row.id, label: cellText(row.cells[labelColumn.id]), value: cellText(value) },
      own: !source.has(row.id),
      hidden: hiddenRows.has(row.id),
      ...(value ? { cell: value } : {}),
      at: { row: row.id, label: labelColumn.id, value: valueColumn.id },
    };
  }) : [];
  const below = seeds.filter((box) => box.position === "bottom");
  return [
    ...seeds.filter((box) => box.position === "top"),
    {
      id: TABLE_ROWS_BOX,
      position: "bottom",
      align: below.at(-1)?.align ?? "start",
      caption: table.schema?.hideCaption ? "" : table.title.trim(),
      own: false,
      rows: [...rows, ...below.flatMap((box) => box.rows), ...extrasOf(TABLE_ROWS_BOX)],
    },
    ...ownBoxes,
  ];
}

/* ── The arrangement ───────────────────────────────────────────────── */

export type ResolvedBoxStyle = { bold: boolean; italic: boolean; underline: boolean; shade: BoxShade; size: BoxTextSize };

/** A row of a box as it is edited and printed. */
export type BoxRowView = {
  key: string;
  label: string;
  /** The name the calculation writes. */
  writtenLabel: string;
  /** As the calculation writes it or as it was typed; a formula's figure is its result. */
  value: string;
  mark?: boolean;
  own: boolean;
  hidden: boolean;
  /** The formula of a row of his own, or the cell of a closing table. */
  cell?: TableCellV2;
  /** The cells of a closing table it shows. */
  at?: { row: string; label: string; value: string };
  style: ResolvedBoxStyle;
  /** What prints unless something was chosen. */
  defaultStyle: ResolvedBoxStyle;
  /** How its figure prints, when the appraiser chose it. */
  valueFormat?: BoxValueFormat;
  /** A figure of the calculation written over by the appraiser (video 9.17): the editor marks it and offers the system's back. */
  typedOver?: boolean;
};

/** The calculation's own name of a row the appraiser renamed; null when it keeps it, or is his own. */
export function renamedFrom(row: Pick<BoxRowView, "own" | "label" | "writtenLabel">): string | null {
  if (row.own) return null;
  const plain = (text: string) => text.trim().replace(/:$/, "").trim().toLowerCase();
  return plain(row.label) && plain(row.label) !== plain(row.writtenLabel) ? row.writtenLabel.trim().replace(/:$/, "") : null;
}

export type BoxView = {
  id: string;
  title: string;
  writtenTitle: string;
  /** The format of its title: bold unless chosen otherwise. */
  titleStyle: ResolvedBoxStyle;
  own: boolean;
  hidden: boolean;
  rows: BoxRowView[];
  /** What was chosen for this box alone: its frame, its width and its place in a line it shares. */
  look: BoxLook;
};

export type BoxLineView = { id: string; position: Position; align: Align; boxes: BoxView[] };

export type ArrangedBoxes = {
  /** Every line, top ones first; the hidden boxes and rows among them, marked. */
  lines: BoxLineView[];
  /** What was taken out, to put back. */
  removedRows: Array<{ key: string; label: string }>;
  removedBoxes: Array<{ id: string; label: string }>;
};

const PLAIN: ResolvedBoxStyle = { bold: false, italic: false, underline: false, shade: "none", size: "normal" };
/** A title prints in bold, as it always did. */
const TITLE_STYLE: ResolvedBoxStyle = { ...PLAIN, bold: true };

function writtenStyle(table: TableV2, seed: SeedRow): ResolvedBoxStyle {
  const { emphasis } = seed.row;
  if (seed.at) {
    // Marks chosen on the cells of the table before it was a box stay on its row.
    const label = tableCellStyle(table, cellStyleKey(seed.at.row, seed.at.label));
    const value = tableCellStyle(table, cellStyleKey(seed.at.row, seed.at.value));
    const on = (mark: "bold" | "italic" | "underline") => Boolean(label?.[mark] || value?.[mark]);
    return { ...PLAIN, bold: on("bold"), italic: on("italic"), underline: on("underline") };
  }
  if (emphasis === "total") return { ...PLAIN, bold: true, shade: "solid" };
  if (emphasis === "strong") return { ...PLAIN, bold: true, shade: "pastel" };
  return emphasis === "bold" ? { ...PLAIN, bold: true } : PLAIN;
}

/** In the order chosen; a row it does not name goes after the one it follows. */
function ordered<T extends { key: string }>(natural: T[], order: string[] | undefined): T[] {
  if (!order?.length) return natural;
  const byKey = new Map(natural.map((item) => [item.key, item]));
  const result: T[] = [];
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

const union = (layout: TableBoxes, part: "hidden" | "removed") => new Set(Object.values(layout.boxRows ?? {}).flatMap((rows) => rows[part] ?? []));

/**
 * How the lines are measured. `oneLineLabels` (print rules, entry 7): a
 * row's label counts on one line, as the dictamen prints it, so the line the
 * editor shows is the line the dictamen prints (video 10.2, 11:21: «según
 * están en el mismo nivel… y me aparecen diferente»). Before, a label counted
 * in two lines and the dictamen moved down the box that did not fit.
 */
export type BoxLineRules = { oneLineLabels?: boolean };

/** The boxes of a table with everything the appraiser set. `written` are the calculation's, the table's unless given. */
export function arrangeBoxes(table: TableV2, written?: TableSummaryBox[], layout: TableBoxes = boxLayoutOf(table), rules: BoxLineRules = {}): ArrangedBoxes {
  const oneLine = rules.oneLineLabels ?? true;
  const source = table.schema?.generated?.source ?? table;
  const seeds = seedBoxes(table, written ?? source.schema?.summaryBoxes ?? [], layout);
  const arrangement = layout.boxes ?? {};
  const seedIds = new Set(seeds.map((seed) => seed.id));
  const hidden = union(layout, "hidden");
  const removed = union(layout, "removed");
  const hiddenBoxes = new Set(arrangement.hidden ?? []);
  const removedBoxes = new Set(arrangement.removed ?? []);
  const labels = layout.boxLabels ?? {};

  const allRows = seeds.flatMap((seed) => seed.rows);
  const rowByKey = new Map(allRows.map((row) => [row.key, row]));
  // A row dragged to another box is there; one whose box is gone goes back to its own.
  const home = new Map<string, string>(seeds.flatMap((seed) => seed.rows.map((row) => [row.key, seed.id] as const)));
  for (const [boxId, rows] of Object.entries(layout.boxRows ?? {})) {
    if (!seedIds.has(boxId)) continue;
    for (const key of rows.taken ?? []) if (rowByKey.has(key)) home.set(key, boxId);
  }

  const rowView = (seed: SeedRow): BoxRowView => {
    const defaultStyle = writtenStyle(table, seed);
    const chosen = arrangement.styles?.[seed.key];
    // Written over the calculation's figure: in the box, or in the cell of the closing table it shows (video 9.17).
    const typed = seed.own ? undefined : seed.at ? undefined : arrangement.typed?.[seed.key];
    const typedOver = typed !== undefined || (!seed.own && seed.at !== undefined && table.rows.find((row) => row.id === seed.at!.row)?.cells[seed.at.value]?.typedOver === true);
    return {
      key: seed.key,
      label: seed.own ? seed.row.label : labels[seed.key]?.trim() || seed.row.label,
      writtenLabel: seed.row.label,
      value: typed ?? seed.row.value,
      ...(typedOver ? { typedOver: true } : {}),
      ...(seed.row.mark !== undefined ? { mark: seed.row.mark } : {}),
      own: seed.own,
      hidden: seed.hidden || hidden.has(seed.key),
      ...(seed.cell ? { cell: seed.cell } : {}),
      ...(seed.at ? { at: seed.at } : {}),
      style: { ...defaultStyle, ...definedStyle(chosen) },
      defaultStyle,
      ...(arrangement.values?.[seed.key] ? { valueFormat: arrangement.values[seed.key] } : {}),
    };
  };

  const views = new Map<string, { seed: SeedBox; view: BoxView }>();
  const removedRowList: ArrangedBoxes["removedRows"] = [];
  for (const seed of seeds) {
    const taken = (layout.boxRows?.[seed.id]?.taken ?? []).flatMap((key) => {
      const row = rowByKey.get(key);
      return row && home.get(key) === seed.id && !seed.rows.includes(row) ? [row] : [];
    });
    const natural = [...seed.rows.filter((row) => home.get(row.key) === seed.id), ...taken];
    const rows = ordered(natural, layout.boxRows?.[seed.id]?.order);
    for (const row of rows) if (removed.has(row.key) && !removedBoxes.has(seed.id)) removedRowList.push({ key: row.key, label: rowView(row).label });
    const title = labels[summaryCaptionKey(seed)]?.trim() || (arrangement.untitled?.includes(seed.id) ? "" : seed.caption);
    views.set(seed.id, {
      seed,
      view: {
        id: seed.id,
        title,
        writtenTitle: seed.caption,
        titleStyle: { ...TITLE_STYLE, ...definedStyle(arrangement.styles?.[summaryCaptionKey(seed)]) },
        own: seed.own,
        hidden: hiddenBoxes.has(seed.id),
        rows: rows.filter((row) => !removed.has(row.key)).map(rowView),
        look: boxLookOf(arrangement.looks?.[seed.id]),
      },
    });
  }

  const shown = seeds.filter((seed) => {
    if (removedBoxes.has(seed.id)) return false;
    const { rows } = views.get(seed.id)!.view;
    // A box of the calculation left without rows is gone; a new one of the appraiser's waits for its first row.
    return rows.length > 0 || seed.own;
  });
  const lines = linesOf(shown, arrangement.lines, oneLine).flatMap((line) => fittedLines(line.boxes.map((id) => views.get(id)!.view), oneLine).map((boxes, part): BoxLineView => ({
    id: part ? `${line.id}~${part}` : line.id,
    position: line.position,
    align: line.align ?? (boxes.length === 1 ? views.get(boxes[0].id)!.seed.align : "start"),
    boxes,
  })));
  return {
    lines: [...lines.filter((line) => line.position === "top"), ...lines.filter((line) => line.position === "bottom")],
    removedRows: removedRowList,
    removedBoxes: seeds.filter((seed) => removedBoxes.has(seed.id)).map((seed) => {
      const { view } = views.get(seed.id)!;
      return { id: seed.id, label: view.title || view.rows[0]?.label || "Recuadro" };
    }),
  };
}

function definedStyle(style: BoxRowStyle | undefined): Partial<ResolvedBoxStyle> {
  return Object.fromEntries(Object.entries(style ?? {}).filter(([, value]) => value !== undefined)) as Partial<ResolvedBoxStyle>;
}

/**
 * The lines and rows that print: nothing hidden, no row or box left empty. A
 * row with neither a name nor a figure (one just added, a formula of empty
 * cells) prints nothing, and a box with nothing else, no empty frame (QA of
 * videos 9.2 and 9.3); the editor still shows them, to fill in. `textOf`: the
 * figure as it prints; without it, a row's formula or cell counts as one.
 */
export function printedBoxLines(arranged: ArrangedBoxes, position: Position, textOf?: (row: BoxRowView) => string): BoxLineView[] {
  const holdsData = (row: BoxRowView) => row.label.trim() !== "" || row.mark !== undefined
    || (textOf ? textOf(row).trim() !== "" : row.value.trim() !== "" || row.cell !== undefined || row.at !== undefined);
  return arranged.lines.filter((line) => line.position === position).flatMap((line) => {
    const boxes = line.boxes.filter((box) => !box.hidden).map((box) => ({ ...box, rows: box.rows.filter((row) => !row.hidden && holdsData(row)) })).filter((box) => box.rows.length);
    return boxes.length ? [{ ...line, boxes }] : [];
  });
}

/* ── Lines ─────────────────────────────────────────────────────────── */

const ALIGN_ORDER: Align[] = ["start", "center", "end"];

/** A box the calculation writes, as the lines place it. */
type Placed = { id: string; position: Position; align: Align; rows: SeedRow[] };

/** The lines saved, with the boxes they do not know in the place the calculation gives them; without any, the calculation's. */
function linesOf(boxes: Placed[], saved: BoxLine[] | undefined, oneLine: boolean): BoxLine[] {
  if (!saved?.length) return defaultBoxLines(boxes, oneLine);
  const known = new Set(boxes.map((box) => box.id));
  const placed = new Set<string>();
  const lines: BoxLine[] = saved.map((line) => ({
    ...line,
    boxes: line.boxes.filter((id) => {
      if (!known.has(id) || placed.has(id)) return false;
      placed.add(id);
      return true;
    }),
  })).filter((line) => line.boxes.length);
  boxes.forEach((box, index) => {
    if (placed.has(box.id)) return;
    // A box written for the first time: on a line of its own, after the one it follows.
    const before = boxes.slice(0, index).reverse().find((candidate) => placed.has(candidate.id) && lines.some((line) => line.position === box.position && line.boxes.includes(candidate.id)));
    const at = before ? lines.findIndex((line) => line.boxes.includes(before.id)) + 1 : box.position === "top" ? 0 : lines.length;
    lines.splice(at, 0, { id: `fila-${box.id}`, position: box.position, align: box.align, boxes: [box.id] });
    placed.add(box.id);
  });
  return lines;
}

/**
 * The lines the calculation's boxes print in while the appraiser has not
 * arranged them: one to three in a line, in their order, each in its place
 * (left, center or right) while that place of the line is free. No line is
 * left with one box and a hole beside it when the next one fits there (video
 * 9.2, 23:40: «están en doble nivel… debería de salir en uno»).
 */
export function defaultBoxLines(boxes: Placed[], oneLine = true): BoxLine[] {
  const lines: BoxLine[] = [];
  for (const position of ["top", "bottom"] as const) {
    let slots: Partial<Record<Align, Placed>> | null = null;
    const close = () => {
      if (!slots) return;
      const inOrder = ALIGN_ORDER.flatMap((align) => (slots?.[align] ? [slots[align]] : []));
      lines.push({ id: `fila-${inOrder[0].id}`, position, ...(inOrder.length === 1 ? { align: inOrder[0].align } : {}), boxes: inOrder.map((box) => box.id) });
      slots = null;
    };
    for (const box of boxes.filter((item) => item.position === position)) {
      const current: Partial<Record<Align, Placed>> | null = slots;
      const free: Align | undefined = current ? (!current[box.align] ? box.align : box.align === "start" && !current.center ? "center" : undefined) : box.align;
      const together = current ? [...ALIGN_ORDER.flatMap((align) => (current[align] ? [current[align]] : [])), box] : [box];
      const total = box.rows.some((row) => row.row.emphasis === "total");
      if (!current || !free || total || fittedLines(together.map(unitsView), oneLine).length > 1) {
        close();
        slots = { [box.align]: box };
        // The value the page concludes closes it, on a line of its own.
        if (total) close();
        continue;
      }
      slots = { ...current, [free]: box };
    }
    close();
  }
  return lines;
}

const unitsView = (box: Placed): Pick<BoxView, "title" | "rows"> => ({
  title: "",
  rows: box.rows.map((row) => ({ label: row.row.label, value: row.row.value, hidden: false } as BoxRowView)),
});

/** Characters of a row in a third and in half of the page, with the label in two lines at most. */
const THIRD_CHARS = 36;
const HALF_CHARS = 56;

/**
 * How many of the six parts of a line a box needs for its rows to read whole:
 * a third, half or all of it. `oneLine`: each label on one line, as the
 * dictamen prints it (print rules, entry 7); otherwise in two at most.
 */
export function boxUnits(box: Pick<BoxView, "title" | "rows">, oneLine = true): 2 | 3 | 6 {
  const longestWord = (text: string) => Math.max(0, ...text.split(/\s+/).map((word) => word.length));
  const labelChars = (text: string) => (oneLine ? text.length : Math.max(longestWord(text), Math.ceil(text.length / 2)));
  const needed = Math.max(oneLine ? box.title.length : Math.ceil(box.title.length / 2), ...box.rows.filter((row) => !row.hidden).map((row) => {
    const value = row.value.length || (row.cell ? 12 : 8);
    return value + 2 + labelChars(row.label);
  }));
  return needed <= THIRD_CHARS ? 2 : needed <= HALF_CHARS ? 3 : 6;
}

/** The boxes of a line in the lines they fit in: up to three, two when one is wide, alone when it is wider. */
function fittedLines<T extends Pick<BoxView, "title" | "rows">>(boxes: T[], oneLine: boolean): T[][] {
  const lines: T[][] = [];
  for (const box of boxes) {
    const line = lines.at(-1);
    if (line) {
      const widest = Math.max(...[...line, box].map((item) => boxUnits(item, oneLine)));
      if (line.length < MAX_BOXES_PER_LINE && widest * (line.length + 1) <= 6) {
        line.push(box);
        continue;
      }
    }
    lines.push([box]);
  }
  return lines;
}

/* ── The boxes as tables keep them ─────────────────────────────────── */

/** Whether the appraiser arranged the boxes in a way the rows of each box alone do not tell. */
export const usesArrangement = (layout: TableBoxes) =>
  Boolean(layout.boxes && Object.values(layout.boxes).some((part) => (Array.isArray(part) ? part.length : part && Object.keys(part).length)))
  || Object.values(layout.boxRows ?? {}).some((rows) => rows.removed?.length || rows.taken?.length);

/** The arranged boxes as the summary boxes a table carries: what else reads a table's boxes reads them as they print. */
export function asSummaryBoxes(arranged: ArrangedBoxes, written: TableSummaryBox[]): TableSummaryBox[] {
  const emphasisOf = new Map(written.flatMap((box) => box.rows.map((row, index) => [summaryRowKey(box, row, index), row.emphasis] as const)));
  const idOf = new Map(written.flatMap((box) => box.rows.map((row, index) => [summaryRowKey(box, row, index), row.id] as const)));
  return (["top", "bottom"] as const).flatMap((position) => printedBoxLines(arranged, position)).flatMap((line) => line.boxes.map((box, index): TableSummaryBox => ({
    id: box.id,
    position: line.position,
    align: line.boxes.length === 1 ? line.align : line.boxes.length === 2 ? (index ? "end" : "start") : ALIGN_ORDER[index],
    ...(box.title ? { caption: box.title } : {}),
    rows: box.rows.filter((row) => !row.at).map((row): TableSummaryRow => {
      const emphasis = emphasisOf.get(row.key);
      const id = row.own ? splitRowKey(row.key).row : idOf.get(row.key);
      return { ...(id ? { id } : {}), label: row.label, value: row.value, ...(row.mark !== undefined ? { mark: row.mark } : {}), ...(emphasis ? { emphasis } : {}) };
    }),
  }))).filter((box) => box.rows.length);
}

/* ── What the editor does ──────────────────────────────────────────── */

const withRows = <L extends TableBoxes>(layout: L, boxId: string, change: (rows: GeneratedBoxRows) => GeneratedBoxRows): L => {
  const next = Object.fromEntries(Object.entries(change(layout.boxRows?.[boxId] ?? {})).filter(([, value]) => value?.length)) as GeneratedBoxRows;
  const { [boxId]: _previous, ...others } = layout.boxRows ?? {};
  const boxRows = Object.keys(next).length ? { ...others, [boxId]: next } : others;
  const { boxRows: _rows, ...rest } = layout;
  return (Object.keys(boxRows).length ? { ...rest, boxRows } : rest) as L;
};

const withArrangement = <L extends TableBoxes>(layout: L, change: (boxes: BoxArrangement) => BoxArrangement): L => {
  const next = Object.fromEntries(Object.entries(change(layout.boxes ?? {})).filter(([, value]) => (Array.isArray(value) ? value.length : value && Object.keys(value).length))) as BoxArrangement;
  const { boxes: _boxes, ...rest } = layout;
  return (Object.keys(next).length ? { ...rest, boxes: next } : rest) as L;
};

const without = (list: string[] | undefined, id: string) => (list ?? []).filter((item) => item !== id);
const toggled = (list: string[] | undefined, id: string, on: boolean) => (on ? [...without(list, id), id] : without(list, id));

const mapAllRows = <L extends TableBoxes>(layout: L, change: (rows: GeneratedBoxRows, boxId: string) => GeneratedBoxRows): L =>
  Object.keys(layout.boxRows ?? {}).reduce<L>((next, boxId) => withRows(next, boxId, (rows) => change(rows, boxId)), layout);

/** A row shown or left out of the dictamen. */
export function withBoxRowHidden<L extends TableBoxes>(layout: L, key: string, hidden: boolean): L {
  const shown = mapAllRows(layout, (rows) => ({ ...rows, hidden: without(rows.hidden, key) }));
  return hidden ? withRows(shown, splitRowKey(key).box, (rows) => ({ ...rows, hidden: [...(rows.hidden ?? []), key] })) : shown;
}

/** A row of the calculation taken out of the boxes, or put back. */
export function withBoxRowRemoved<L extends TableBoxes>(layout: L, key: string, removed: boolean): L {
  const back = mapAllRows(layout, (rows) => ({ ...rows, removed: without(rows.removed, key) }));
  return removed ? withRows(back, splitRowKey(key).box, (rows) => ({ ...rows, removed: [...(rows.removed ?? []), key] })) : withBoxRowHidden(back, key, false);
}

/** A row of the appraiser's own added to a box, at its end. */
export function withOwnBoxRow<L extends TableBoxes>(layout: L, boxId: string, row: Partial<Omit<BoxOwnRow, "id">> = {}): { layout: L; key: string | null } {
  const extras = layout.boxRows?.[boxId]?.extra ?? [];
  if (extras.length >= MAX_EXTRA_BOX_ROWS) return { layout, key: null };
  const taken = new Set(extras.map((item) => item.id));
  let number = extras.length + 1;
  while (taken.has(`propio-${number}`)) number += 1;
  const added: BoxOwnRow = { id: `propio-${number}`, label: row.label ?? "", value: row.value ?? "", ...(row.cell ? { cell: row.cell } : {}) };
  return {
    layout: withRows(layout, boxId, (rows) => ({ ...rows, extra: [...(rows.extra ?? []), added] })),
    key: `${boxId}.${added.id}`,
  };
}

/** A row of the appraiser's own with another name or figure. */
export function withOwnBoxRowChange<L extends TableBoxes>(layout: L, key: string, patch: Partial<Omit<BoxOwnRow, "id">>): L {
  const { box, row } = splitRowKey(key);
  return withRows(layout, box, (rows) => ({
    ...rows,
    extra: (rows.extra ?? []).map((item) => {
      if (item.id !== row) return item;
      const { cell: _cell, ...written } = { ...item, ...patch };
      const cell = "cell" in patch ? patch.cell : item.cell;
      return { ...written, ...(cell ? { cell } : {}) };
    }),
  }));
}

/** Without a row of the appraiser's own, nor anything said of it. */
export function withoutOwnBoxRow<L extends TableBoxes>(layout: L, key: string): L {
  const { box, row } = splitRowKey(key);
  const gone = mapAllRows(layout, (rows, boxId) => ({
    ...rows,
    order: without(rows.order, key),
    hidden: without(rows.hidden, key),
    taken: without(rows.taken, key),
    ...(boxId === box ? { extra: (rows.extra ?? []).filter((item) => item.id !== row) } : {}),
  }));
  return withBoxValueFormat(withBoxRowStyle(gone, key, null), key, null);
}

/** The format chosen for a row; `null` gives back the one it prints with. */
export function withBoxRowStyle<L extends TableBoxes>(layout: L, key: string, style: BoxRowStyle | null): L {
  return withArrangement(layout, (boxes) => {
    const { [key]: previous, ...styles } = boxes.styles ?? {};
    const next = style ? { ...previous, ...style } : null;
    return { ...boxes, styles: next && Object.keys(next).length ? { ...styles, [key]: next } : styles };
  });
}

/** How the figure of a row prints (units, decimals, in words, rounding); `null` gives back the one of always. Only what was chosen is kept. */
export function withBoxValueFormat<L extends TableBoxes>(layout: L, key: string, patch: { [K in keyof BoxValueFormat]?: BoxValueFormat[K] | null } | null): L {
  return withArrangement(layout, (boxes) => {
    const { [key]: previous, ...values } = boxes.values ?? {};
    const merged: Record<string, unknown> = patch ? { ...previous, ...patch } : {};
    const next = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== null && value !== undefined && value !== false)) as BoxValueFormat;
    return { ...boxes, values: Object.keys(next).length ? { ...values, [key]: next } : values };
  });
}

/** The figure written over the calculation's in one of its rows; `null` or an empty text gives the calculation's back. */
export function withBoxRowTyped<L extends TableBoxes>(layout: L, key: string, text: string | null): L {
  return withArrangement(layout, (boxes) => {
    const { [key]: _previous, ...typed } = boxes.typed ?? {};
    const next = text?.trim() ? { ...typed, [key]: text.trim() } : typed;
    return { ...boxes, typed: Object.keys(next).length ? next : undefined };
  });
}

/** A row put at a place of a box, its own or another. */
export function withBoxRowMoved<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, key: string, toBox: string, index: number): L {
  const boxes = arranged.lines.flatMap((line) => line.boxes);
  const target = boxes.find((box) => box.id === toBox);
  if (!target || !boxes.some((box) => box.rows.some((row) => row.key === key))) return layout;
  const order = without(target.rows.map((row) => row.key), key);
  order.splice(Math.max(0, Math.min(index, order.length)), 0, key);
  const cleared = mapAllRows(layout, (rows, boxId) => ({ ...rows, taken: without(rows.taken, key), ...(boxId !== toBox && rows.order ? { order: without(rows.order, key) } : {}) }));
  // At home again it is nobody else's; a closing table's box is the home of the rows of its value box too.
  const born = splitRowKey(key).box;
  const atHome = born === toBox || (toBox === TABLE_ROWS_BOX && !boxes.some((box) => box.id === born));
  return withRows(cleared, toBox, (rows) => ({ ...rows, order, ...(atHome ? {} : { taken: [...(rows.taken ?? []), key] }) }));
}

/**
 * A row about to be written put in a box: before the value that closes it,
 * when it has one («+ Valor» went under the total, video 9.2, 14:38).
 */
export function withBoxRowPlaced<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, boxId: string, key: string): L {
  const box = arranged.lines.flatMap((line) => line.boxes).find((item) => item.id === boxId);
  const cleared = mapAllRows(layout, (rows) => ({ ...rows, taken: without(rows.taken, key), ...(rows.order ? { order: without(rows.order, key) } : {}) }));
  const order = without((box?.rows ?? []).map((row) => row.key), key);
  const closing = box?.rows.findIndex((row) => row.key !== key && row.defaultStyle.shade === "solid") ?? -1;
  order.splice(closing === -1 ? order.length : closing, 0, key);
  const born = splitRowKey(key).box;
  const boxes = arranged.lines.flatMap((line) => line.boxes);
  const atHome = born === boxId || (boxId === TABLE_ROWS_BOX && !boxes.some((item) => item.id === born));
  return withRows(cleared, boxId, (rows) => ({ ...rows, order, ...(atHome ? {} : { taken: [...(rows.taken ?? []), key] }) }));
}

/** A box of the appraiser's own, with a first row to write in, at the end. */
export function withOwnBox<L extends TableBoxes>(layout: L, position: Position = "bottom", firstRow = true): { layout: L; id: string | null } {
  const own = layout.boxes?.own ?? [];
  if (own.length >= MAX_OWN_BOXES) return { layout, id: null };
  const taken = new Set(own.map((box) => box.id));
  let number = own.length + 1;
  while (taken.has(`recuadro-${number}`)) number += 1;
  const id = `recuadro-${number}`;
  const added = withArrangement(layout, (boxes) => ({ ...boxes, own: [...own, position === "top" ? { id, position } : { id }] }));
  return { layout: firstRow ? withOwnBoxRow(added, id).layout : added, id };
}

/** A box shown or left out of the dictamen. */
export const withBoxHidden = <L extends TableBoxes>(layout: L, boxId: string, hidden: boolean): L =>
  withArrangement(layout, (boxes) => ({ ...boxes, hidden: toggled(boxes.hidden, boxId, hidden) }));

/** A box taken out, or put back. One of the appraiser's own is taken out the same way, so it can be put back too. */
export const withBoxRemoved = <L extends TableBoxes>(layout: L, boxId: string, removed: boolean): L =>
  withArrangement(layout, (boxes) => ({ ...boxes, removed: toggled(boxes.removed, boxId, removed), ...(removed ? {} : { hidden: without(boxes.hidden, boxId) }) }));

/** The title over a box; empty, none, though the calculation writes one. */
export function withBoxTitle<L extends TableBoxes>(layout: L, box: Pick<BoxView, "id" | "writtenTitle">, title: string): L {
  const key = summaryCaptionKey(box);
  const { [key]: _previous, ...labels } = layout.boxLabels ?? {};
  const name = title.trim();
  const named = { ...layout, boxLabels: name && name !== box.writtenTitle ? { ...labels, [key]: name } : labels };
  return withArrangement(named, (boxes) => ({ ...boxes, untitled: toggled(boxes.untitled, box.id, !name && Boolean(box.writtenTitle)) }));
}

/** Where a box is dropped: at a place of a line, or on a new line of its own. */
export type BoxTarget =
  | { kind: "line"; line: string; index: number }
  /** `before`: the line it goes over; null, after the last one of its position. */
  | { kind: "new"; position: Position; before: string | null; align: Align };

/** A box put somewhere else; the same layout when it is already there or the line is full. */
export function withBoxMoved<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, boxId: string, target: BoxTarget): L {
  const current = arranged.lines;
  if (!current.some((line) => line.boxes.some((box) => box.id === boxId))) return layout;
  // A line keeps its side when a box joins it (video 10.2, 03:40: «lo quiero cargados a la derecha y me los pone en el centro»).
  const lines: BoxLine[] = current.map((line) => ({ id: line.id, position: line.position, ...(line.boxes.length === 1 || line.align !== "start" ? { align: line.align } : {}), boxes: line.boxes.map((box) => box.id) }));
  const from = lines.find((line) => line.boxes.includes(boxId))!;
  const fresh = (): string => {
    const used = new Set(lines.map((line) => line.id));
    let number = lines.length + 1;
    while (used.has(`fila-${number}`)) number += 1;
    return `fila-${number}`;
  };
  if (target.kind === "line") {
    const line = lines.find((item) => item.id === target.line);
    if (!line || (line !== from && line.boxes.length >= MAX_BOXES_PER_LINE)) return layout;
    // The place is one of the line as shown, so leaving a place before it moves it back one.
    const at = line === from && line.boxes.indexOf(boxId) < target.index ? target.index - 1 : target.index;
    if (line === from && line.boxes.indexOf(boxId) === at) return layout;
    from.boxes = from.boxes.filter((id) => id !== boxId);
    line.boxes.splice(Math.max(0, at), 0, boxId);
  } else {
    const alone = from.boxes.length === 1;
    const fromAt = lines.indexOf(from);
    const before = target.before === null ? -1 : lines.findIndex((line) => line.id === target.before);
    const lastOf = lines.findLastIndex((line) => line.position === target.position);
    const at = before !== -1 ? before : target.position === "top" ? lastOf + 1 : lines.length;
    if (alone && from.position === target.position && (at === fromAt || at === fromAt + 1)) {
      // Its own line: only its side of it changes.
      if (from.align === target.align) return layout;
      from.align = target.align;
    } else {
      lines.splice(at, 0, { id: fresh(), position: target.position, align: target.align, boxes: [boxId] });
      from.boxes = from.boxes.filter((id) => id !== boxId);
    }
  }
  return withArrangement(layout, (boxes) => ({ ...boxes, lines: lines.filter((line) => line.boxes.length) }));
}

/**
 * «Alineación del recuadro» (video of 15 Dec 2026: «alineaciones de recuadro y
 * alineaciones de texto, por favor»): a box alone in its line puts the line
 * on that side; one that shares it goes to that end of the line (the first at
 * the left, the last at the right) as wide as what it holds, so it is seen
 * there whether the line is shared («Repartir el renglón») or not. `fitted`:
 * it already is as wide as what it holds.
 */
export function withBoxAligned<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, boxId: string, align: Align, fitted: boolean): L {
  const line = arranged.lines.find((item) => item.boxes.some((box) => box.id === boxId));
  if (!line) return layout;
  if (line.boxes.length === 1) return withBoxMoved(layout, arranged, boxId, { kind: "new", position: line.position, before: line.id, align });
  const index = line.boxes.findIndex((box) => box.id === boxId);
  const to = align === "start" ? 0 : align === "end" ? line.boxes.length - 1 : index;
  const moved = to === index ? layout : withBoxMoved(layout, arranged, boxId, { kind: "line", line: line.id, index: to > index ? to + 1 : to });
  return withBoxLook(moved, boxId, { align, ...(fitted ? {} : { fit: true }) });
}

/** Where a box is dropped: one of the places of `BoxTarget`, or the room of a line, on one of its sides. */
export type BoxDrop = BoxTarget | { kind: "room"; line: string; index: number; side: Align };

/**
 * A box dropped somewhere. On the room of a line (`room`) it does what the
 * side says: alone in that line already, the line goes to that side; joining
 * it, the box takes its place among the others and, as wide as what it holds
 * (`fits`: what its group sets), sits on that side of the line.
 */
export function withBoxDropped<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, boxId: string, drop: BoxDrop, fits: boolean): L {
  if (drop.kind !== "room") return withBoxMoved(layout, arranged, boxId, drop);
  const line = arranged.lines.find((item) => item.id === drop.line);
  const box = arranged.lines.flatMap((item) => item.boxes).find((item) => item.id === boxId);
  if (!line || !box) return layout;
  const inLine = line.boxes.some((item) => item.id === boxId);
  if (inLine && line.boxes.length === 1) return withBoxAligned(layout, arranged, boxId, drop.side, true);
  if (!inLine && line.boxes.length >= MAX_BOXES_PER_LINE) return layout;
  const moved = withBoxMoved(layout, arranged, boxId, { kind: "line", line: drop.line, index: drop.index });
  return withBoxLook(moved, boxId, { align: box.look.fit ?? fits ? drop.side : null });
}

/**
 * A row taken out of its box to a box of its own, where it is dropped (video
 * of 15 Dec 2026, 00:09: a row dragged into another box could not be taken
 * out again: «lo quiero desunir y no puedo»). The only row of its box takes
 * the box with it. `box`: the box that went there; null when the table has
 * no room for another box of the appraiser's.
 */
export function withBoxRowSplit<L extends TableBoxes>(layout: L, arranged: ArrangedBoxes, key: string, drop: BoxDrop, fits: boolean): { layout: L; box: string | null } {
  const from = arranged.lines.flatMap((line) => line.boxes).find((box) => box.rows.some((row) => row.key === key));
  if (!from) return { layout, box: null };
  if (from.rows.length === 1) return { layout: withBoxDropped(layout, arranged, from.id, drop, fits), box: from.id };
  const position = drop.kind === "new" ? drop.position : arranged.lines.find((line) => line.id === drop.line)?.position;
  if (!position) return { layout, box: null };
  const created = withOwnBox(layout, position, false);
  if (!created.id) return { layout, box: null };
  const fresh: BoxView = { id: created.id, title: "", writtenTitle: "", titleStyle: TITLE_STYLE, own: true, hidden: false, rows: [], look: {} };
  const line: BoxLineView = { id: `fila-${created.id}`, position, align: "start", boxes: [fresh] };
  const lastOf = arranged.lines.findLastIndex((item) => item.position === position);
  // With the new box on a line of its own, the last of its position, as it is read once saved.
  const lines = position === "top" ? [...arranged.lines.slice(0, lastOf + 1), line, ...arranged.lines.slice(lastOf + 1)] : [...arranged.lines, line];
  const withBox: ArrangedBoxes = { ...arranged, lines };
  const moved = withBoxRowMoved(created.layout, withBox, key, created.id, 0);
  return { layout: withBoxDropped(moved, withBox, created.id, drop, fits), box: created.id };
}

/* ── The figures of the boxes, as formulas name them ───────────────── */

/**
 * The id formulas name a row of a box by: they read it as a concept of the
 * valuation. The physical value's box closes the last table of its page,
 * another one once there are indirects: it is named by its page.
 */
export function boxRowReferenceId(tableId: string, rowKey: string): string {
  const id = tableId.toLowerCase();
  const place = id.startsWith("motor-") && splitRowKey(rowKey).box === "valor-fisico" ? id.replace(/-tabla-.*$/, "") : id;
  return `recuadro:${place}:${rowKey}`.toLowerCase();
}

/** Every row of the boxes of a table a formula may name: not the cells of a closing table, which are named as cells. */
export function namedBoxRows(table: TableV2): Array<{ id: string; label: string; value: string; formula?: Extract<TableCellV2, { kind: "formula" }>; rounding?: number }> {
  const layout = boxLayoutOf(table);
  if (!table.schema?.summaryBoxes?.length && !layout.boxRows && !table.schema?.generated?.source.schema?.summaryBoxes?.length) return [];
  return arrangeBoxes(table).lines.flatMap((line) => line.boxes.flatMap((box) => box.rows)).filter((row) => !row.at).map((row) => ({
    id: boxRowReferenceId(table.id, row.key),
    label: row.label.replace(/\s*:\s*$/, ""),
    // «$3,730,000.00 M.N.» is its amount.
    value: row.value.replace(/\s*M\.\s*N\.\s*$/i, ""),
    ...(row.own && row.cell?.kind === "formula" ? { formula: row.cell } : {}),
    ...(typeof row.valueFormat?.rounding === "number" ? { rounding: row.valueFormat.rounding } : {}),
  }));
}

/**
 * The rows of a table's boxes with a formula of their own, also the ones
 * hidden or taken out with their box. A row with a «Redondeo» computes its
 * formula rounded, so what reads it reads the rounded figure (video 9.15, 04:26).
 */
export function boxFormulaRows(table: TableV2): Array<{ key: string; cell: Extract<TableCellV2, { kind: "formula" }> }> {
  const layout = boxLayoutOf(table);
  return Object.entries(layout.boxRows ?? {}).flatMap(([boxId, rows]) => (rows.extra ?? []).flatMap((extra) => {
    if (extra.cell?.kind !== "formula") return [];
    const key = `${boxId}.${extra.id}`;
    const rounding = layout.boxes?.values?.[key]?.rounding;
    if (typeof rounding !== "number") return [{ key, cell: extra.cell }];
    const expression: FormulaExpression = { type: "function", name: "ROUND", args: [extra.cell.formula.expression, { type: "constant", value: rounding }] };
    return [{ key, cell: { ...extra.cell, formula: { ...extra.cell.formula, expression } } }];
  }));
}

/** The layout with each formula of its own rows changed; null leaves the row with `value` as written. */
export function withBoxCells(layout: TableBoxes, change: (row: BoxOwnRow, key: string) => BoxOwnRow): TableBoxes {
  if (!layout.boxRows) return layout;
  return {
    ...layout,
    boxRows: Object.fromEntries(Object.entries(layout.boxRows).map(([boxId, rows]) => [
      boxId,
      rows.extra ? { ...rows, extra: rows.extra.map((row) => change(row, `${boxId}.${row.id}`)) } : rows,
    ])),
  };
}

/**
 * A table of the appraiser's own with its boxes changed. A copy of a table of
 * the calculation keeps its boxes where it came with them: only they change,
 * never what he wrote in its cells.
 */
export function withOwnTableBoxes(table: TableV2, change: (layout: GeneratedTableLayout) => GeneratedTableLayout): TableV2 {
  const schema = table.schema ?? { zones: [] };
  if (schema.generated) return { ...table, schema: { ...schema, generated: { ...schema.generated, layout: change(schema.generated.layout) } } };
  // Its frame and look too: «Marco de los recuadros» of a table of his own was lost on the way (video 9.15).
  const ownBoxes = boxesPart(change(schema.ownBoxes ?? {}));
  const { ownBoxes: _previous, ...rest } = schema;
  return { ...table, schema: Object.keys(ownBoxes).length ? { ...rest, ownBoxes } : rest };
}

/** What of a layout is the boxes': their names, rows, places, frame and look. */
const BOX_PARTS = ["boxLabels", "boxRows", "boxes", "boxFrame", "boxStyle"] as const;

/** The boxes of a layout, alone: what «Deshacer» of the boxes keeps and gives back. */
export function boxesPart(layout: TableBoxes): TableBoxes {
  const part: Record<string, unknown> = {};
  for (const key of BOX_PARTS) if (layout[key] !== undefined) part[key] = layout[key];
  return part as TableBoxes;
}

/** The layout with its boxes as `part` has them; the rest of the table stays as it is. */
export function withBoxesPart<L extends TableBoxes>(layout: L, part: TableBoxes): L {
  const next: Record<string, unknown> = { ...layout };
  for (const key of BOX_PARTS) {
    if (part[key] === undefined) delete next[key];
    else next[key] = part[key];
  }
  return next as L;
}

/**
 * The boxes' own «Deshacer» and «Rehacer» (video 9.12, 02:01: «que se debe de
 * tener su propio Control Z… igual el rehacer»): what they were before each
 * change, and what an undo took back. Up to `BOX_HISTORY_LIMIT` steps.
 */
export type BoxHistory = { past: TableBoxes[]; future: TableBoxes[] };

const BOX_HISTORY_LIMIT = 50;
const sameBoxes = (a: TableBoxes | undefined, b: TableBoxes) => a !== undefined && JSON.stringify(a) === JSON.stringify(b);

/** A change made: the boxes before it are kept, and what was undone is forgotten. Nothing changed, nothing kept. */
export function boxHistoryAfterChange(history: BoxHistory, before: TableBoxes, after: TableBoxes): BoxHistory {
  if (sameBoxes(before, after)) return history;
  const past = sameBoxes(history.past.at(-1), before) ? history.past : [...history.past, before].slice(-BOX_HISTORY_LIMIT);
  return { past, future: [] };
}

/** «Deshacer»: the boxes to put back, and the history with the present kept for «Rehacer»; null when there is nothing. */
export function undoBoxes(history: BoxHistory, present: TableBoxes): { part: TableBoxes; history: BoxHistory } | null {
  const part = history.past.at(-1);
  if (!part) return null;
  return { part, history: { past: history.past.slice(0, -1), future: [...history.future, present] } };
}

/** «Rehacer»: the boxes an undo took back; null when there is nothing. */
export function redoBoxes(history: BoxHistory, present: TableBoxes): { part: TableBoxes; history: BoxHistory } | null {
  const part = history.future.at(-1);
  if (!part) return null;
  return { part, history: { past: [...history.past, present], future: history.future.slice(0, -1) } };
}
