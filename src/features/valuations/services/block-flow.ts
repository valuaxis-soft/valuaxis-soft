/**
 * BlockFlow — optional ordered composition layer inside Block.
 *
 * BlockFlow is a reference-only model that describes the visual ordering
 * of content rows and Apartados (SubBlocks) within a Block. It stores
 * NO business data — only references to existing row IDs and apartado IDs.
 *
 * Format (`version: 2`): structural rows, each a content row or one or two
 * sides of subbloques; a side holds up to three subbloques stacked (video
 * 9.7: a long one on one side, two short ones on the other).
 *
 * When absent, the current visual order is:
 *   1. Every direct ContentLayout row in existing order
 *   2. Every Apartado/SubBlock in existing order
 *
 * This module is pure — no side effects, no persistence, no rendering.
 */

import type {
  Block,
  BlockFlowApartadoRef,
  BlockFlowCellItem,
  BlockFlowStructuralRow,
  BlockFlowV2,
  ContentLayout,
} from "../model";
import { isContentLayout, resolveContentLayout, withOwnRowConcepts } from "./content-layout";
import {
  moveContentLayout,
  type ContentLayoutMoveDescriptor,
} from "./content-layout-v2-operations";

/* ================================================================== */
/*  TYPE GUARDS                                                        */
/* ================================================================== */

/* ------------------------------------------------------------------ */
/*  V2 type guard                                                      */
/* ------------------------------------------------------------------ */

/**
 * Type guard: returns true if `value` is a valid BlockFlow V2.
 *
 * Checks:
 *  - version === 2
 *  - rows is an array
 *  - each row has a valid string id and items array
 *  - each cell item is a valid content-row or apartado reference
 */
export function isBlockFlowV2(value: unknown): value is BlockFlowV2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  if (obj.version !== 2) return false;
  if (!Array.isArray(obj.rows)) return false;
  for (const row of obj.rows) {
    if (!row || typeof row !== "object") return false;
    const r = row as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id) return false;
    if (!Array.isArray(r.items)) return false;
    for (const item of r.items) {
      if (!item || typeof item !== "object") return false;
      const it = item as Record<string, unknown>;
      if (it.type === "content-row") {
        if (typeof it.rowId !== "string" || !it.rowId) return false;
      } else if (it.type === "apartado") {
        if (typeof it.apartadoId !== "string" || !it.apartadoId) return false;
      } else {
        return false;
      }
    }
  }
  return true;
}

/* ================================================================== */
/*  STRUCTURAL ROW VALIDATION                                          */
/* ================================================================== */

/**
 * Structural row composition rule.
 *
 * Valid:
 *  - CONTENT ROW: exactly 1 item with type === "content-row"
 *  - APARTADO ROW: 1–2 sides of items with type === "apartado", each side
 *    a stack of up to 3 when there are two sides
 *
 * Invalid (rejected/normalized away):
 *  - empty row (0 items)
 *  - 3+ sides, or a side of 4+ apartados, or a stack with nothing beside it
 *  - mixed content-row + apartado
 *  - 2 content-row refs
 *  - duplicate refs within same row
 */
export function isValidStructuralRow(row: BlockFlowStructuralRow): boolean {
  if (!row.items || row.items.length === 0) return false;

  const hasContentRow = row.items.some((item) => item.type === "content-row");
  const hasApartado = row.items.some((item) => item.type === "apartado");

  // Mixed: content-row + apartado → invalid
  if (hasContentRow && hasApartado) return false;

  // Content row: exactly 1 content-row item
  if (hasContentRow) {
    return row.items.length === 1;
  }

  // Apartado row: 1–2 sides, each a stack of up to 3; a stack only beside another side
  if (hasApartado) {
    const sides = apartadoSides(row);
    if (sides.length > MAX_APARTADO_SIDES) return false;
    if (sides.some((side) => side.length > MAX_STACKED_APARTADOS)) return false;
    if (sides.length === 1 && sides[0].length > 1) return false;
    if ((row.items[0] as BlockFlowApartadoRef).stacked) return false;
    // Check for duplicate apartado IDs
    const ids = row.items.map((item) => {
      const it = item as Record<string, unknown>;
      return it.apartadoId;
    });
    return new Set(ids).size === ids.length;
  }

  return false;
}

/* ================================================================== */
/*  STABLE ID GENERATION                                               */
/* ================================================================== */

/**
 * Generate a stable structural row ID from a content-row reference.
 *
 * Strategy: `bf-c-{rowId}` — deterministic, stable, no positional index.
 */
export function contentRowStructuralId(rowId: string): string {
  return `bf-c-${rowId}`;
}

/**
 * Generate a stable structural row ID from an apartado reference.
 *
 * Strategy: `bf-a-{apartadoId}` — deterministic, stable, no positional index.
 */
export function apartadoStructuralId(apartadoId: string): string {
  return `bf-a-${apartadoId}`;
}

/**
 * Generate a new unique structural row ID for newly created rows.
 *
 * Uses crypto.randomUUID() for stable unique identity.
 * Only for NEW rows created by mutation operations.
 */
export function newStructuralRowId(): string {
  return `bf-${crypto.randomUUID()}`;
}

/* ================================================================== */
/*  SIDES — subbloques side by side, and stacked on a side             */
/* ================================================================== */

/** Subbloques side by side in a row: two at most. */
export const MAX_APARTADO_SIDES = 2;

/** Subbloques stacked on one side of a row, beside the other side (video 9.7, 16:53): three at most. */
export const MAX_STACKED_APARTADOS = 3;

/**
 * The sides of an apartado row, left to right, each with its subbloques top
 * to bottom. A `stacked` ref goes under the one before it; the first ref
 * always starts a side.
 */
export function apartadoSides(row: Pick<BlockFlowStructuralRow, "items">): BlockFlowApartadoRef[][] {
  const sides: BlockFlowApartadoRef[][] = [];
  for (const item of row.items) {
    if (item.type !== "apartado") continue;
    if (item.stacked && sides.length > 0) sides[sides.length - 1].push(item);
    else sides.push([item]);
  }
  return sides;
}

const plainRef = (item: BlockFlowApartadoRef): BlockFlowApartadoRef => ({ type: "apartado", apartadoId: item.apartadoId });

/** The refs of a row laid out in these sides: the first of each side starts it, the rest are stacked under it. */
function itemsOfSides(sides: BlockFlowApartadoRef[][]): BlockFlowApartadoRef[] {
  return sides.flatMap((side) => side.map((item, index) => (index === 0 ? plainRef(item) : { ...plainRef(item), stacked: true as const })));
}

/** The subbloque shares its row with others: beside one, or stacked beside one. */
export function sharesStructuralRow(row: Pick<BlockFlowStructuralRow, "items">): boolean {
  return row.items.filter((item) => item.type === "apartado").length > 1;
}

/**
 * A row of these subbloques as it may stand: two sides at most, three
 * stacked at most a side, and a stack with nothing beside it laid out as one
 * row per subbloque, in the same order. What does not fit goes to rows of
 * its own after it, in order. The row keeps its id.
 */
function settleApartadoRow(id: string, items: BlockFlowApartadoRef[]): BlockFlowStructuralRow[] {
  const sides = apartadoSides({ items });
  if (sides.length === 0) return [];
  const kept = sides.slice(0, MAX_APARTADO_SIDES).map((side) => side.slice(0, MAX_STACKED_APARTADOS));
  const keptIds = new Set(kept.flat().map((item) => item.apartadoId));
  const overflow = items.filter((item) => !keptIds.has(item.apartadoId));
  const own = (item: BlockFlowApartadoRef): BlockFlowStructuralRow => ({ id: apartadoStructuralId(item.apartadoId), items: [plainRef(item)] });
  const rows: BlockFlowStructuralRow[] = kept.length === 1 && kept[0].length > 1
    ? kept[0].map((item, index) => (index === 0 ? { id, items: [plainRef(item)] } : own(item)))
    : [{ id, items: itemsOfSides(kept) }];
  return [...rows, ...overflow.map(own)];
}

/**
 * The flow without this subbloque: the one stacked under it takes its place
 * at the top of its side, and a stack left alone becomes rows; an emptied row
 * goes. The same flow when it does not hold it.
 */
export function flowWithoutApartado(flow: BlockFlowV2, apartadoId: string): BlockFlowV2 {
  const row = findApartadoRow(flow.rows, apartadoId);
  if (!row) return flow;
  return { version: 2, rows: flow.rows.flatMap((current) => (current === row ? settleApartadoRow(row.id, withoutApartado(row, apartadoId)) : [current])) };
}

/** The refs of an apartado row without this subbloque; the one stacked under it takes its place at the top of its side. */
function withoutApartado(row: BlockFlowStructuralRow, apartadoId: string): BlockFlowApartadoRef[] {
  const sides = apartadoSides(row)
    .map((side) => side.filter((item) => item.apartadoId !== apartadoId))
    .filter((side) => side.length > 0);
  return itemsOfSides(sides);
}

/* ================================================================== */
/*  INTERNAL HELPERS                                                    */
/* ================================================================== */

/**
 * Extract row IDs from the persisted ContentLayout, in persisted order. This
 * reads the raw stored layout, not the reconciled one (which may strip empty
 * rows). A block whose layout was never saved (a template block the user only
 * filled in) uses the layout bootstrapped from its content, the same one the
 * renderers build; otherwise its concepts and tables would never show.
 */
function extractLiveRowIds(block: Block): string[] {
  const cl = isContentLayout(block.contentLayout) ? withOwnRowConcepts(block.concepts, block.contentLayout) : resolveContentLayout(block);
  return cl.rows
    .filter((r) => r && typeof r === "object" && typeof (r as { id?: unknown }).id === "string")
    .map((r) => (r as { id: string }).id);
}

/**
 * Extract apartado IDs from block.apartados in array order.
 */
function extractLiveApartadoIds(block: Block): string[] {
  return block.apartados.map((s) => s.id);
}

/* ================================================================== */
/*  V2 NORMALIZATION / RECONCILIATION                                  */
/* ================================================================== */

/**
 * Normalize a BlockFlow V2 structural row:
 *
 *  - Remove empty rows
 *  - Remove mixed content-row + apartado rows → split into separate rows
 *  - Remove rows with 3+ sides or 4+ stacked → extras become singleton rows
 *  - A stack with nothing beside it → one row per subbloque
 *  - Remove duplicate refs within a row (keep first)
 *  - Remove rows that become empty after cleanup
 */
function normalizeStructuralRow(
  row: BlockFlowStructuralRow,
): BlockFlowStructuralRow[] {
  if (!row.items || row.items.length === 0) return [];

  const hasContentRow = row.items.some((item) => item.type === "content-row");
  const hasApartado = row.items.some((item) => item.type === "apartado");

  // Mixed content-row + apartado → split into separate rows
  if (hasContentRow && hasApartado) {
    const result: BlockFlowStructuralRow[] = [];
    for (const item of row.items) {
      if (item.type === "content-row") {
        result.push({
          id: contentRowStructuralId(item.rowId),
          items: [item],
        });
      } else {
        result.push({
          id: apartadoStructuralId(item.apartadoId),
          items: [item],
        });
      }
    }
    return result;
  }

  // Content row: must have exactly 1 content-row item
  if (hasContentRow) {
    const contentItem = row.items.find((item) => item.type === "content-row");
    if (!contentItem || row.items.length !== 1) return [];
    return [{ id: row.id, items: [contentItem] }];
  }

  // Apartado row: 1–2 items, deduplicate
  if (hasApartado) {
    const seen = new Set<string>();
    const deduped: BlockFlowCellItem[] = [];
    for (const item of row.items) {
      if (item.type === "apartado") {
        if (!seen.has(item.apartadoId)) {
          seen.add(item.apartadoId);
          deduped.push(item);
        }
      }
    }

    // Max 2 sides of up to 3 stacked; extras become singleton rows
    return settleApartadoRow(row.id, deduped as BlockFlowApartadoRef[]);
  }

  return [];
}

/**
 * Normalize a BlockFlow V2 against the live Block state.
 *
 * Rules:
 *  - Preserve valid structural row order
 *  - Preserve valid structural row IDs
 *  - Remove stale content-row refs
 *  - Remove stale apartado refs
 *  - Remove duplicates across rows (keep first occurrence)
 *  - Remove empty/invalid structural rows
 *  - Enforce max 2 sides per row, 3 Apartados stacked per side
 *  - Split malformed mixed rows safely
 *  - Append missing live content rows
 *  - Append missing live apartados deterministically
 *
 * Never mutates input.
 */
export function normalizeBlockFlowV2(
  block: Block,
  flow: BlockFlowV2,
): BlockFlowV2 {
  const liveRowIds = new Set(extractLiveRowIds(block));
  const liveApartadoIds = new Set(extractLiveApartadoIds(block));

  const seenRowRefs = new Set<string>();
  const seenApartadoRefs = new Set<string>();
  const normalizedRows: BlockFlowStructuralRow[] = [];

  // Pass 1: normalize and filter existing rows
  for (const row of flow.rows) {
    if (!row || typeof row !== "object" || !Array.isArray(row.items)) continue;
    const fixed = normalizeStructuralRow(row);
    for (const r of fixed) {
      const kept: BlockFlowCellItem[] = [];
      for (const item of r.items) {
        if (item.type === "content-row") {
          if (!liveRowIds.has(item.rowId)) continue;
          if (seenRowRefs.has(item.rowId)) continue;
          seenRowRefs.add(item.rowId);
          kept.push(item);
        } else if (item.type === "apartado") {
          if (!liveApartadoIds.has(item.apartadoId)) continue;
          if (seenApartadoRefs.has(item.apartadoId)) continue;
          seenApartadoRefs.add(item.apartadoId);
          kept.push(item);
        }
      }
      if (kept.length === 0) continue;
      if (kept[0].type === "apartado") {
        // A stale subbloque leaves its column to the one under it, and may leave a stack alone.
        const sides = apartadoSides(r)
          .map((side) => side.filter((item) => kept.includes(item)))
          .filter((side) => side.length > 0);
        normalizedRows.push(...settleApartadoRow(r.id, itemsOfSides(sides)));
      } else normalizedRows.push({ id: r.id, items: kept });
    }
  }

  // Pass 2: append missing live content rows (as singleton rows)
  for (const rowId of extractLiveRowIds(block)) {
    if (!seenRowRefs.has(rowId)) {
      normalizedRows.push({
        id: contentRowStructuralId(rowId),
        items: [{ type: "content-row", rowId }],
      });
      seenRowRefs.add(rowId);
    }
  }

  // Pass 3: append missing live apartados (as singleton rows)
  for (const apartadoId of extractLiveApartadoIds(block)) {
    if (!seenApartadoRefs.has(apartadoId)) {
      normalizedRows.push({
        id: apartadoStructuralId(apartadoId),
        items: [{ type: "apartado", apartadoId }],
      });
      seenApartadoRefs.add(apartadoId);
    }
  }

  if (normalizedRows.length === 0) return { version: 2, rows: [] };
  return { version: 2, rows: normalizedRows };
}

/* ================================================================== */
/*  V2 GENERATION — create default V2 from block state                 */
/* ================================================================== */

/**
 * Generate a BlockFlow V2 from the current Block state.
 *
 * Each content row and apartado becomes its own singleton structural row.
 * Returns undefined when the block has no content rows and no sub-blocks.
 */
export function generateBlockFlowV2(block: Block): BlockFlowV2 | undefined {
  const rows: BlockFlowStructuralRow[] = [];

  for (const rowId of extractLiveRowIds(block)) {
    rows.push({
      id: contentRowStructuralId(rowId),
      items: [{ type: "content-row", rowId }],
    });
  }
  for (const apartadoId of extractLiveApartadoIds(block)) {
    rows.push({
      id: apartadoStructuralId(apartadoId),
      items: [{ type: "apartado", apartadoId }],
    });
  }

  if (rows.length === 0) return undefined;
  return { version: 2, rows };
}

/* ================================================================== */
/*  RESOLUTION — main entry points                                     */
/* ================================================================== */

/**
 * Resolve the effective BlockFlow V2 for a block.
 *
 * 1. If block has a valid blockFlow → normalize it against live state
 * 2. Otherwise → generate the default flow from block state
 *    (every content row, then every apartado)
 *
 * Returns undefined only when the block has no content rows and no sub-blocks.
 */
export function resolveBlockFlowV2(block: Block): BlockFlowV2 | undefined {
  const raw = block.blockFlow;

  if (raw && isBlockFlowV2(raw)) {
    return normalizeBlockFlowV2(block, raw);
  }

  return generateBlockFlowV2(block);
}

/* ================================================================== */
/*  NATIVE V2 STRUCTURAL MOVE — apartado movement within BlockFlow V2  */
/* ================================================================== */

export type BlockFlowV2ApartadoTarget =
  | {
      type: "structural-row";
      rowId: string;
      placement: "before" | "after";
    }
  | {
      type: "apartado";
      apartadoId: string;
      /** Beside it (a side of its own), or stacked over or under it on its side. */
      placement: BlockFlowApartadoPlacement;
    };

/** Where a subbloque goes from another one: beside it, or stacked over or under it. */
export type BlockFlowApartadoPlacement = "left" | "right" | "above" | "below";

export type BlockFlowV2ApartadoDescriptor = {
  apartadoId: string;
  target: BlockFlowV2ApartadoTarget;
};

export type BlockFlowV2MoveResult = {
  flow: BlockFlowV2;
  changed: boolean;
};

/**
 * Find the structural row containing a given apartado.
 * Returns null if not found.
 */
function findApartadoRow(
  rows: BlockFlowStructuralRow[],
  apartadoId: string,
): BlockFlowStructuralRow | null {
  for (const row of rows) {
    if (row.items.some((item) => item.type === "apartado" && item.apartadoId === apartadoId)) {
      return row;
    }
  }
  return null;
}

/**
 * Move an Apartado natively within a BlockFlowV2.
 *
 * Supports:
 *  - BEFORE/AFTER a structural row (content or apartado)
 *  - LEFT/RIGHT of another Apartado (a side of its own beside it)
 *  - ABOVE/BELOW another Apartado that has another side beside it (stacked
 *    on its side: a long subbloque on one side, two or three on the other)
 *
 * Movement rules:
 *  - Source apartado is extracted from its current row; the one stacked
 *    under it takes its place, and a stack left alone becomes rows
 *  - Empty source row is removed
 *  - Content rows do NOT accept lateral (left/right) apartado placement
 *  - Max 2 sides per structural row, 3 apartados stacked per side
 *  - Paired apartados are never lost
 *
 * Never mutates the input flow.
 */
export function moveBlockFlowV2Apartado(
  flow: BlockFlowV2,
  descriptor: BlockFlowV2ApartadoDescriptor,
): BlockFlowV2MoveResult {
  const { apartadoId, target } = descriptor;
  const unchanged = { flow, changed: false };

  const sourceRow = findApartadoRow(flow.rows, apartadoId);
  if (!sourceRow) return unchanged;
  if (target.type === "apartado" && target.apartadoId === apartadoId) return unchanged;

  const extracted: BlockFlowApartadoRef = { type: "apartado", apartadoId };
  const sourceIndex = flow.rows.indexOf(sourceRow);
  // The source row without it, in its place: none, one row, or a stack left alone laid out as rows.
  const settled = settleApartadoRow(sourceRow.id, withoutApartado(sourceRow, apartadoId));
  const rows = [...flow.rows.slice(0, sourceIndex), ...settled, ...flow.rows.slice(sourceIndex + 1)];

  // ---- BEFORE / AFTER a structural row ----
  if (target.type === "structural-row") {
    const targetIdx = rows.findIndex((r) => r.id === target.rowId);
    if (targetIdx < 0) return unchanged;
    // Out of its own row: before all of what is left of it, or after all of it.
    const insertIdx = target.rowId === sourceRow.id
      ? (target.placement === "before" ? sourceIndex : sourceIndex + settled.length)
      : (target.placement === "before" ? targetIdx : targetIdx + 1);
    const next = [...rows];
    next.splice(insertIdx, 0, { id: newStructuralRowId(), items: [extracted] });
    return { flow: { version: 2, rows: next }, changed: true };
  }

  // ---- LEFT / RIGHT / ABOVE / BELOW another Apartado ----
  if (target.type === "apartado") {
    const targetRow = findApartadoRow(rows, target.apartadoId);
    if (!targetRow) return unchanged;
    if (targetRow.items.some((item) => item.type === "content-row")) return unchanged;

    const sides = apartadoSides(targetRow);
    const sideIdx = sides.findIndex((side) => side.some((item) => item.apartadoId === target.apartadoId));
    if (sideIdx < 0) return unchanged;

    let nextSides: BlockFlowApartadoRef[][];
    if (target.placement === "left" || target.placement === "right") {
      if (sides.length >= MAX_APARTADO_SIDES) return unchanged;
      nextSides = [...sides];
      nextSides.splice(target.placement === "left" ? sideIdx : sideIdx + 1, 0, [extracted]);
    } else {
      // A stack goes only beside another side, and holds three at most.
      const side = sides[sideIdx];
      if (sides.length < MAX_APARTADO_SIDES || side.length >= MAX_STACKED_APARTADOS) return unchanged;
      const at = side.findIndex((item) => item.apartadoId === target.apartadoId);
      const stacked = [...side];
      stacked.splice(target.placement === "above" ? at : at + 1, 0, extracted);
      nextSides = sides.map((current, index) => (index === sideIdx ? stacked : current));
    }

    const next = rows.map((r) => (r.id === targetRow.id ? { ...r, items: itemsOfSides(nextSides) } : r));
    return { flow: { version: 2, rows: next }, changed: true };
  }

  return unchanged;
}

/* ================================================================== */
/*  BUTTON MOVE — one-step apartado vertical movement                  */
/* ================================================================== */

export type ApartadoMoveDirection = "up" | "down";

/**
 * Move an Apartado one vertical step within BlockFlowV2.
 *
 * PAIRED source: splits the selected Apartado from its pair.
 *   - UP: becomes singleton BEFORE the surviving source row
 *   - DOWN: becomes singleton AFTER the surviving source row
 *
 * SINGLETON source: crosses exactly ONE adjacent structural row.
 *   - UP: moves before the previous structural row
 *   - DOWN: moves after the next structural row
 *
 * Content rows count as structural boundaries.
 * Vertical buttons NEVER create new pairs.
 * Delegates entirely to moveBlockFlowV2Apartado().
 * Never mutates input.
 */
export function moveBlockFlowV2ApartadoOneStep(
  flow: BlockFlowV2,
  apartadoId: string,
  direction: ApartadoMoveDirection,
): BlockFlowV2MoveResult {
  const sourceRow = findApartadoRow(flow.rows, apartadoId);
  if (!sourceRow) return { flow, changed: false };

  const sourceRowIdx = flow.rows.indexOf(sourceRow);
  // Beside or stacked with others: one step takes it out of the row.
  const isPaired = sharesStructuralRow(sourceRow);

  let targetRowId: string;
  let placement: "before" | "after";

  if (isPaired) {
    // PAIRED: split by targeting source row's own ID
    targetRowId = sourceRow.id;
    placement = direction === "up" ? "before" : "after";
  } else {
    // SINGLETON: target adjacent structural row
    const targetRowIdx =
      direction === "up" ? sourceRowIdx - 1 : sourceRowIdx + 1;
    if (targetRowIdx < 0 || targetRowIdx >= flow.rows.length) {
      return { flow, changed: false };
    }
    targetRowId = flow.rows[targetRowIdx].id;
    placement = direction === "up" ? "before" : "after";
  }

  return moveBlockFlowV2Apartado(flow, {
    apartadoId,
    target: { type: "structural-row", rowId: targetRowId, placement },
  });
}

/**
 * Check whether an Apartado can move one vertical step in the given direction.
 */
export function canMoveBlockFlowV2ApartadoOneStep(
  flow: BlockFlowV2,
  apartadoId: string,
  direction: ApartadoMoveDirection,
): boolean {
  const sourceRow = findApartadoRow(flow.rows, apartadoId);
  if (!sourceRow) return false;

  const sourceRowIdx = flow.rows.indexOf(sourceRow);
  // Beside or stacked with others: one step takes it out of the row.
  const isPaired = sharesStructuralRow(sourceRow);

  if (isPaired) return true;

  if (direction === "up") return sourceRowIdx > 0;
  return sourceRowIdx < flow.rows.length - 1;
}

/* ================================================================== */
/*  CONTENT ROW SYNC — synchronize BlockFlowV2 with ContentLayout    */
/* ================================================================== */

export type ContentRowInsertDescriptor = {
  /** The ContentLayout row ID of the newly created row. */
  newContentRowId: string;
  /** The ContentLayout row ID of the anchor row (the target of the drop). */
  anchorContentRowId: string;
  /** Whether to insert before or after the anchor structural row. */
  placement: "before" | "after";
};

export type ContentRowInsertResult = {
  flow: BlockFlowV2;
  changed: boolean;
};

/**
 * Insert a new content-row structural row into BlockFlowV2.
 *
 * Finds the structural row containing { type: "content-row", rowId: anchorContentRowId }
 * and inserts a NEW singleton structural row containing
 * { type: "content-row", rowId: newContentRowId } at the specified position.
 *
 * Rules:
 *  - Anchor must exist in the flow
 *  - New row must not already exist (duplicate rejected)
 *  - New structural row gets stable unique ID via crypto.randomUUID()
 *  - Does not create mixed content-row + apartado rows
 *  - Never mutates input
 */
export function insertContentRowIntoBlockFlowV2(
  flow: BlockFlowV2,
  descriptor: ContentRowInsertDescriptor,
): ContentRowInsertResult {
  const { newContentRowId, anchorContentRowId, placement } = descriptor;

  // Check for duplicate: new row already exists in flow
  const alreadyExists = flow.rows.some((row) =>
    row.items.some((item) => item.type === "content-row" && item.rowId === newContentRowId),
  );
  if (alreadyExists) return { flow, changed: false };

  // Find the structural row containing the anchor (content-row or apartado)
  const anchorRowIdx = flow.rows.findIndex((row) =>
    row.items.some((item) => {
      if (item.type === "content-row") return item.rowId === anchorContentRowId;
      if (item.type === "apartado") return item.apartadoId === anchorContentRowId;
      return false;
    }),
  );
  if (anchorRowIdx < 0) return { flow, changed: false };

  // Create the new singleton structural row
  const newRow: BlockFlowStructuralRow = {
    id: newStructuralRowId(),
    items: [{ type: "content-row", rowId: newContentRowId }],
  };

  const insertIdx = placement === "before" ? anchorRowIdx : anchorRowIdx + 1;
  const newRows = [...flow.rows];
  newRows.splice(insertIdx, 0, newRow);

  return { flow: { version: 2, rows: newRows }, changed: true };
}

/**
 * Remove all content-row structural references from BlockFlowV2 that
 * are NOT in the set of live ContentLayout row IDs.
 *
 * This is used to clean up stale content-row references when a
 * ContentLayout row disappears (e.g., source row emptied after move).
 *
 * Also removes any structural rows that become empty after cleanup.
 * Never mutates input.
 */
export function removeContentRowsFromBlockFlowV2(
  flow: BlockFlowV2,
  liveContentRowIds: Set<string>,
): BlockFlowV2 {
  const newRows: BlockFlowStructuralRow[] = [];

  for (const row of flow.rows) {
    const kept: BlockFlowCellItem[] = [];
    for (const item of row.items) {
      if (item.type === "content-row") {
        if (liveContentRowIds.has(item.rowId)) {
          kept.push(item);
        }
      } else {
        // Apartado items are always kept
        kept.push(item);
      }
    }
    if (kept.length > 0) {
      newRows.push({ id: row.id, items: kept });
    }
  }

  return { version: 2, rows: newRows };
}

/* ================================================================== */
/*  CONTENT COLUMN → BLOCK FLOW BOUNDARY                               */
/* ================================================================== */

export type ContentColumnBoundaryDescriptor = {
  /** The ID of the source column to move. */
  sourceColumnId: string;
  /** The structural row ID to place the new content row relative to. */
  targetStructuralRowId: string;
  /** Before or after the target structural row. */
  placement: "before" | "after";
};

export type ContentColumnBoundaryResult = {
  /** Updated ContentLayout with the column moved to a new row. */
  contentLayout: ContentLayout;
  /** Updated BlockFlowV2 with the new structural row inserted. */
  blockFlow: BlockFlowV2;
  /** Whether anything changed. */
  changed: boolean;
};

/**
 * Move a content column to a new position at a structural boundary in BlockFlowV2.
 *
 * This is a SAME-BLOCK operation. The column already belongs to block.concepts/images/tables.
 * Business ownership is NOT moved — only the layout positions change.
 *
 * Steps:
 *  1. Remove the column from its current ContentLayout row.
 *  2. If the source row becomes empty, remove it.
 *  3. Create a NEW ContentLayout row containing only the dragged column.
 *  4. Insert the new row into the ContentLayout at the appropriate position.
 *  5. Insert a new BlockFlowV2 structural content-row reference at the target.
 *  6. Remove stale BlockFlow content-row ref if source row disappeared.
 *
 * Never mutates input contentLayout or blockFlow.
 */
export function moveContentColumnToBlockFlowBoundary(
  contentLayout: ContentLayout,
  blockFlow: BlockFlowV2,
  descriptor: ContentColumnBoundaryDescriptor,
): ContentColumnBoundaryResult {
  const { sourceColumnId, targetStructuralRowId, placement } = descriptor;

  // 1. Find the target structural row to determine the ContentLayout anchor
  const targetStructuralRow = blockFlow.rows.find((r) => r.id === targetStructuralRowId);
  if (!targetStructuralRow) {
    return { contentLayout, blockFlow, changed: false };
  }

  // 2. Determine the ContentLayout target row ID based on structural row type
  const targetItem = targetStructuralRow.items[0];
  let contentTargetRowId: string | undefined;
  let isTargetContentRow = false;

  if (targetItem && targetItem.type === "content-row") {
    contentTargetRowId = targetItem.rowId;
    isTargetContentRow = true;
  }

  // 3. Execute the ContentLayout move
  let newLayout: ContentLayout;
  let layoutChanged: boolean;

  if (isTargetContentRow && contentTargetRowId) {
    // Target is a content row — use before/after on that row
    const moveDescriptor: ContentLayoutMoveDescriptor = {
      sourceColumnId,
      targetRowId: contentTargetRowId,
      placement: placement === "before" ? "new-row-before" : "new-row-after",
    };
    const layoutResult = moveContentLayout(contentLayout, moveDescriptor);
    newLayout = layoutResult.layout;
    layoutChanged = layoutResult.changed;
  } else {
    // Target is an apartado — remove source column and add new row at end
    // Find and remove the source column
    const sourceMoveResult = moveContentLayout(contentLayout, {
      sourceColumnId,
      targetRowId: contentLayout.rows[0]?.id ?? "",
      placement: "new-row-after",
    });

    if (!sourceMoveResult.changed) {
      return { contentLayout, blockFlow, changed: false };
    }

    // The source move already created a new row — we just need to position it
    // For apartado targets, the new row stays where the operation placed it
    newLayout = sourceMoveResult.layout;
    layoutChanged = true;
  }

  if (!layoutChanged) {
    return { contentLayout, blockFlow, changed: false };
  }

  // 4. Detect newly created ContentLayout row ID
  const oldRowIds = new Set(contentLayout.rows.map((r) => r.id));
  const newRowIds = new Set(newLayout.rows.map((r) => r.id));
  let newContentRowId: string | undefined;
  for (const id of newRowIds) {
    if (!oldRowIds.has(id)) {
      newContentRowId = id;
      break;
    }
  }

  if (!newContentRowId) {
    // No new row created — no BlockFlow change
    return { contentLayout: newLayout, blockFlow, changed: true };
  }

  // 5. Detect removed source rows
  const removedRowIds: string[] = [];
  for (const id of oldRowIds) {
    if (!newRowIds.has(id)) removedRowIds.push(id);
  }

  // 6. Update BlockFlowV2
  let updatedFlow = blockFlow;

  // Remove stale content-row references for disappeared rows
  if (removedRowIds.length > 0) {
    updatedFlow = removeContentRowsFromBlockFlowV2(updatedFlow, newRowIds);
  }

  // Insert new structural content-row at the target boundary
  // Use the actual item ID (rowId or apartadoId), not the structural row ID
  const anchorItemId = targetItem.type === "content-row"
    ? targetItem.rowId
    : targetItem.apartadoId;

  const insertResult = insertContentRowIntoBlockFlowV2(updatedFlow, {
    newContentRowId,
    anchorContentRowId: anchorItemId,
    placement,
  });

  if (insertResult.changed) {
    updatedFlow = insertResult.flow;
  }

  return {
    contentLayout: newLayout,
    blockFlow: updatedFlow,
    changed: true,
  };
}
