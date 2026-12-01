/**
 * The subbloques of a block the calculation writes, arranged by the appraiser
 * (video 8.16, 25:56: «ay, no la puedo mover; estas últimas no me las pusieron
 * editables, yo las iba a poner de un lado a otro»): each one moved up or
 * down, or beside another, two in a row. The arrangement is the block's
 * `blockFlow`, the one every block prints and numbers its subbloques with,
 * and it stays when the calculation writes the block again.
 *
 * Pure: no React, no side effects.
 */
import type { Block, BlockFlowStructuralRow, BlockFlowV2 } from "../model";
import { apartadoStructuralId, contentRowStructuralId, isBlockFlowV2, resolveBlockFlowV2 } from "./block-flow";
import { resolveContentLayout } from "./content-layout";

/** Where a subbloque is dropped on another: over it, under it, or beside it. */
export type ApartadoSide = "before" | "after" | "left" | "right";

/** Subbloques that fit in a row. */
export const MAX_APARTADOS_PER_ROW = 2;

const holds = (row: BlockFlowStructuralRow, apartadoId: string) =>
  row.items.some((item) => item.type === "apartado" && item.apartadoId.toLowerCase() === apartadoId.toLowerCase());

/**
 * The arrangement with a subbloque moved by the side of another; the same
 * one when there is nothing to move or the row beside is full.
 */
export function placeApartado(flow: BlockFlowV2, sourceId: string, targetId: string, side: ApartadoSide): BlockFlowV2 {
  if (sourceId.toLowerCase() === targetId.toLowerCase()) return flow;
  const from = flow.rows.find((row) => holds(row, sourceId));
  const moved = from?.items.find((item) => item.type === "apartado" && item.apartadoId.toLowerCase() === sourceId.toLowerCase());
  if (!moved) return flow;
  const rest = flow.rows
    .map((row) => (holds(row, sourceId) ? { ...row, items: row.items.filter((item) => item !== moved) } : row))
    .filter((row) => row.items.length > 0);
  const at = rest.findIndex((row) => holds(row, targetId));
  if (at === -1) return flow;
  if (side === "left" || side === "right") {
    const row = rest[at];
    if (row.items.length >= MAX_APARTADOS_PER_ROW) return flow;
    const items = side === "left" ? [moved, ...row.items] : [...row.items, moved];
    return { version: 2, rows: rest.map((item) => (item === row ? { ...row, items } : item)) };
  }
  const own: BlockFlowStructuralRow = { id: apartadoStructuralId(sourceId), items: [moved] };
  const place = side === "before" ? at : at + 1;
  const ids = new Set(rest.map((row) => row.id));
  // Its own id again, unless the row it left beside another kept it.
  const row = ids.has(own.id) ? { ...own, id: `${own.id}-aparte` } : own;
  return { version: 2, rows: [...rest.slice(0, place), row, ...rest.slice(place)] };
}

/** The rows of subbloques of a block, as it is arranged: the ids of each row, left to right. */
export function apartadoRows(block: Block): string[][] {
  const flow = resolveBlockFlowV2(block);
  if (!flow) return block.apartados.map((apartado) => [apartado.id]);
  return flow.rows
    .map((row) => row.items.flatMap((item) => (item.type === "apartado" ? [item.apartadoId] : [])))
    .filter((row) => row.length > 0);
}

/**
 * The arrangement kept when the calculation writes the block again: what is
 * gone leaves it, and a subbloque written for the first time takes a row of
 * its own after the one it follows in the calculation's order. Undefined when
 * the subbloques are as the calculation writes them: nothing was arranged.
 */
export function keptApartadoFlow(block: Block, flow: BlockFlowV2 | undefined): BlockFlowV2 | undefined {
  if (!isBlockFlowV2(flow)) return undefined;
  const ids = new Set(block.apartados.map((apartado) => apartado.id.toLowerCase()));
  const contentRows = resolveContentLayout(block).rows.map((row) => row.id);
  let rows = flow.rows
    .map((row) => ({
      ...row,
      items: row.items.filter((item) => (item.type === "apartado" ? ids.has(item.apartadoId.toLowerCase()) : contentRows.includes(item.rowId))),
    }))
    .filter((row) => row.items.length > 0);
  const order = rows.flatMap((row) => row.items.flatMap((item) => (item.type === "apartado" ? [item.apartadoId.toLowerCase()] : [])));
  const natural = block.apartados.map((apartado) => apartado.id.toLowerCase()).filter((id) => order.includes(id));
  const paired = rows.some((row) => row.items.filter((item) => item.type === "apartado").length > 1);
  // A block the calculation arranges itself keeps whatever the appraiser left.
  if (!block.blockFlow && !paired && order.join("|") === natural.join("|")) return undefined;
  // What the block holds by itself stays over its subbloques.
  const known = new Set(rows.flatMap((row) => row.items.flatMap((item) => (item.type === "content-row" ? [item.rowId] : []))));
  const added = contentRows.filter((id) => !known.has(id)).map((rowId): BlockFlowStructuralRow => ({ id: contentRowStructuralId(rowId), items: [{ type: "content-row", rowId }] }));
  if (added.length) {
    const first = rows.findIndex((row) => row.items.some((item) => item.type === "apartado"));
    const place = first === -1 ? rows.length : first;
    rows = [...rows.slice(0, place), ...added, ...rows.slice(place)];
  }
  block.apartados.forEach((apartado, index) => {
    if (rows.some((row) => holds(row, apartado.id))) return;
    const own: BlockFlowStructuralRow = { id: apartadoStructuralId(apartado.id), items: [{ type: "apartado", apartadoId: apartado.id }] };
    const before = block.apartados.slice(0, index).reverse().map((item) => rows.findIndex((row) => holds(row, item.id))).find((at) => at !== -1);
    const at = before === undefined ? rows.findIndex((row) => row.items.some((item) => item.type === "apartado")) : before + 1;
    const place = at === -1 ? rows.length : at;
    rows = [...rows.slice(0, place), own, ...rows.slice(place)];
  });
  return { version: 2, rows };
}
