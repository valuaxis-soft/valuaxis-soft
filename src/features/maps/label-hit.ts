/**
 * Whether a point of the screen is on a street name of the croquis or on the
 * round handle that turns it. Pure functions, tested without a browser.
 */

/** From the end of a name's band to the center of its turning handle, in screen pixels. */
export const HANDLE_GAP = 16;
/** What a finger or the mouse can miss the handle by. */
export const HANDLE_HIT = 12;
/** Around the band: its border, and the rounding of Google's hit area. */
const BAND_MARGIN = 2;

export interface Offset {
  x: number;
  y: number;
}

/** The screen offset of a name's handle from its center, with the handle at `angle`. */
export function handleOffset(label: { width: number }, angle: number): Offset {
  const reach = label.width / 2 + HANDLE_GAP;
  const radians = (angle * Math.PI) / 180;
  return { x: Math.cos(radians) * reach, y: Math.sin(radians) * reach };
}

/** `point` is measured in screen pixels from the center of the name. */
export function labelHit(point: Offset, label: { width: number; height: number; angle: number }): boolean {
  const radians = (label.angle * Math.PI) / 180;
  // Along the band and across it.
  const along = point.x * Math.cos(radians) + point.y * Math.sin(radians);
  const across = point.y * Math.cos(radians) - point.x * Math.sin(radians);
  if (Math.abs(along) <= label.width / 2 + BAND_MARGIN && Math.abs(across) <= label.height / 2 + BAND_MARGIN) return true;
  return Math.hypot(along - label.width / 2 - HANDLE_GAP, across) <= HANDLE_HIT;
}
