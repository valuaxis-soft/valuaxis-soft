/**
 * What a croquis of the document has arranged that its stored image does not
 * show yet (30 nov 2026): the generator saves every change by itself, and
 * closing it without generating must lose nothing. Pure functions: the state
 * the generator shows, what the image was drawn with, and the difference in
 * the appraiser's words.
 */
import type { ComparablePin } from "./croquis";
import type { FreeLine } from "./free-lines";
import type { CroquisLabelPlacement, StreetHighlights } from "./highlights";
import type { CroquisFrame, NorthArrow } from "./map-styles";
import { spellingKey } from "./street-names";
import type { LatLon } from "./types";

/** What a croquis takes from the valuation, each as a short mark that changes with it. */
export const DRAWN_PARTS = ["pins", "streets", "lines", "north", "legend", "subject"] as const;
export type DrawnPart = (typeof DRAWN_PARTS)[number];
export type DrawnParts = Partial<Record<DrawnPart, string>>;

/** A croquis as the generator shows it, or as its image was drawn. */
export interface CroquisState {
  frame: CroquisFrame;
  labels: readonly CroquisLabelPlacement[];
  parts: DrawnParts;
}

export type PendingItem = "frame" | "labels" | DrawnPart;

const PENDING_TITLES: Record<PendingItem, string> = {
  frame: "encuadre",
  labels: "letreros",
  pins: "comparables",
  streets: "calles resaltadas",
  lines: "trazos libres",
  north: "norte",
  legend: "nombre del inmueble",
  subject: "pin del inmueble",
};

/** «encuadre, letreros y comparables». */
export function pendingText(items: readonly PendingItem[]) {
  const titles = items.map((item) => PENDING_TITLES[item]);
  return titles.length < 2 ? (titles[0] ?? "") : `${titles.slice(0, -1).join(", ")} y ${titles[titles.length - 1]}`;
}

/** FNV-1a: enough to tell one arrangement from another, short enough to travel with the image. */
function mark(value: unknown) {
  const text = JSON.stringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A point to the centimeter: storing and reading it back may change its last digit. */
const rounded = (point: LatLon) => point.map((value) => value.toFixed(7));

export function drawnParts(input: {
  pins: readonly ComparablePin[];
  streets: StreetHighlights;
  lines: readonly FreeLine[];
  northArrow: NorthArrow;
  subjectLegend: string;
  subject: LatLon | null;
}): Record<DrawnPart, string> {
  const { pins, streets, lines, northArrow, subjectLegend, subject } = input;
  return {
    pins: mark(pins.map((pin) => [pin.type, pin.reference, ...rounded(pin.point)])),
    // One spelling or another of a street is the same street.
    streets: mark([
      streets.front === null ? null : spellingKey(streets.front),
      streets.streets.map((street) => `${spellingKey(street.name)}|${street.category}`).sort(),
      Object.entries(streets.styles).sort(([a], [b]) => a.localeCompare(b)).map(([key, style]) => [key, style.on, style.color, style.weight]),
      streets.names,
      streets.nameSize ?? null,
    ]),
    lines: mark(lines.map((line) => [line.color, line.weight, line.name?.trim() ?? "", line.points.map(rounded)])),
    north: mark([northArrow.style, northArrow.corner]),
    // The legend only prints with comparables.
    legend: mark(pins.length ? subjectLegend.trim() : ""),
    subject: mark(subject && rounded(subject)),
  };
}

/** Frames less than one map pixel apart are the same image (the map rounds what it reports). */
export function sameImageFrame(a: CroquisFrame, b: CroquisFrame) {
  const pixel = 360 / (256 * 2 ** a.zoom);
  return a.zoom === b.zoom && Math.abs(a.offset[0] - b.offset[0]) <= pixel && Math.abs(a.offset[1] - b.offset[1]) <= pixel;
}

const labelsKey = (labels: readonly CroquisLabelPlacement[]) => JSON.stringify(labels.map(({ name, point, angle }) => [name, ...rounded(point), angle]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));

/** What differs between two states; a part one of them does not know is not a difference. */
export function pendingItems(state: CroquisState, image: CroquisState): PendingItem[] {
  const items: PendingItem[] = [];
  if (!sameImageFrame(state.frame, image.frame)) items.push("frame");
  if (labelsKey(state.labels) !== labelsKey(image.labels)) items.push("labels");
  for (const part of DRAWN_PARTS) if (state.parts[part] && image.parts[part] && state.parts[part] !== image.parts[part]) items.push(part);
  return items;
}

/** The pending changes that are this croquis' own, so discarding them returns it to its image; the rest belong to the whole valuation. */
export const isOwnItem = (item: PendingItem) => item === "frame" || item === "labels" || item === "pins";
