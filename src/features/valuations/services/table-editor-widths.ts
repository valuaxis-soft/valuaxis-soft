/**
 * How wide each column of a table shows in the editor, in pixels. Pure, so it
 * is tested without a browser. Only the editor reads it: the dictamen prints
 * with its own widths (`document-table.tsx`, `table-print-fit.ts`).
 *
 * A column follows what it holds unless a width was given by hand («Ancho de
 * columna…»), which stays as typed. A column of long texts its table caps
 * (`ColumnPresentation.editorMaxWidth`) is cut there, and gives room first
 * when the table does not fit where it is shown, so the actions at the end of
 * the rows stay in reach (video obs1, 14 Dec 2026).
 *
 * A column with cells still to fill keeps room to write in a table that
 * measures only what it holds: a base template arrives with its data empty,
 * and «Dato» was as wide as its header (15 Dec 2026).
 */

export type EditorColumn = {
  /** The width given by hand, when there is one. */
  fixed?: number;
  /** What its header and its cells need to show whole. */
  content: number;
  /** The most it takes on its own. */
  cap?: number;
  /** What the fields of a calculation's capture need in it: never less. */
  least?: number;
  /** Room beside what it holds (the arrow of a list). */
  extra?: number;
  /** Cells of it are still blank in a table that measures what it holds: it keeps room to write. */
  writing?: boolean;
};

/** The narrowest a capped column gets when the table does not fit: still a few words to tell the rows apart. */
export const EDITOR_SHRUNK_COLUMN_PX = 160;

/** The least a column with blank cells measures in «Ajustar al contenido»: a name or a short line is written without the cell moving. */
export const EDITOR_WRITING_COLUMN_PX = EDITOR_SHRUNK_COLUMN_PX;

/** Whether a column still has a cell to fill: what «Ajustar al contenido» would shrink to its header. */
export const hasBlankCell = (cells: string[]): boolean => cells.some((text) => !text.trim());

/** The width of a column before the room the table has is known. */
export function editorColumnBase(column: EditorColumn): number {
  const own = column.fixed ?? (column.cap !== undefined ? Math.min(column.content, column.cap) : column.content);
  // A width given by hand stays as typed, and a cap is never passed.
  const writing = column.writing && column.fixed === undefined ? Math.min(EDITOR_WRITING_COLUMN_PX, column.cap ?? EDITOR_WRITING_COLUMN_PX) : 0;
  return Math.max(own, column.least ?? 0, writing) + (column.extra ?? 0);
}

/**
 * The width of every column. `available` is the room the columns have where
 * the table is shown (undefined until it is measured); `stretch` says the
 * table fills it, as one printed at the width of the page does.
 *
 * - Too wide: the capped columns that follow their content narrow, in
 *   proportion to what they have over `EDITOR_SHRUNK_COLUMN_PX`, and the
 *   room to write of a column with blank cells goes back to what it holds;
 *   the others keep theirs and the table scrolls for the rest.
 * - Room to spare and `stretch`: the columns that follow their content share
 *   it in proportion; one with a width given by hand keeps exactly that width
 *   (unless all have one, and then all grow, as they print).
 */
export function editorColumnWidths(columns: EditorColumn[], options: { available?: number; stretch?: boolean } = {}): number[] {
  const base = columns.map(editorColumnBase);
  const { available } = options;
  if (available === undefined || !(available > 0) || !columns.length) return base.map(Math.round);
  const total = base.reduce((sum, width) => sum + width, 0);
  if (total > available) {
    const floors = columns.map((column, index) => {
      if (column.fixed !== undefined) return base[index];
      // The room to write never makes a table scroll that fitted without it.
      const held = column.writing ? editorColumnBase({ ...column, writing: false }) : base[index];
      if (column.cap === undefined) return held;
      return Math.min(held, Math.max(Math.min(EDITOR_SHRUNK_COLUMN_PX, column.cap), column.least ?? 0) + (column.extra ?? 0));
    });
    const room = base.map((width, index) => width - floors[index]);
    const give = room.reduce((sum, width) => sum + width, 0);
    if (!(give > 0)) return base.map(Math.round);
    const cut = Math.min(total - available, give);
    return base.map((width, index) => Math.floor(width - (room[index] * cut) / give));
  }
  if (options.stretch && total < available) {
    const free = columns.map((column) => column.fixed === undefined);
    const grows = free.some(Boolean) ? free : columns.map(() => true);
    const growing = base.reduce((sum, width, index) => sum + (grows[index] ? width : 0), 0);
    if (!(growing > 0)) return base.map(Math.round);
    const slack = available - total;
    return base.map((width, index) => Math.floor(grows[index] ? width + (width * slack) / growing : width));
  }
  return base.map(Math.round);
}

/** The narrowest and the widest a column is given by hand (px). */
export const COLUMN_WIDTH_MIN = 24;
export const COLUMN_WIDTH_MAX = 1200;

/**
 * What was typed in «Ancho de columna…» as a width. An empty field is not a
 * width: it used to drop the one the column had («ya ha vuelto a su tamaño
 * original», video obs1), so going back to the content is its own button.
 */
export function parseColumnWidth(typed: string): { width: number } | { error: string } {
  const text = typed.trim().replace(/\s*px$/i, "");
  if (!text) return { error: "Escribe el ancho en píxeles, por ejemplo 250. Para que la columna siga a su contenido usa «Autoajustar al contenido»." };
  const width = Number(text.replace(",", "."));
  if (!Number.isFinite(width)) return { error: "Escribe solo el número de píxeles, por ejemplo 250." };
  if (width < COLUMN_WIDTH_MIN || width > COLUMN_WIDTH_MAX) return { error: `El ancho va de ${COLUMN_WIDTH_MIN} a ${COLUMN_WIDTH_MAX.toLocaleString("es-MX")} píxeles.` };
  return { width: Math.round(width) };
}
