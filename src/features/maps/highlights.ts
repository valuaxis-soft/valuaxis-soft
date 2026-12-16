/**
 * Highlighted streets of the croquis (etapa 2): the front street detected
 * from the pin and the streets the appraiser paints by category (avenue,
 * secondary, tertiary, fourth), each category with its own color and width.
 * Pure functions, tested without a browser; the demonstration and the
 * valuation share them, and the valuation persists the result with the
 * croquis settings (croquis.ts).
 */
import { z } from "zod";

import { distanceMeters, type StreetDetection, type StreetWay } from "./streets";
import type { LatLon } from "./types";

export type CategoryKey = "principal" | "secundaria" | "terciaria" | "cuarta";
export type HighlightKey = "front" | CategoryKey;

export interface HighlightStyle {
  on: boolean;
  color: string;
  weight: number;
}

export type HighlightStyles = Record<HighlightKey, HighlightStyle>;

export interface StreetCategory {
  key: CategoryKey;
  title: string;
}

/** The palette, in the order it is offered. */
export const STREET_CATEGORIES: readonly StreetCategory[] = [
  { key: "principal", title: "Avenida principal" },
  { key: "secundaria", title: "Calle secundaria" },
  { key: "terciaria", title: "Calle terciaria" },
  { key: "cuarta", title: "Calle cuarta" },
];

export const CATEGORY_KEYS = STREET_CATEGORIES.map((category) => category.key) as [CategoryKey, ...CategoryKey[]];

/** Every style of the palette by its key, the front street first. */
export const HIGHLIGHT_TITLES: Record<HighlightKey, string> = {
  front: "Calle de frente",
  ...(Object.fromEntries(STREET_CATEGORIES.map((category) => [category.key, category.title])) as Record<CategoryKey, string>),
};

/** Line weights the sliders allow, in pixels. */
export const WEIGHT_RANGE = { min: 2, max: 14 } as const;

/** What the appraiser typed in «Grosor» as a valid width: a whole number within the range; null while the box is empty or not a number. */
export function weightFromInput(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  if (!text.trim() || !Number.isFinite(value)) return null;
  return Math.min(WEIGHT_RANGE.max, Math.max(WEIGHT_RANGE.min, Math.round(value)));
}

/** Each category has its own color and width; the front street keeps the red of the pin. */
export const DEFAULT_HIGHLIGHT_STYLES: HighlightStyles = {
  front: { on: true, color: "#c0392b", weight: 8 },
  principal: { on: true, color: "#1f7ac2", weight: 8 },
  secundaria: { on: true, color: "#e67e22", weight: 6 },
  terciaria: { on: true, color: "#2f8a4f", weight: 4 },
  cuarta: { on: true, color: "#8e44ad", weight: 3 },
};

/** Street name → category it is painted with. */
export type StreetPaint = ReadonlyMap<string, CategoryKey>;

/**
 * Touching a street with the selected category paints it; touching it again
 * with the same category removes it; another category repaints it. The front
 * street is never painted: it has its own style.
 */
export function paintStreet(paint: StreetPaint, name: string, category: CategoryKey, front: string | null): StreetPaint {
  if (name === front) return paint;
  const next = new Map(paint);
  if (next.get(name) === category) next.delete(name);
  else next.set(name, category);
  return next;
}

/**
 * What a click on a street of the generator's map will do, said in the note
 * beside the mouse (video 9.6, 9:39: «le debo de dar doble clic, primero me
 * las marca como…»: with another category chosen, the first click repaints
 * a street and only the second takes it away).
 */
export function streetClickHint(name: string, highlights: { front: string | null; paint: StreetPaint }, category: CategoryKey): string {
  if (name === highlights.front) return "Calle de frente: siempre se resalta";
  const painted = highlights.paint.get(name);
  if (painted === category) return `${HIGHLIGHT_TITLES[painted]} · clic: quitar`;
  if (painted) return `${HIGHLIGHT_TITLES[painted]} · clic: cambiar a ${HIGHLIGHT_TITLES[category].toLowerCase()}`;
  return `Clic: resaltar como ${HIGHLIGHT_TITLES[category].toLowerCase()}`;
}

/**
 * What a pin placed again highlights. The generator proposes no street on
 * its own (15 dic 2026: «no deben de proponer marcar alguna, si acaso la
 * calle de enfrente»): only the front street is detected, and the rest is
 * what the appraiser paints. «moved» (the pin dragged) keeps the streets he
 * painted or took away (video 9.6, 9:55: «ya las tenía eliminadas… sin
 * querer moví aquí esto y me volvió a aparecer»); «elsewhere» (a search,
 * another place) starts clean, since the streets painted were the other
 * place's.
 */
export function reseededHighlights(current: { front: string | null; paint: StreetPaint }, front: string | null, how: "elsewhere" | "moved"): { front: string | null; paint: StreetPaint } {
  if (how === "elsewhere") return { front, paint: new Map() };
  const paint = new Map(current.paint);
  if (front !== null) paint.delete(front);
  return { front, paint };
}

/** OpenStreetMap rank → category: 1–2 avenues, 3 secondary, 4 tertiary. "Cuarta" is only painted by hand. */
export function categoryForRank(rank: number): CategoryKey {
  return rank <= 2 ? "principal" : rank === 3 ? "secundaria" : "terciaria";
}

/** The demonstration's paint when its pin moves: nearby main roads as avenues, adjoining streets by their rank. A valuation never takes it. */
export function seedPaint(detection: StreetDetection, ways: readonly StreetWay[]): StreetPaint {
  const rank = new Map<string, number>();
  for (const way of ways) rank.set(way.n, Math.min(rank.get(way.n) ?? 9, way.r));
  const paint = new Map<string, CategoryKey>();
  for (const name of detection.main) paint.set(name, "principal");
  for (const name of detection.side) paint.set(name, categoryForRank(rank.get(name) ?? 4));
  return paint;
}

export interface Highlights {
  front: string | null;
  paint: StreetPaint;
}

export interface HighlightedWay {
  way: StreetWay;
  key: HighlightKey;
  style: HighlightStyle;
}

/** Drawing order: wide avenues at the bottom, the front street on top of everything. */
const DRAW_ORDER: readonly HighlightKey[] = ["principal", "secundaria", "terciaria", "cuarta", "front"];

/** Ways to paint, in drawing order. Hidden categories and unnamed pieces are left out. */
export function highlightedWays({ front, paint }: Highlights, styles: HighlightStyles, ways: readonly StreetWay[]): HighlightedWay[] {
  const keyOf = (name: string): HighlightKey | null => (name === front ? "front" : (paint.get(name) ?? null));
  const byKey = new Map<HighlightKey, HighlightedWay[]>();
  for (const way of ways) {
    if (!way.n) continue;
    const key = keyOf(way.n);
    if (!key || !styles[key].on) continue;
    const list = byKey.get(key) ?? [];
    list.push({ way, key, style: styles[key] });
    byKey.set(key, list);
  }
  return DRAW_ORDER.flatMap((key) => byKey.get(key) ?? []);
}

/** Up to this zoom the map is a macro view: only avenues are drawn and touched. */
export const MACRO_MAX_ZOOM = 16;

export const isMacroZoom = (zoom: number) => Math.round(zoom) <= MACRO_MAX_ZOOM;

export const isMainRoad = (way: Pick<StreetWay, "r">) => way.r <= 2;

/**
 * The highest rank of street the generator's map lets touch at this zoom:
 * every street from zoom 15 (the macro croquis' own: until 26 nov 2026 only
 * the rank 1–2 avenues could be touched up to zoom 16, and a tertiary
 * avenue could not be painted, video 8.5, 4:21), down to tertiary at 13 and
 * 14, the main roads only further out, where a hit line would lie over the next.
 */
export function touchableRank(zoom: number) {
  return zoom >= 15 ? 4 : zoom >= 13 ? 3 : 2;
}

/** The demonstration's macro view: the highlighted avenues only (the croquis of a valuation draws every highlighted street since 26 nov 2026). */
export function macroHighlights(items: readonly HighlightedWay[]) {
  return items.filter((item) => isMainRoad(item.way));
}

export interface StreetLabel {
  name: string;
  point: LatLon;
  color: string;
  /**
   * V5.7-14: the angle the name is written at, in degrees clockwise on the
   * image (0 = horizontal), the direction of its street there; never upside
   * down (-90 to 90).
   */
  angle: number;
  /** Video 8.14: the height of the name's letters in map pixels (`streetLabelFontSize`); the usual 13 when absent. */
  size?: number;
}

/** A text angle readable from below: -90° to 90°. */
export function uprightAngle(degrees: number) {
  let angle = ((degrees % 360) + 360) % 360;
  if (angle > 180) angle -= 360;
  if (angle > 90) angle -= 180;
  else if (angle <= -90) angle += 180;
  return Math.round(angle * 10) / 10 + 0;
}

/** The direction from one point to the next as the north-up map shows it, in degrees clockwise from the horizontal. */
export function streetAngle(from: LatLon, to: LatLon) {
  const dx = (to[1] - from[1]) * Math.cos((((from[0] + to[0]) / 2) * Math.PI) / 180);
  const dy = to[0] - from[0];
  if (dx === 0 && dy === 0) return 0;
  // The image's y grows downward, so north (dy > 0) is a negative angle.
  return uprightAngle((Math.atan2(-dy, dx) * 180) / Math.PI);
}

/** One label per highlighted street, on the middle of the piece closest to the center (the one most likely in frame), turned along the street. */
export function streetLabels(items: readonly HighlightedWay[], center: LatLon): StreetLabel[] {
  const best = new Map<string, { distance: number; label: StreetLabel }>();
  for (const { way, style } of items) {
    const index = Math.floor(way.g.length / 2);
    const point = way.g[index];
    const distance = distanceMeters(point, center);
    const current = best.get(way.n);
    if (current && distance >= current.distance) continue;
    // The segment the point sits on: the one after it, or before it at the end of the piece.
    const from = way.g[Math.max(0, index === way.g.length - 1 ? index - 1 : index)];
    const to = way.g[Math.min(way.g.length - 1, index === way.g.length - 1 ? index : index + 1)];
    best.set(way.n, { distance, label: { name: way.n, point, color: style.color, angle: streetAngle(from, to) } });
  }
  return [...best.values()].map((entry) => entry.label);
}

/** A street name the appraiser moved or turned: where it sits and its angle in degrees (clockwise, 0 = horizontal). */
export interface CroquisLabelPlacement {
  name: string;
  point: LatLon;
  angle: number;
}

/** More names than this would not fit one croquis. */
export const MAX_LABEL_PLACEMENTS = 60;

export const croquisLabelPlacementSchema = z.object({
  name: z.string().trim().min(1).max(120),
  point: z.tuple([z.number().finite().min(-90).max(90), z.number().finite().min(-180).max(180)]).readonly(),
  angle: z.number().finite().min(-180).max(180),
});

/**
 * FAL-35, video 8.16: a name moved or turned on the generator's map. What was
 * not changed stays as it shows (the place and the angle along its street
 * when it was not placed before).
 */
export function withPlacedLabel(
  placements: readonly CroquisLabelPlacement[],
  label: Pick<StreetLabel, "name" | "point" | "angle">,
  patch: { point?: LatLon; angle?: number },
): CroquisLabelPlacement[] {
  const point = patch.point ?? label.point;
  return [...placements.filter((item) => item.name !== label.name), { name: label.name, point: [point[0], point[1]], angle: uprightAngle(patch.angle ?? label.angle) }];
}

/** The names with the place and angle the appraiser gave them by hand; a placement of a street no longer highlighted is ignored. */
export function placedStreetLabels(labels: readonly StreetLabel[], placements: readonly { name: string; point: LatLon; angle: number }[] | undefined): StreetLabel[] {
  if (!placements?.length) return [...labels];
  const byName = new Map(placements.map((placement) => [placement.name, placement]));
  return labels.map((label) => {
    const placed = byName.get(label.name);
    return placed ? { ...label, point: placed.point, angle: uprightAngle(placed.angle) } : label;
  });
}

/* ------------------------------------------------------------------ */
/*  Persisted form (croquis settings of the valuation)                 */
/* ------------------------------------------------------------------ */

/** Street names are OpenStreetMap's; longer ones are not streets. */
const MAX_STREET_NAME = 120;

/** The sizes of the street names the generator offers, in map pixels (the letters' height). */
export const NAME_SIZE_RANGE = { min: 7, max: 18 } as const;
/** The sizes the generator's «Tamaño de los nombres» offers. */
export const NAME_SIZE_CHOICES = [
  { value: 7, title: "Muy chico" },
  { value: 9, title: "Chico" },
  { value: 11, title: "Mediano" },
  { value: 13, title: "Normal" },
  { value: 15, title: "Grande" },
  { value: 18, title: "Muy grande" },
] as const;

/** More painted streets than this would not fit the croquis URL anyway. */
export const MAX_PAINTED_STREETS = 60;

const highlightStyleSchema = z.object({
  on: z.boolean(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  weight: z.number().int().min(WEIGHT_RANGE.min).max(WEIGHT_RANGE.max),
});

export const highlightStylesSchema = z.object({
  front: highlightStyleSchema,
  principal: highlightStyleSchema,
  secundaria: highlightStyleSchema,
  terciaria: highlightStyleSchema,
  cuarta: highlightStyleSchema,
});

export const paintedStreetSchema = z.object({ name: z.string().trim().min(1).max(MAX_STREET_NAME), category: z.enum(CATEGORY_KEYS) });

/** What the valuation keeps of etapa 2, beside the frames of the croquis. */
export const streetHighlightsSchema = z.object({
  /** The street the subject faces, detected when the pin moves; null until there is one. */
  front: z.string().trim().max(MAX_STREET_NAME).nullable(),
  /** The streets the appraiser painted, by name (until 15 dic 2026, also the ones suggested around the pin). */
  streets: z.array(paintedStreetSchema).max(MAX_PAINTED_STREETS),
  styles: highlightStylesSchema,
  /** "Mostrar nombres": the street names next to the highlighted streets. */
  names: z.boolean(),
  /**
   * Video 8.14 (27 nov 2026): the size of the names, like the widths of the
   * strokes; null or absent follows the frame (smaller on a wide one).
   */
  nameSize: z.number().min(NAME_SIZE_RANGE.min).max(NAME_SIZE_RANGE.max).nullable().optional(),
});

export type StreetHighlights = z.infer<typeof streetHighlightsSchema>;
export type PaintedStreet = z.infer<typeof paintedStreetSchema>;

export const DEFAULT_STREET_HIGHLIGHTS: StreetHighlights = { front: null, streets: [], styles: DEFAULT_HIGHLIGHT_STYLES, names: true };

/** The persisted list as the paint the functions above work with: the last entry of a repeated name wins. */
export function paintFromStreets(streets: readonly PaintedStreet[]): StreetPaint {
  return new Map(streets.map((street) => [street.name, street.category]));
}

/** The paint as the valuation stores it, in the order of the palette and then by name. */
export function streetsFromPaint(paint: StreetPaint): PaintedStreet[] {
  return [...paint]
    .map(([name, category]) => ({ name, category }))
    .sort((a, b) => CATEGORY_KEYS.indexOf(a.category) - CATEGORY_KEYS.indexOf(b.category) || a.name.localeCompare(b.name, "es"));
}

/** Whether there is anything to draw: a front street or a painted one. */
export function hasHighlights(highlights: Pick<StreetHighlights, "front" | "streets">) {
  return highlights.front !== null || highlights.streets.length > 0;
}
