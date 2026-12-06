/**
 * Concept presentation configuration.
 *
 * Owned by the content container (Block or SubBlock/Apartado) or
 * individually by ContentLayoutColumnV2 cells.
 *
 * Controls the label/value alignment guide in Preview rendering.
 * The guide is a FIXED document-space pixel distance from the left edge
 * of the Concept cell. This ensures stability when cell width changes
 * (e.g. adding/removing a sibling Concept in the same row).
 *
 * Custom mode stores an OFFSET from the canonical default (120px).
 * effectiveGuidePx = DEFAULT_GUIDE_PX + offsetPx.
 *
 * Cascade: cell custom → container custom → canonical default (120px).
 *
 * Legacy valuations with undefined configuration use the canonical default.
 * Old percentage-based and absolute-px metadata are safely converted on read.
 */

/** Presentation mode: absent = default, custom = offset from default. */
export type ConceptPresentation = {
  mode?: "custom";
  /** Offset in px from DEFAULT_GUIDE_PX. Positive = rightward, negative = leftward. */
  labelGuideOffsetPx?: number;
  /**
   * Only on a block or subbloque: «Quitar huecos por columna» (videos 9.7,
   * 13:59 and 9.8, 01:44). The concepts of the columns named go one under
   * the other in their column, each with its own spacing, instead of waiting
   * for the tallest concept of their row: a concept of two lines no longer
   * leaves a blank line in the other column. Absent: row by row, as always.
   */
  columnGaps?: ColumnGaps;
};

/** The columns whose concepts flow on their own: one of them, or all. */
export type ColumnGaps = "left" | "center" | "right" | "all";

export const COLUMN_GAPS_CHOICES: ReadonlyArray<{ value: ColumnGaps | undefined; label: string }> = [
  { value: undefined, label: "No: cada renglón a la misma altura" },
  { value: "left", label: "Columna izquierda" },
  { value: "center", label: "Columna central" },
  { value: "right", label: "Columna derecha" },
  { value: "all", label: "Todas las columnas" },
];

export const isColumnGaps = (value: unknown): value is ColumnGaps => value === "left" || value === "center" || value === "right" || value === "all";

/** The container's presentation with «Quitar huecos por columna» set (undefined: off), its sangría kept. */
export function withColumnGaps(presentation: ConceptPresentation | undefined, columnGaps: ColumnGaps | undefined): ConceptPresentation | undefined {
  const { columnGaps: _previous, ...rest } = presentation ?? {};
  const next: ConceptPresentation = { ...rest, ...(columnGaps ? { columnGaps } : {}) };
  return Object.keys(next).length ? next : undefined;
}

/** The container's presentation with its sangría set (undefined: the default), «Quitar huecos» kept. */
export function withLabelGuide(presentation: ConceptPresentation | undefined, guide: ConceptPresentation | undefined): ConceptPresentation | undefined {
  return withColumnGaps(guide ? { mode: guide.mode, labelGuideOffsetPx: guide.labelGuideOffsetPx } : undefined, presentation?.columnGaps);
}

/**
 * Which columns of a row of `columnCount` flow on their own: the left one is
 * the first, the right one the last, the central one the middle of three.
 */
export function flowingColumns(columnGaps: ColumnGaps | undefined, columnCount: number): boolean[] {
  return Array.from({ length: columnCount }, (_, index) => {
    if (!columnGaps || columnCount < 2) return false;
    if (columnGaps === "all") return true;
    if (columnGaps === "left") return index === 0;
    if (columnGaps === "right") return index === columnCount - 1;
    return columnCount === 3 && index === 1;
  });
}

/* ── Canonical constants ────────────────────────────────────────── */

/**
 * Default guide position in document-space pixels.
 *
 * Derived from the original theme grid minimum label column width:
 * minmax(120px, 0.9fr) established 120px as the natural label boundary.
 * This produces a balanced label/value split in 2-column rows.
 */
export const DEFAULT_GUIDE_PX = 120;

/** Narrowest label column: the label never runs past the start of its cell. */
const MIN_GUIDE_PX = 24;

/**
 * Minimum offset from default: negative moves the labels to the left (the
 * numbers of a list of consideraciones), down to the narrowest column.
 */
export const MIN_OFFSET_PX = MIN_GUIDE_PX - DEFAULT_GUIDE_PX;

/**
 * Maximum offset from default.
 * Derived from MAX absolute guide (260px) - DEFAULT (120px) = 140px.
 */
export const MAX_OFFSET_PX = 140;

/* ── Legacy constants (for backward compat) ──────────────────────── */

/** Canonical page content width used for legacy % → px conversion. */
const LEGACY_PAGE_CONTENT_WIDTH = 690;

/* ── Resolver ────────────────────────────────────────────────────── */

/**
 * Resolve the effective label guide position in document-space pixels.
 *
 * - undefined / no mode → DEFAULT_GUIDE_PX (120)
 * - mode=custom, offset present → DEFAULT_GUIDE_PX + offset, clamped
 * - mode=custom, offset missing → DEFAULT_GUIDE_PX
 * - legacy absolute px (labelGuidePx) → converted to offset
 * - legacy percentage → converted to absolute px, then to offset
 * - malformed → DEFAULT_GUIDE_PX
 */
export function resolveConceptLabelGuide(presentation: ConceptPresentation | undefined): number {
  if (!presentation) return DEFAULT_GUIDE_PX;

  // New model: mode=custom with offset
  if (presentation.mode === "custom") {
    const offset = presentation.labelGuideOffsetPx;
    if (typeof offset === "number" && Number.isFinite(offset)) {
      const clamped = Math.min(MAX_OFFSET_PX, Math.max(MIN_OFFSET_PX, Math.round(offset)));
      return DEFAULT_GUIDE_PX + clamped;
    }
    return DEFAULT_GUIDE_PX;
  }

  // Legacy V3: mode=custom with absolute labelGuidePx → convert to offset
  // @ts-expect-error — legacy field check
  if (presentation.labelGuidePx != null) {
    // @ts-expect-error — legacy field check
    const absolutePx = presentation.labelGuidePx;
    if (typeof absolutePx === "number" && Number.isFinite(absolutePx)) {
      const offset = absolutePx - DEFAULT_GUIDE_PX;
      const clamped = Math.min(MAX_OFFSET_PX, Math.max(MIN_OFFSET_PX, Math.round(offset)));
      return DEFAULT_GUIDE_PX + clamped;
    }
    return DEFAULT_GUIDE_PX;
  }

  // Legacy model: labelGuidePreset + labelGuidePercent
  // @ts-expect-error — legacy field check
  const preset = presentation.labelGuidePreset;
  if (preset === "custom") {
    // @ts-expect-error — legacy field check
    const rawPercent = presentation.labelGuidePercent;
    if (typeof rawPercent === "number" && Number.isFinite(rawPercent)) {
      const absolutePx = Math.round(LEGACY_PAGE_CONTENT_WIDTH * (rawPercent / 100));
      const offset = absolutePx - DEFAULT_GUIDE_PX;
      const clamped = Math.min(MAX_OFFSET_PX, Math.max(MIN_OFFSET_PX, Math.round(offset)));
      return DEFAULT_GUIDE_PX + clamped;
    }
    return DEFAULT_GUIDE_PX;
  }

  // Legacy preset (compact/normal/wide) → convert to absolute px, then offset
  const legacyPxMap: Record<string, number> = {
    compact: Math.round(LEGACY_PAGE_CONTENT_WIDTH * 0.36),
    normal: Math.round(LEGACY_PAGE_CONTENT_WIDTH * 0.42),
    wide: Math.round(LEGACY_PAGE_CONTENT_WIDTH * 0.48),
  };
  if (typeof preset === "string" && preset in legacyPxMap) {
    const absolutePx = legacyPxMap[preset];
    const offset = absolutePx - DEFAULT_GUIDE_PX;
    const clamped = Math.min(MAX_OFFSET_PX, Math.max(MIN_OFFSET_PX, Math.round(offset)));
    return DEFAULT_GUIDE_PX + clamped;
  }

  return DEFAULT_GUIDE_PX;
}

/**
 * Resolve the effective label guide for a specific content layout cell.
 *
 * Cascade: cell custom → container custom → canonical default.
 *
 * @param cellPresentation - Optional per-cell override from ContentLayoutColumnV2
 * @param containerPresentation - Container-level default from Block/SubBlock
 */
export function resolveCellConceptGuide(
  cellPresentation: ConceptPresentation | undefined,
  containerPresentation: ConceptPresentation | undefined,
): number {
  // Cell custom override wins — but only if it has a valid offset
  if (cellPresentation?.mode === "custom" && typeof cellPresentation.labelGuideOffsetPx === "number" && Number.isFinite(cellPresentation.labelGuideOffsetPx)) {
    return resolveConceptLabelGuide(cellPresentation);
  }
  // Fall back to container default
  return resolveConceptLabelGuide(containerPresentation);
}

/**
 * The grid columns of a concept for a guide: the label column, then the value.
 * A guide moved left of the default is for short labels (the numbers of a
 * list); a longer word there widens its column instead of running over the value.
 */
export function labelGuideColumns(guidePx: number, options: { roomForValue?: boolean } = {}): string {
  // Print rule 6: in a narrow column (one of three) the label takes at most half of it, so the value never runs past the
  // page's edge (video 9.16, 01:34: «Cifra en letras» cut at the margin).
  const guide = options.roomForValue ? `min(${guidePx}px, 50%)` : `${guidePx}px`;
  const labelColumn = guidePx < DEFAULT_GUIDE_PX ? `minmax(${guide}, min-content)` : guide;
  return `${labelColumn} minmax(0, 1fr)`;
}

/**
 * Clamp a guide px value to the allowed range, accounting for cell width.
 * Returns the clamped value without mutating persisted state.
 */
export function clampGuidePx(guidePx: number, cellWidth: number): number {
  const minWidthForValue = 80; // minimum space for the value column
  const maxAllowed = Math.max(DEFAULT_GUIDE_PX, cellWidth - minWidthForValue);
  return Math.min(maxAllowed, Math.max(DEFAULT_GUIDE_PX, Math.round(guidePx)));
}

/* ── Cell presentation operations ────────────────────────────────── */

import type { ContentLayout } from "@/features/valuations/model";

/**
 * Update the conceptPresentation on a specific column in a ContentLayout.
 * Returns a new layout — never mutates input.
 */
export function setColumnPresentation(
  layout: ContentLayout,
  columnId: string,
  presentation: ConceptPresentation,
): ContentLayout {
  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((col) =>
        col.id === columnId
          ? { ...col, conceptPresentation: presentation }
          : col,
      ),
    })),
  };
}

/**
 * Clear the conceptPresentation on a specific column (restore inheritance).
 * Returns a new layout — never mutates input.
 */
export function clearColumnPresentation(
  layout: ContentLayout,
  columnId: string,
): ContentLayout {
  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((col) => {
        if (col.id !== columnId) return col;
        const rest = { ...col };
        delete rest.conceptPresentation;
        return rest;
      }),
    })),
  };
}

/**
 * Clear conceptPresentation from all Concept cells in a ContentLayout.
 *
 * Only clears columns whose first item is type="concept".
 * Preserves Image/Table column metadata, row/column IDs, items, and ordering.
 * Returns a new layout — never mutates input.
 */
/**
 * The offset typed in the "Sangría" box, as a whole number of pixels within
 * the allowed range; null while what is typed is not a number.
 */
export function parseIndentOffset(text: string): number | null {
  const trimmed = text.trim().replace(/\s*px$/i, "");
  if (!/^[+-]?\d+(?:[.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(",", "."));
  return Math.min(MAX_OFFSET_PX, Math.max(MIN_OFFSET_PX, Math.round(value)));
}

/**
 * The cells of the chosen concepts with the same "Sangría" (from
 * "Seleccionar conceptos"); undefined puts back the default.
 */
export function setConceptCellsPresentation(
  layout: ContentLayout,
  conceptIds: ReadonlySet<string>,
  presentation: ConceptPresentation | undefined,
): ContentLayout {
  if (!presentation) return clearConceptCellPresentations(layout, conceptIds);
  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((col) =>
        col.items.some((ref) => ref.type === "concept" && conceptIds.has(ref.id))
          ? { ...col, conceptPresentation: presentation }
          : col,
      ),
    })),
  };
}

export function clearConceptCellPresentations(
  layout: ContentLayout,
  conceptIds: ReadonlySet<string>,
): ContentLayout {
  return {
    ...layout,
    rows: layout.rows.map((row) => ({
      ...row,
      columns: row.columns.map((col) => {
        // Only clear columns that contain a Concept item
        const hasConcept = col.items.some((ref) => ref.type === "concept" && conceptIds.has(ref.id));
        if (!hasConcept || !col.conceptPresentation) return col;
        const rest = { ...col };
        delete rest.conceptPresentation;
        return rest;
      }),
    })),
  };
}
