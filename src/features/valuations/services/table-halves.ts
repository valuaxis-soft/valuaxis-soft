/**
 * Long, narrow tables of the alternative methods and of the calculation
 * memory, printed in two halves side by side (video 8.16, 19:06–20:30: «si
 * llega a 60, de un lado 30 y del otro 30»). Each half carries the header and
 * reads down, then across. Only the paper changes: the stored table, its
 * formulas and the editor keep one list of rows.
 *
 * Pure: whether a table has room for its halves and which rows each one takes.
 */
import { TABLE_FIT_STEPS, planTablePrintFit, textWidthEm, type PrintFitColumn, type TextMeasure } from "./table-print-fit";

/** Shorter than this, a table is read in one column without wasting the page. */
export const MIN_ROWS_FOR_HALVES = 12;
/** Room between the halves. */
export const HALVES_GAP_PX = 24;

/** The lines two halves of `rows` rows take: the left one carries the odd row. */
export const halvesLineCount = (rows: number) => Math.ceil(rows / 2);

/**
 * The rows of each half, for the lines `from`..`to` of the table (a page's):
 * the rows of those lines split evenly, so every page reads down its left
 * half and then down its right one.
 */
export function halvesRows<T>(rows: readonly T[], from = 0, to = halvesLineCount(rows.length)): { left: T[]; right: T[] } {
  const shown = rows.slice(from * 2, to * 2);
  const half = halvesLineCount(shown.length);
  return { left: shown.slice(0, half), right: shown.slice(half) };
}

export type TableHalvesFit = {
  fontPx: number;
  paddingPx: number;
  /** Widths of the columns of one half, in px. */
  widths: number[];
  /** Index in TABLE_FIT_STEPS. */
  step: number;
};

/**
 * How the table prints in two halves over `available` px, or null when it is
 * short, or too wide for half a page at the smallest legible letter. `fromStep`: as in
 * `planTablePrintFit`, the step the printed table asks for after layout.
 */
export function planTableHalves(
  columns: PrintFitColumn[],
  rowCount: number,
  available: number,
  options: { fromStep?: number; measure?: TextMeasure; textScale?: number } = {},
): TableHalvesFit | null {
  if (rowCount < MIN_ROWS_FOR_HALVES || !columns.length) return null;
  const fromStep = Math.max(1, options.fromStep ?? 1);
  if (fromStep > TABLE_FIT_STEPS.length) return null;
  const fit = planTablePrintFit(columns, (available - HALVES_GAP_PX) / 2, { fromStep, measure: options.measure, textScale: options.textScale });
  if (fit.kind !== "fit" || !fit.fits) return null;
  return { fontPx: fit.fontPx, paddingPx: fit.paddingPx, widths: fit.widths, step: fit.step };
}

/* ── The calculation memory ───────────────────────────────────────── */

/** Width the memory's tables print in, in px, less the room between halves: its paper is narrower than its screen. */
const MEMORY_HALF_PX = (704 - 16) / 2;
/** The letter of the memory's tables, and the smaller ones a half may take (its notes print at 8). */
const MEMORY_FONTS_PX = [9, 8.5, 8];
/** `px-1` either side and the rule. */
const MEMORY_CELL_ROOM_PX = 9;
/** Lines of the two halves a part holds, so each prints whole on a page: 60 rows go 30 and 30. */
export const MEMORY_LINES_PER_PART = 40;

/** The letter a long, narrow table of the memory takes to print in two halves, or null when it prints in one column. */
export function memoryHalvesFont(columns: Array<{ header: string; cells: string[] }>, rowCount: number): number | null {
  if (rowCount < MIN_ROWS_FOR_HALVES) return null;
  const em = columns.map(({ header, cells }) => Math.max(
    ...header.split(/\s+/).map((word) => textWidthEm(word, true)),
    ...cells.map((cell) => textWidthEm(cell, false)),
  ));
  return MEMORY_FONTS_PX.find((font) => em.reduce((sum, value) => sum + value * font + MEMORY_CELL_ROOM_PX, 0) <= MEMORY_HALF_PX) ?? null;
}

/** The lines of each part of a halved table of the memory. */
export function memoryPages(lines: number): Array<{ from: number; to: number }> {
  return Array.from({ length: Math.ceil(lines / MEMORY_LINES_PER_PART) }, (_, index) => ({
    from: index * MEMORY_LINES_PER_PART,
    to: Math.min(lines, (index + 1) * MEMORY_LINES_PER_PART),
  }));
}

/** A run of steps shorter than this joins the steps around it. */
const MIN_STEP_RUN = 8;
/** The steps of a group: 60 go 30 and 30. */
export const MAX_STEPS_PER_GROUP = 60;

/** "Residuo, comparable 12", "Factor de edad T-1": a step that repeats for each comparable, construction or installation. */
const repeats = (label: string) => /,\s*comparable\s+\S+$|\s\S*\d+$/i.test(label.trim());

/**
 * The steps of an approach in the groups the memory prints, in their order:
 * the ones that repeat for each comparable or item apart from the others, so
 * thirty residuals go fifteen and fifteen, and none longer than sixty.
 */
export function memoryStepGroups(labels: string[]): Array<{ from: number; to: number }> {
  const runs: Array<{ from: number; to: number; repeats: boolean }> = [];
  labels.forEach((label, index) => {
    const last = runs.at(-1);
    if (last && last.repeats === repeats(label)) last.to = index + 1;
    else runs.push({ from: index, to: index + 1, repeats: repeats(label) });
  });
  const groups: Array<{ from: number; to: number }> = [];
  for (const run of runs) {
    const last = groups.at(-1);
    if (last && (run.to - run.from < MIN_STEP_RUN || last.to - last.from < MIN_STEP_RUN)) last.to = run.to;
    else groups.push({ from: run.from, to: run.to });
  }
  return groups.flatMap(({ from, to }) => Array.from({ length: Math.ceil((to - from) / MAX_STEPS_PER_GROUP) }, (_, part) => ({
    from: from + part * MAX_STEPS_PER_GROUP,
    to: Math.min(to, from + (part + 1) * MAX_STEPS_PER_GROUP),
  })));
}
