/**
 * How the heights, the frame and the lines of "Formato de la tabla" print
 * (videos 9.2 and 9.3): the appraiser makes a table of his own as thin as the
 * ones of the income approach, or any table roomier. What was not chosen
 * keeps the classes the table always printed with.
 *
 * Pure: no React, no side effects.
 */
import type { TableFrame, TableRowHeight, TableRules } from "./table";

/** Room over and under the text of a cell and its line: classes, and the least height when it was given in px. */
export type CellHeight = { className: string; minHeight?: number };

const HEADER: Record<Exclude<TableRowHeight, number>, string> = {
  compact: "py-px leading-[1.15]",
  normal: "py-1",
  wide: "py-2.5",
};

const BODY: Record<Exclude<TableRowHeight, number>, string> = {
  compact: "py-[0.5px]",
  normal: "py-1",
  wide: "py-2.5",
};

export function headerCellHeight(height: TableRowHeight | undefined, compact: boolean): CellHeight {
  if (typeof height === "number") return { className: "py-px leading-[1.15]", minHeight: height };
  return { className: HEADER[height ?? (compact ? "compact" : "normal")] };
}

/** `thin`: a row the calculation prints thinner still in a tight table (the «calificación» ones of the rate table). */
export function bodyCellHeight(height: TableRowHeight | undefined, compact: boolean, thin: boolean): CellHeight {
  if (typeof height === "number") return { className: thin ? "py-0" : "py-[0.5px]", minHeight: height };
  const asked = height ?? (compact ? "compact" : "normal");
  return { className: asked === "compact" && thin ? "py-0" : BODY[asked] };
}

// Whole pixels: the browser and the PDF round a border down.
const WIDTH_PX: Record<TableFrame, number> = { none: 0, thin: 1, medium: 2, thick: 3 };

/** The frame around the table as a CSS border; undefined, the table's own. */
export const frameBorder = (frame: TableFrame | undefined): string | undefined =>
  frame === undefined ? undefined : frame === "none" ? "none" : `${WIDTH_PX[frame]}px solid var(--doc-rule, #A9BCD6)`;

/** The width of the lines between rows, in px; undefined, the table's own. */
export const ruleWidth = (rules: TableRules | undefined): number | undefined => (rules === undefined ? undefined : WIDTH_PX[rules]);

/** A row of the editor in the same proportions, always tall enough to be clicked. */
export const EDITOR_ROW_PX: Record<Exclude<TableRowHeight, number>, number> = { compact: 22, normal: 28, wide: 40 };
export const editorRowPx = (height: TableRowHeight | undefined): number | undefined =>
  height === undefined ? undefined : typeof height === "number" ? Math.max(EDITOR_ROW_PX.compact, height) : EDITOR_ROW_PX[height];

/* ── What the controls offer ──────────────────────────────────────── */

export const ROW_HEIGHT_OPTIONS = [
  { value: "compact", label: "Compacto" },
  { value: "normal", label: "Normal" },
  { value: "wide", label: "Amplio" },
] as const;

export const FRAME_OPTIONS = [
  { value: "none", label: "Sin marco" },
  { value: "thin", label: "Delgado" },
  { value: "medium", label: "Medio" },
  { value: "thick", label: "Grueso" },
] as const;

export const RULE_OPTIONS = [
  { value: "none", label: "Sin líneas" },
  { value: "thin", label: "Delgadas" },
  { value: "medium", label: "Medias" },
  { value: "thick", label: "Gruesas" },
] as const;

/** The height a number field starts with when "Otro valor" is chosen. */
export const DEFAULT_CUSTOM_ROW_HEIGHT = 18;
