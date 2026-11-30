import type {
  Block,
  Concept,
  ContentLayoutColumnV2,
  ContentLayoutItemRef,
  ContentLayoutRowV2,
  ContentLayout,
  Apartado,
} from "../model";

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

/** Maximum number of columns allowed per row. */
export const CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW = 3;

/* ------------------------------------------------------------------ */
/*  Column ID repair                                                   */
/* ------------------------------------------------------------------ */

/**
 * Return `id` when it is still free, otherwise a deterministic variant of it
 * that is. The returned ID is recorded in `usedIds`.
 */
function claimUniqueId(id: string, usedIds: Set<string>, position: number): string {
  let candidate = id;
  if (usedIds.has(candidate)) {
    candidate = `${id}-dup-${position}`;
    let attempt = 1;
    while (usedIds.has(candidate)) {
      candidate = `${id}-dup-${position}-${attempt}`;
      attempt++;
    }
  }
  usedIds.add(candidate);
  return candidate;
}

/**
 * Ensure the column IDs of a row are unique across the WHOLE layout.
 *
 * `usedIds` holds the column IDs already taken by previous rows. The first
 * column that carries an ID keeps it; later duplicates (in this row or in a
 * previous one) receive deterministic collision-free IDs derived from their
 * position. All business content (items) is preserved.
 *
 * Column IDs are the identity the editor drags by: two columns sharing one
 * make a drag move the wrong item. Never mutates input.
 */
function ensureUniqueColumnIds(
  columns: ContentLayoutColumnV2[],
  usedIds: Set<string>,
): ContentLayoutColumnV2[] {
  return columns.map((col, index) => {
    const id = claimUniqueId(col.id, usedIds, index);
    return id === col.id ? col : { ...col, id };
  });
}

/* ------------------------------------------------------------------ */
/*  Type guard                                                         */
/* ------------------------------------------------------------------ */

/**
 * Type guard: returns true if `value` is a structurally plausible ContentLayout.
 *
 * Checks the overall shape:
 *  - `value` is a non-null object
 *  - `version` is exactly `2`
 *  - `rows` is an array
 *  - Each row is an object with `columns` array
 *  - Each column is an object with `items` array
 *
 * Does NOT enforce:
 *  - non-empty ids (normalization handles that)
 *  - max-columns (normalization handles that)
 *  - valid ref types (normalization handles that)
 *
 * This is a shape detector, not a strict validator. Use
 * normalizeContentLayout for full validation and cleanup.
 */
export function isContentLayout(value: unknown): value is ContentLayout {
  if (!value || typeof value !== "object") return false;
  const obj = value as Record<string, unknown>;
  if (obj.version !== 2) return false;
  if (!Array.isArray(obj.rows)) return false;

  for (const row of obj.rows) {
    if (!row || typeof row !== "object") return false;
    const r = row as Record<string, unknown>;
    if (!Array.isArray(r.columns)) return false;

    for (const col of r.columns) {
      if (!col || typeof col !== "object") return false;
      const c = col as Record<string, unknown>;
      if (!Array.isArray(c.items)) return false;
    }
  }

  return true;
}

/* ------------------------------------------------------------------ */
/*  Deterministic ID strategy                                          */
/* ------------------------------------------------------------------ */

/**
 * Deterministic ID for a V2 row.
 *
 * Strategy: `r-{ rowIndex }` (0-indexed).
 *
 * - Deterministic: same input order → same row indices → same IDs.
 * - Collision-safe: each row gets a unique index.
 * - Generic: no section/block-specific information.
 * - Stable across repeated conversions of identical input.
 */
function deterministicRowId(rowIndex: number): string {
  return `r-${rowIndex}`;
}

/**
 * Deterministic ID for a V2 column.
 *
 * Strategy: `c-{ rowIndex }-{ colIndex }` (0-indexed).
 *
 * - Deterministic: same input order → same indices → same IDs.
 * - Collision-safe: (rowIndex, colIndex) pair is unique.
 * - Generic: no section/block-specific information.
 * - Stable across repeated conversions of identical input.
 */
function deterministicColumnId(rowIndex: number, colIndex: number): string {
  return `c-${rowIndex}-${colIndex}`;
}

/* ------------------------------------------------------------------ */
/*  Bootstrap from the content arrays                                  */
/* ------------------------------------------------------------------ */

/** A container that owns separate concept/image/table arrays. */
type ContentContainer = Pick<Block | Apartado, "concepts" | "images" | "tables"> & {
  contentLayout?: ContentLayout;
};

/** Width of the 12-unit grid used to pack bootstrapped rows. */
const BOOTSTRAP_GRID_WIDTH = 12;

type BootstrapEntry = { ref: ContentLayoutItemRef; width: number };

/**
 * Initial width of each item on the 12-unit grid, derived from its
 * metadata: full-width concepts 12, other concepts 6; full-width images 12,
 * other images 8; tables always 12.
 */
function collectBootstrapEntries(container: ContentContainer): BootstrapEntry[] {
  const entries: BootstrapEntry[] = [];
  for (const concept of container.concepts) {
    entries.push({
      ref: { type: "concept", id: concept.id },
      width: concept.layoutSpan === "full" ? 12 : 6,
    });
  }
  for (const table of container.tables) {
    entries.push({ ref: { type: "table", id: table.id }, width: 12 });
  }
  for (const image of container.images) {
    entries.push({
      ref: { type: "image", id: image.id },
      width: image.layoutWidth === "full" ? 12 : 8,
    });
  }
  return entries;
}

/**
 * Build the initial ContentLayout for a container that has no stored layout.
 *
 *  1. Items are taken in type order: concepts → tables → images
 *     (disabled items included, to preserve identity).
 *  2. Items are packed into rows in that order: an item joins the current
 *     row while the row has fewer than CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW
 *     columns and its width still fits the 12-unit grid; otherwise it
 *     starts a new row.
 *  3. Each item becomes a single-item column.
 *
 * Row and column IDs are deterministic:
 *  - Row: `r-{rowIndex}`
 *  - Column: `c-{rowIndex}-{colIndex}`
 *
 * An empty container returns `{ version: 2, rows: [] }`.
 * Never mutates the input container.
 */
export function bootstrapContentLayout(container: ContentContainer): ContentLayout {
  const packed: ContentLayoutItemRef[][] = [];
  let current: ContentLayoutItemRef[] = [];
  let usedWidth = 0;

  for (const { ref, width } of collectBootstrapEntries(container)) {
    const fits =
      current.length < CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW &&
      usedWidth + width <= BOOTSTRAP_GRID_WIDTH;
    if (!fits && current.length > 0) {
      packed.push(current);
      current = [];
      usedWidth = 0;
    }
    current.push(ref);
    usedWidth += width;
  }
  if (current.length > 0) packed.push(current);

  const rows: ContentLayoutRowV2[] = packed.map((refs, rowIndex) => ({
    id: deterministicRowId(rowIndex),
    columns: refs.map((ref, colIndex) => ({
      id: deterministicColumnId(rowIndex, colIndex),
      items: [ref],
    })),
  }));

  return { version: 2, rows };
}

/* ------------------------------------------------------------------ */
/*  Normalization                                                      */
/* ------------------------------------------------------------------ */

/**
 * Normalize a ContentLayout:
 *
 *  - Never mutates input.
 *  - Removes malformed rows (missing/empty id).
 *  - Removes malformed columns (missing/empty id).
 *  - Removes malformed item refs (missing type or id).
 *  - Removes duplicate content refs globally (keeps first occurrence).
 *  - Removes empty columns (after ref cleanup).
 *  - Removes empty rows (after column cleanup).
 *  - Enforces maximum CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW columns per row.
 *    Overflow columns are split into additional rows preserving order.
 *  - If a column contains multiple valid refs, keeps only the first
 *    (multi-item columns not yet implemented).
 */
export function normalizeContentLayout(layout: ContentLayout): ContentLayout {
  const seen = new Set<string>();
  const usedColumnIds = new Set<string>();
  const usedRowIds = new Set<string>();
  const normalizedRows: ContentLayoutRowV2[] = [];

  for (const row of layout.rows) {
    // Validate row
    if (!row || typeof row !== "object") continue;
    if (typeof row.id !== "string" || !row.id) continue;
    if (!Array.isArray(row.columns)) continue;

    const normalizedColumns: ContentLayoutColumnV2[] = [];

    for (const col of row.columns) {
      // Validate column
      if (!col || typeof col !== "object") continue;
      if (typeof col.id !== "string" || !col.id) continue;
      if (!Array.isArray(col.items)) continue;

      // Validate and deduplicate item refs
      const validRefs: ContentLayoutItemRef[] = [];
      for (const ref of col.items) {
        if (!ref || typeof ref !== "object") continue;
        const r = ref as Record<string, unknown>;
        if (r.type !== "concept" && r.type !== "image" && r.type !== "table") continue;
        if (typeof r.id !== "string" || !r.id) continue;

        const refKey = `${r.type}:${r.id}`;
        if (seen.has(refKey)) continue; // duplicate globally
        seen.add(refKey);

        validRefs.push({ type: r.type as ContentLayoutItemRef["type"], id: r.id as string });
      }

      // Keep only first valid ref (multi-item columns not yet implemented)
      if (validRefs.length > 0) {
        normalizedColumns.push({
          id: col.id,
          items: [validRefs[0]],
          ...(col.conceptPresentation ? { conceptPresentation: col.conceptPresentation } : {}),
        });
      }
      // Empty column after cleanup → removed
    }

    // Enforce max columns per row — split overflow into additional rows
    if (normalizedColumns.length === 0) continue;

    // Repair any duplicate column IDs (preserves all business content)
    const repairedColumns = ensureUniqueColumnIds(normalizedColumns, usedColumnIds);

    const totalChunks = Math.ceil(repairedColumns.length / CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
    for (let offset = 0; offset < repairedColumns.length; offset += CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW) {
      const chunk = repairedColumns.slice(offset, offset + CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
      const chunkIdx = Math.floor(offset / CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
      const id = totalChunks === 1 ? row.id : `${row.id}-split-${chunkIdx}`;
      normalizedRows.push({ id: claimUniqueId(id, usedRowIds, normalizedRows.length), columns: chunk, ...rowTagStyle(row, chunk) });
    }
  }

  return { version: 2, rows: normalizedRows };
}

/**
 * A row keeps its data-label style ("Renglón"): whether it prints that way
 * is decided by `rowPrintsAsTags` with what the row holds when it prints.
 */
function rowTagStyle(row: { tagStyle?: unknown }, columns: ContentLayoutColumnV2[]): Pick<ContentLayoutRowV2, "tagStyle"> {
  const style = row.tagStyle;
  if ((style !== "white" && style !== "shaded") || columns.length < 1) return {};
  return { tagStyle: style };
}

/**
 * Whether a row prints its concepts as data labels ("Renglón: Etiquetas"):
 * it has the style and holds only concepts, one alone or several side by
 * side, short or long texts alike. The editor and the printed document ask
 * the same question, so what is chosen in the editor is what prints.
 */
export function rowPrintsAsTags(tagStyle: ContentLayoutRowV2["tagStyle"], items: ReadonlyArray<Pick<ContentLayoutItemRef, "type">>): boolean {
  return Boolean(tagStyle) && items.length > 0 && items.every((item) => item.type === "concept");
}

/** The layout with the rows that hold any of the concepts printed in the style ("Renglón" of the selection and the right-click menu). */
export function setConceptRowsTagStyle(layout: ContentLayout, conceptIds: Iterable<string>, tagStyle: ContentLayoutRowV2["tagStyle"]): ContentLayout {
  const chosen = new Set(conceptIds);
  return layout.rows
    .filter((row) => row.columns.some((column) => column.items.some((item) => item.type === "concept" && chosen.has(item.id))))
    .reduce((next, row) => setContentRowTagStyle(next, row.id, tagStyle), layout);
}

/** The row with its concepts printed as data labels, white or shaded; undefined prints them as columns again. */
export function setContentRowTagStyle(layout: ContentLayout, rowId: string, tagStyle: ContentLayoutRowV2["tagStyle"]): ContentLayout {
  return {
    ...layout,
    rows: layout.rows.map((row) => {
      if (row.id !== rowId) return row;
      if (tagStyle) return { ...row, tagStyle };
      const { tagStyle: _removed, ...rest } = row;
      return rest;
    }),
  };
}

/* ------------------------------------------------------------------ */
/*  V2 Reconciliation                                                  */
/* ------------------------------------------------------------------ */

/**
 * Collect the IDs from the container's live content arrays into Sets.
 */
function buildLiveIdSets(container: ContentContainer) {
  return {
    conceptIds: new Set(container.concepts.map((c) => c.id)),
    tableIds: new Set(container.tables.map((t) => t.id)),
    imageIds: new Set(container.images.map((img) => img.id)),
  };
}

/**
 * Check whether a ref points to a live item in the container.
 */
function isRefLive(
  ref: ContentLayoutItemRef,
  live: { conceptIds: Set<string>; tableIds: Set<string>; imageIds: Set<string> },
): boolean {
  const idSet =
    ref.type === "concept" ? live.conceptIds : ref.type === "table" ? live.tableIds : live.imageIds;
  return idSet.has(ref.id);
}

/**
 * Reconcile a ContentLayout against the live container.
 *
 * Rules:
 *  - Remove stale refs (ID no longer in container's live arrays).
 *  - Remove duplicate refs globally (keep first occurrence).
 *  - Preserve existing row/column order for every surviving ref.
 *  - Remove empty columns (after ref cleanup).
 *  - Remove empty rows (after column cleanup).
 *  - Enforce max 3 columns per row (split overflow).
 *  - Do NOT destroy existing user row structure.
 *  - Never mutates the input.
 */
export function reconcileContentLayout(
  container: ContentContainer,
  layout: ContentLayout,
): ContentLayout {
  const live = buildLiveIdSets(container);
  const seen = new Set<string>();
  const usedColumnIds = new Set<string>();
  const usedRowIds = new Set<string>();
  const reconciledRows: ContentLayoutRowV2[] = [];

  for (const row of layout.rows) {
    if (!row || typeof row !== "object") continue;
    if (typeof row.id !== "string" || !row.id) continue;
    if (!Array.isArray(row.columns)) continue;

    const reconciledColumns: ContentLayoutColumnV2[] = [];

    for (const col of row.columns) {
      if (!col || typeof col !== "object") continue;
      if (typeof col.id !== "string" || !col.id) continue;
      if (!Array.isArray(col.items)) continue;

      // Keep only valid, live, non-duplicate refs
      const validRefs: ContentLayoutItemRef[] = [];
      for (const ref of col.items) {
        if (!ref || typeof ref !== "object") continue;
        const r = ref as Record<string, unknown>;
        if (r.type !== "concept" && r.type !== "image" && r.type !== "table") continue;
        if (typeof r.id !== "string" || !r.id) continue;

        const typedRef: ContentLayoutItemRef = {
          type: r.type as ContentLayoutItemRef["type"],
          id: r.id as string,
        };

        const refKey = `${typedRef.type}:${typedRef.id}`;
        if (seen.has(refKey)) continue; // duplicate globally
        if (!isRefLive(typedRef, live)) continue; // stale

        seen.add(refKey);
        validRefs.push(typedRef);
      }

      // Keep only first valid ref (multi-item columns not yet implemented)
      if (validRefs.length > 0) {
        reconciledColumns.push({
          id: col.id,
          items: [validRefs[0]],
          ...(col.conceptPresentation ? { conceptPresentation: col.conceptPresentation } : {}),
        });
      }
    }

    // Enforce max columns per row — split overflow into additional rows
    if (reconciledColumns.length === 0) continue;

    // Repair any duplicate column IDs (preserves all business content)
    const repairedReconciledColumns = ensureUniqueColumnIds(reconciledColumns, usedColumnIds);

    const totalChunks = Math.ceil(repairedReconciledColumns.length / CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
    for (let offset = 0; offset < repairedReconciledColumns.length; offset += CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW) {
      const chunk = repairedReconciledColumns.slice(offset, offset + CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
      const chunkIdx = Math.floor(offset / CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW);
      // Only add split suffix when a row is actually split into multiple chunks
      const id = totalChunks === 1 ? row.id : `${row.id}-split-${chunkIdx}`;
      reconciledRows.push({ id: claimUniqueId(id, usedRowIds, reconciledRows.length), columns: chunk, ...rowTagStyle(row, chunk) });
    }
  }

  return { version: 2, rows: reconciledRows };
}

/* ------------------------------------------------------------------ */
/*  Missing content detection                                          */
/* ------------------------------------------------------------------ */

/**
 * Collect live content refs from the container that are not referenced
 * in the given reconciled layout. Returns them in type order:
 * concepts → tables → images.
 */
function collectMissingRefs(
  container: ContentContainer,
  referencedRefs: Set<string>,
): ContentLayoutItemRef[] {
  const missing: ContentLayoutItemRef[] = [];

  for (const concept of container.concepts) {
    const key = `concept:${concept.id}`;
    if (!referencedRefs.has(key)) {
      missing.push({ type: "concept", id: concept.id });
    }
  }
  for (const table of container.tables) {
    const key = `table:${table.id}`;
    if (!referencedRefs.has(key)) {
      missing.push({ type: "table", id: table.id });
    }
  }
  for (const image of container.images) {
    const key = `image:${image.id}`;
    if (!referencedRefs.has(key)) {
      missing.push({ type: "image", id: image.id });
    }
  }

  return missing;
}

/* ------------------------------------------------------------------ */
/*  Append missing content                                             */
/* ------------------------------------------------------------------ */

/**
 * Find the highest row index from existing `r-{n}` IDs.
 * Returns -1 if no rows exist or no IDs match the pattern.
 */
function findMaxRowIndex(rows: ContentLayoutRowV2[]): number {
  let max = -1;
  for (const row of rows) {
    const match = /^r-(\d+)$/.exec(row.id);
    if (match) {
      const idx = parseInt(match[1], 10);
      if (idx > max) max = idx;
    }
  }
  return max;
}

/**
 * Append missing live content to a reconciled V2 layout.
 *
 * Strategy:
 *  - For each missing ref (in type order: concepts → tables → images):
 *    - If the last row has fewer than 3 columns, add a new column there.
 *    - Otherwise, create a new row with one column.
 *  - Preserves all existing row/column structure.
 *  - Generated row IDs use an offset from the highest existing row index
 *    and generated column IDs skip every ID already in the layout: column
 *    IDs travel with their column when it is moved, so a position-based ID
 *    may already belong to a column that now lives somewhere else.
 *  - Never mutates the input.
 */
export function appendMissingContentToV2(
  container: ContentContainer,
  layout: ContentLayout,
): ContentLayout {
  const live = buildLiveIdSets(container);

  // Collect all currently referenced refs
  const referencedRefs = new Set<string>();
  for (const row of layout.rows) {
    if (!row || !Array.isArray(row.columns)) continue;
    for (const col of row.columns) {
      if (!col || !Array.isArray(col.items)) continue;
      for (const ref of col.items) {
        if (ref && typeof ref === "object") {
          const r = ref as Record<string, unknown>;
          if (
            (r.type === "concept" || r.type === "image" || r.type === "table") &&
            typeof r.id === "string" && r.id
          ) {
            referencedRefs.add(`${r.type}:${r.id}`);
          }
        }
      }
    }
  }

  const missing = collectMissingRefs(container, referencedRefs);
  if (missing.length === 0) return layout;

  // Determine offset for new row IDs to avoid collisions
  const maxExistingRowIdx = findMaxRowIndex(layout.rows);
  let nextRowIdx = maxExistingRowIdx + 1;

  const usedColumnIds = new Set<string>();
  for (const row of layout.rows) {
    if (!row || !Array.isArray(row.columns)) continue;
    for (const col of row.columns) {
      if (col && typeof col.id === "string") usedColumnIds.add(col.id);
    }
  }

  // Build new rows — start with a shallow copy
  const resultRows: ContentLayoutRowV2[] = layout.rows.map((row) => ({
    ...row,
    columns: row.columns.map((col) => ({
      ...col,
      items: [...col.items],
    })),
  }));

  for (const ref of missing) {
    // Check that the ref is actually live
    if (!isRefLive(ref, live)) continue;

    if (resultRows.length > 0) {
      const lastRow = resultRows[resultRows.length - 1];
      if (lastRow.columns.length < CONTENT_LAYOUT_V2_MAX_COLUMNS_PER_ROW) {
        // Fill last row — use the row's own index from resultRows, not length
        const lastRowIdx = resultRows.length - 1;
        lastRow.columns.push({
          id: claimUniqueId(
            deterministicColumnId(lastRowIdx, lastRow.columns.length),
            usedColumnIds,
            lastRow.columns.length,
          ),
          items: [ref],
        });
        continue;
      }
    }

    // Create new row — use nextRowIdx for both row ID and column ID
    const newRowRowIdx = nextRowIdx;
    const newRow: ContentLayoutRowV2 = {
      id: deterministicRowId(nextRowIdx++),
      columns: [
        {
          id: claimUniqueId(deterministicColumnId(newRowRowIdx, 0), usedColumnIds, 0),
          items: [ref],
        },
      ],
    };
    resultRows.push(newRow);
  }

  return { version: 2, rows: resultRows };
}

/* ------------------------------------------------------------------ */
/*  Concepts that print one under the other                            */
/* ------------------------------------------------------------------ */

const OWN_ROW_KEY = /^conclusion:(approach:|value$|words$)/;

/**
 * The resumen de valores and the concluded value with its words print one
 * under the other, in their own format: the editor shows each in a row of
 * its own too, wherever it was dropped (video 8.16, 10:25: «que sea coherente
 * como lo estoy viendo aquí y acá»).
 */
function printsOnItsOwnRow(concept: Pick<Concept, "id" | "calculationKey">): boolean {
  return concept.id.startsWith("conclusion-resumen-") || OWN_ROW_KEY.test(concept.calculationKey ?? "");
}

/** The layout with those concepts alone in their row, in the order they had; the same layout when they already are. */
export function withOwnRowConcepts(concepts: ReadonlyArray<Pick<Concept, "id" | "calculationKey">>, layout: ContentLayout): ContentLayout {
  const alone = new Set(concepts.filter(printsOnItsOwnRow).map((concept) => concept.id));
  const isAlone = (column: ContentLayoutColumnV2) => column.items.some((item) => item.type === "concept" && alone.has(item.id));
  if (!alone.size || !layout.rows.some((row) => row.columns.length > 1 && row.columns.some(isAlone))) return layout;
  // A row split before and stored keeps its id: the ones split now never repeat it.
  const usedRowIds = new Set(layout.rows.map((row) => row.id));
  return {
    version: 2,
    rows: layout.rows.flatMap((row) => {
      if (row.columns.length < 2 || !row.columns.some(isAlone)) return [row];
      const groups: ContentLayoutColumnV2[][] = [];
      for (const column of row.columns) {
        const last = groups.at(-1);
        if (last && !isAlone(column) && !isAlone(last[0])) last.push(column);
        else groups.push([column]);
      }
      return groups.map((columns, index) => ({ ...row, id: index ? claimUniqueId(`${row.id}-own-${index}`, usedRowIds, index) : row.id, columns }));
    }),
  };
}

/* ------------------------------------------------------------------ */
/*  Canonical resolver                                                 */
/* ------------------------------------------------------------------ */

/**
 * Resolve the content layout for a container, always returning a
 * normalized ContentLayout.
 *
 * Behavior:
 *  1. If container.contentLayout is a valid ContentLayout:
 *     - Normalize it
 *     - Reconcile refs against the live container
 *     - Append any missing live content
 *  2. Otherwise (missing or malformed):
 *     - Bootstrap from the content arrays with bootstrapContentLayout()
 *
 * Always returns: { version: 2, rows: [...] }
 *
 * Preserves user row structure — does not rebuild existing layout.
 * Never mutates the input container or layout.
 */
export function resolveContentLayout(container: ContentContainer): ContentLayout {
  const { contentLayout } = container;

  if (isContentLayout(contentLayout)) {
    const normalized = normalizeContentLayout(contentLayout);
    const reconciled = reconcileContentLayout(container, normalized);
    return withOwnRowConcepts(container.concepts, appendMissingContentToV2(container, reconciled));
  }

  return withOwnRowConcepts(container.concepts, bootstrapContentLayout(container));
}

/**
 * The layout of a container right after the user adds `added` to it: what
 * was there keeps its place and the new item gets a row of its own at the end.
 *
 * `container` already holds the new item in its content array. Unlike the
 * resolver's fallback for content missing from a layout, which fills the last
 * row, a new item never lands beside another one.
 *
 * Never mutates the input.
 */
export function contentLayoutWithOwnRowFor<T extends ContentContainer>(
  container: T,
  added: ContentLayoutItemRef,
): ContentLayout {
  const isAdded = (item: { id: string }) => item.id === added.id;
  const previous = resolveContentLayout({
    ...container,
    concepts: added.type === "concept" ? container.concepts.filter((item) => !isAdded(item)) : container.concepts,
    tables: added.type === "table" ? container.tables.filter((item) => !isAdded(item)) : container.tables,
    images: added.type === "image" ? container.images.filter((item) => !isAdded(item)) : container.images,
  });

  const usedRowIds = new Set(previous.rows.map((row) => row.id));
  const usedColumnIds = new Set(previous.rows.flatMap((row) => row.columns.map((col) => col.id)));
  const rowIndex = findMaxRowIndex(previous.rows) + 1;

  return {
    version: 2,
    rows: [
      ...previous.rows,
      {
        id: claimUniqueId(deterministicRowId(rowIndex), usedRowIds, previous.rows.length),
        columns: [
          { id: claimUniqueId(deterministicColumnId(rowIndex, 0), usedColumnIds, 0), items: [added] },
        ],
      },
    ],
  };
}

/**
 * Ensure a block has a persisted ContentLayout.
 *
 * When content is added to a block's concepts/images/tables arrays,
 * this function reconciles the ContentLayout against current business objects:
 * - removes stale refs for deleted items
 * - appends new rows for new items
 * - preserves existing row/column order and IDs
 *
 * Returns the updated block with contentLayout reconciled.
 */
export function ensureContentLayout(block: Block): Block {
  const layout = resolveContentLayout(block);
  return { ...block, contentLayout: layout };
}
