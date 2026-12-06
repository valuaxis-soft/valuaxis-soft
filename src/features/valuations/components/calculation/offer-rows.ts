/**
 * Whether two states of the machinery market have the same offers in the
 * same places: then the tables may wait to be drawn again (React's deferred
 * value), and when not (an offer added, removed or moved) they are drawn at
 * once, so a deleted offer does not stay on screen a moment longer (video
 * 9.17, 04:11: «eliminar, y vean, queda… no quiero eliminar otro»). Pure.
 */
type OfferRow = { comparableId?: string | null; description?: string | null };

const rowKey = (row: OfferRow) => `${row.comparableId ?? ""}\u0001${row.description ?? ""}`;

export function sameOfferRows(left: { offers: readonly OfferRow[] }, right: { offers: readonly OfferRow[] }): boolean {
  if (left.offers.length !== right.offers.length) return false;
  return left.offers.every((row, index) => row === right.offers[index] || rowKey(row) === rowKey(right.offers[index]));
}

/** The offers' rows in their order, for the editor to tell when they changed (`CapturePages.rowsKey`). */
export function offerRowsKey(draft: { offers: readonly OfferRow[] }): string {
  return draft.offers.map(rowKey).join("\u0002");
}
