/**
 * The croquis of a valuation (etapa 1 of the maps quote): what the appraiser
 * sets (the frames of the macro and micro croquis and of the map of
 * comparables, the clean map, the north arrow, whether the comparables show,
 * the highlighted streets of etapa 2, the free lines), the numbered pins of the comparables
 * and the overlays the server composes over the OpenStreetMap base (osm-base-map.ts). Pure values and functions, tested without
 * a browser; the settings persist with the subject property
 * (subject-location.ts).
 */
import { z } from "zod";

import { COMPARABLE_TYPES, type ComparableType } from "@/features/valuations/calculation/market-types";

import { DRAWN_PARTS } from "./croquis-pending";
import { freeLinesSchema, readFreeLines } from "./free-lines";
import { DEFAULT_STREET_HIGHLIGHTS, MAX_LABEL_PLACEMENTS, croquisLabelPlacementSchema, streetHighlightsSchema, type CroquisLabelPlacement, type StreetLabel } from "./highlights";
import { DEFAULT_NORTH_ARROW, MACRO_FRAME, MAP_CORNERS, MAP_TYPES, MICRO_FRAME, NORTH_ARROW_STYLES, ZOOM_STEP, isZoomStep, type CroquisFrame, type MapCorner, type MapType, type NorthArrow } from "./map-styles";
import { STATIC_MAP_SIZE, imagePixel, imagePosition, pointAtPixel } from "./static-map";
import type { LatLon } from "./types";

/* ------------------------------------------------------------------ */
/*  Captures                                                           */
/* ------------------------------------------------------------------ */

/** The three images the maps produce, each with its own frame. */
export type CroquisKind = "macro" | "micro" | "comparables";

export const CROQUIS_KINDS: readonly { kind: CroquisKind; title: string; caption: string }[] = [
  { kind: "macro", title: "Macrolocalización", caption: "Croquis de macrolocalización" },
  { kind: "micro", title: "Microlocalización", caption: "Croquis de microlocalización" },
  { kind: "comparables", title: "Mapa de comparables", caption: "Mapa de comparables" },
];

export function croquisKind(kind: CroquisKind) {
  return CROQUIS_KINDS.find((item) => item.kind === kind)!;
}

/**
 * The fixed ids the croquis had until 13 nov 2026, one macro, one micro and
 * one map of comparables per valuation. A croquis is now known by its marker
 * (croquis-marker.ts) and has an id of its own; an image read with one of
 * these ids becomes a croquis of that kind.
 */
export const CROQUIS_IMAGE_IDS: Record<CroquisKind, string> = {
  macro: "croquis-macrolocalizacion",
  micro: "croquis-microlocalizacion",
  comparables: "croquis-mapa-comparables",
};

/** The frame of the map of comparables: a macro view, so the comparables around the subject fit. */
export const COMPARABLES_FRAME: CroquisFrame = { offset: [0, 0], zoom: 15 };

const frameSchema = z.object({
  offset: z.tuple([z.number().finite(), z.number().finite()]).readonly(),
  zoom: z.number().min(1).max(21).refine(isZoomStep, "El zoom va en cuartos."),
});

export const northArrowSchema = z.object({
  style: z.enum(NORTH_ARROW_STYLES.map((item) => item.key) as [NorthArrow["style"], ...NorthArrow["style"][]]),
  corner: z.enum(MAP_CORNERS.map((item) => item.key) as [NorthArrow["corner"], ...NorthArrow["corner"][]]),
});

const labelListSchema = z.array(croquisLabelPlacementSchema).max(MAX_LABEL_PLACEMENTS);
const labelPlacementsSchema = z.object({ macro: labelListSchema, micro: labelListSchema, comparables: labelListSchema }).partial();

/** The names placed by hand of each croquis, as the valuation keeps them. */
export type CroquisLabelPlacements = Partial<Record<CroquisKind, CroquisLabelPlacement[]>>;

const mapTypeSchema = z.enum(MAP_TYPES.map((item) => item.key) as [MapType, ...MapType[]]);

/** Video 8.14: the markets of comparables each croquis shows; a croquis without an entry shows them all. */
const marketListSchema = z.array(z.enum(COMPARABLE_TYPES)).max(COMPARABLE_TYPES.length);
const croquisMarketsSchema = z.object({ macro: marketListSchema, micro: marketListSchema, comparables: marketListSchema }).partial();

/**
 * Video 8.16 (30 nov 2026): whether a map carries the comparables and of
 * which markets. `markets` empty is all of them; with `on` false it is what
 * comes back when «Incluir comparables» is ticked again.
 */
export interface ComparablesChoice {
  on: boolean;
  markets: ComparableType[];
}

export const comparablesChoiceSchema = z.object({ on: z.boolean(), markets: marketListSchema });

/** «Incluir comparables» of each map on its own; a map without an entry follows the two older switches. */
const croquisIncludedSchema = z.object({ macro: z.boolean(), micro: z.boolean(), comparables: z.boolean() }).partial();

/** What an image was drawn with, as short marks (`drawnParts`). */
export const drawnPartsSchema = z.partialRecord(z.enum(DRAWN_PARTS), z.string().max(16));

/**
 * A croquis of the document as the appraiser left it in the generator
 * (30 nov 2026): newer than its image's marker, so closing without
 * generating loses nothing. `base` is what an image of before this date was
 * drawn with, taken the first time it changes (newer images say it in their marker).
 */
const croquisDraftSchema = z.object({
  frame: frameSchema.optional(),
  labels: labelListSchema.optional(),
  comparables: comparablesChoiceSchema.optional(),
  base: z.object({ frame: frameSchema, parts: drawnPartsSchema }).optional(),
});
export type CroquisDraft = z.infer<typeof croquisDraftSchema>;

/** The drafts kept; the oldest make room for the new ones. */
export const MAX_DRAFTS = 60;
const draftsSchema = z.record(z.string().min(1).max(120), croquisDraftSchema).refine((value) => Object.keys(value).length <= MAX_DRAFTS, "Demasiados croquis.");

/** The longest name of the subject in the legend. */
export const MAX_SUBJECT_LEGEND = 40;
/** The subject's row of the legend when the appraiser names it nothing else. */
export const DEFAULT_SUBJECT_LEGEND = "Inmueble valuado";

export const croquisSettingsSchema = z.object({
  macro: frameSchema,
  micro: frameSchema,
  comparables: frameSchema,
  /** Without points of interest, businesses or transit. */
  clean: z.boolean(),
  northArrow: northArrowSchema,
  /** The comparables with coordinates, numbered, on the macro and micro croquis and on the interactive map. */
  includeComparables: z.boolean(),
  /** FAL-10 (24 nov 2026): «Incluir comparables» of the map of comparables, on unless the appraiser turns it off; settings stored before have none. */
  comparablesOnMap: z.boolean().default(true),
  /** Etapa 2: the front street, the painted streets, their palette and whether the names show. */
  streets: streetHighlightsSchema,
  /** Settings stored before 12 nov 2026 have none: the street map. */
  mapType: mapTypeSchema.default("roadmap"),
  /** «Trazo libre» (23 nov 2026): the lines drawn by hand; settings stored before have none. */
  lines: freeLinesSchema.default([]),
  /** FAL-35 (24 nov 2026): the street names placed by hand («Letreros» or dragged on the map), per croquis; settings stored before have none. */
  labels: labelPlacementsSchema.default({}),
  /** Video 8.14 (27 nov 2026): which markets of comparables each croquis shows; settings stored before have none (all of them). */
  markets: croquisMarketsSchema.default({}),
  /** Video 8.16: «Incluir comparables» of each map; settings stored before have none (they follow `includeComparables` and `comparablesOnMap`). */
  included: croquisIncludedSchema.default({}),
  /** Video 8.16: each croquis of the document, by its image, as it was left: two macro croquis (one per market) do not share their boxes, names or frame. */
  drafts: draftsSchema.default({}),
  /** Video 8.14: the subject's name in the legend («Bien sujeto», «Bien valuado»…); empty is «Inmueble valuado». */
  subjectLegend: z.string().trim().max(MAX_SUBJECT_LEGEND).default(""),
});

export type CroquisSettings = z.infer<typeof croquisSettingsSchema>;

/**
 * Video 9.6, 14:28: «generar propuestas de uno macro y uno micro… macro
 * 13.25 y el micro tipo 15 sobre el sujeto… y ya ellos ajustan el zoom»:
 * the frames of the croquis asked for, both centered on the subject.
 */
export function proposedFrames(kinds: readonly CroquisKind[]): Partial<Record<CroquisKind, CroquisFrame>> {
  const proposal: Partial<Record<CroquisKind, CroquisFrame>> = { macro: MACRO_FRAME, micro: MICRO_FRAME };
  return Object.fromEntries(kinds.flatMap((kind) => {
    const frame = proposal[kind];
    return frame ? [[kind, { offset: [0, 0] as LatLon, zoom: frame.zoom }]] : [];
  }));
}

export const DEFAULT_CROQUIS_SETTINGS: CroquisSettings = {
  macro: MACRO_FRAME,
  micro: MICRO_FRAME,
  comparables: COMPARABLES_FRAME,
  clean: true,
  northArrow: DEFAULT_NORTH_ARROW,
  includeComparables: false,
  comparablesOnMap: true,
  streets: DEFAULT_STREET_HIGHLIGHTS,
  mapType: "roadmap",
  lines: [],
  labels: {},
  markets: {},
  included: {},
  drafts: {},
  subjectLegend: "",
};

/** Settings as stored, completed with the defaults; invalid or missing pieces take the default. */
export function readCroquisSettings(value: unknown): CroquisSettings {
  const parsed = croquisSettingsSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const record = typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const pick = <T>(schema: z.ZodType<T>, key: keyof CroquisSettings, fallback: T): T => {
    const result = schema.safeParse(record[key]);
    return result.success ? result.data : fallback;
  };
  return {
    macro: pick(frameSchema, "macro", DEFAULT_CROQUIS_SETTINGS.macro),
    micro: pick(frameSchema, "micro", DEFAULT_CROQUIS_SETTINGS.micro),
    comparables: pick(frameSchema, "comparables", DEFAULT_CROQUIS_SETTINGS.comparables),
    clean: pick(z.boolean(), "clean", DEFAULT_CROQUIS_SETTINGS.clean),
    northArrow: pick(northArrowSchema, "northArrow", DEFAULT_CROQUIS_SETTINGS.northArrow),
    includeComparables: pick(z.boolean(), "includeComparables", DEFAULT_CROQUIS_SETTINGS.includeComparables),
    comparablesOnMap: pick(z.boolean(), "comparablesOnMap", DEFAULT_CROQUIS_SETTINGS.comparablesOnMap),
    streets: pick(streetHighlightsSchema, "streets", DEFAULT_CROQUIS_SETTINGS.streets),
    mapType: pick(mapTypeSchema, "mapType", DEFAULT_CROQUIS_SETTINGS.mapType),
    // One damaged line never loses the others.
    lines: readFreeLines(record.lines),
    labels: pick(labelPlacementsSchema, "labels", DEFAULT_CROQUIS_SETTINGS.labels),
    markets: pick(croquisMarketsSchema, "markets", DEFAULT_CROQUIS_SETTINGS.markets),
    included: pick(croquisIncludedSchema, "included", DEFAULT_CROQUIS_SETTINGS.included),
    drafts: pick(draftsSchema, "drafts", DEFAULT_CROQUIS_SETTINGS.drafts),
    subjectLegend: pick(z.string().trim().max(MAX_SUBJECT_LEGEND), "subjectLegend", DEFAULT_CROQUIS_SETTINGS.subjectLegend),
  };
}

/* ------------------------------------------------------------------ */
/*  Pins                                                               */
/* ------------------------------------------------------------------ */

export const SUBJECT_PIN_COLOR = "#c0392b";
/** The subject's drop in a 30 × 40 box with its tip at (15, 38): the stored image and the generator's «Letreros» draw the same. */
export const SUBJECT_PIN_PATH = "M15 38C15 38 3 23 3 14a12 12 0 0 1 24 0c0 9-12 24-12 24z";

/** One color per comparable type, the ones of the demonstration. */
export const COMPARABLE_PIN_COLORS: Record<ComparableType, string> = {
  INMUEBLE_VENTA: "#1f7ac2",
  TERRENO_VENTA: "#2f8a4f",
  INMUEBLE_RENTA: "#8e44ad",
  TERRENO_RENTA: "#b06d10",
};

/** A comparable of the valuation on the map: its number in its market ("C-1") at its coordinates. */
export interface ComparablePin {
  id: string;
  /** "C-1": the comparable's reference in its market. */
  label: string;
  /** The number the market's tables print for it ("Comparable 1"). */
  reference: number;
  type: ComparableType;
  point: LatLon;
  /** The line the dictamen prints for it. */
  location: string;
}

export interface ComparableForPin {
  comparable: { id: string; reference: number; latitude?: number | null; longitude?: number | null; location: string };
  type: ComparableType;
}

/** The comparables with coordinates, in the order of the markets and of their numbers. Those without coordinates are left out. */
export function comparablePins(rows: readonly ComparableForPin[]): ComparablePin[] {
  return [...rows]
    .filter(({ comparable }) => isLatitude(comparable.latitude) && isLongitude(comparable.longitude))
    .sort((a, b) => COMPARABLE_TYPES.indexOf(a.type) - COMPARABLE_TYPES.indexOf(b.type) || a.comparable.reference - b.comparable.reference)
    .map(({ comparable, type }) => ({
      id: comparable.id,
      label: `C-${comparable.reference}`,
      reference: comparable.reference,
      type,
      point: [comparable.latitude as number, comparable.longitude as number],
      location: comparable.location,
    }));
}

/**
 * Whether the croquis of this kind carries the comparables: its own
 * «Incluir comparables» (video 8.16) or, in settings stored before, the map
 * of comparables' (on by default, FAL-10) and the one macro and micro
 * shared (off by default).
 */
export function includesComparables(kind: CroquisKind, settings: Pick<CroquisSettings, "includeComparables" | "comparablesOnMap"> & Partial<Pick<CroquisSettings, "included">>) {
  return settings.included?.[kind] ?? (kind === "comparables" ? settings.comparablesOnMap : settings.includeComparables);
}

/**
 * The comparables a croquis carries: as its own boxes were left (a croquis
 * of the document, by its image), else as it was generated, else its kind's.
 */
export function comparablesChoice(kind: CroquisKind, settings: CroquisSettings, image: { id?: string; generated?: ComparablesChoice } = {}): ComparablesChoice {
  const own = image.id ? settings.drafts[image.id]?.comparables : undefined;
  return own ?? image.generated ?? { on: includesComparables(kind, settings), markets: settings.markets[kind] ?? [] };
}

/** The settings with a change of the draft of a croquis of the document. */
export function withDraft(settings: Pick<CroquisSettings, "drafts">, imageId: string, patch: CroquisDraft): Pick<CroquisSettings, "drafts"> {
  const others = Object.entries(settings.drafts).filter(([id]) => id !== imageId);
  // The latest goes last; the base stays the first one taken.
  const own = settings.drafts[imageId];
  return { drafts: { ...Object.fromEntries(others.slice(Math.max(0, others.length - MAX_DRAFTS + 1))), [imageId]: { ...own, ...patch, ...(own?.base ? { base: own.base } : {}) } } };
}

/** The settings with a croquis' choice: its image's when it is already in the document, its kind's otherwise. */
export function withComparablesChoice(settings: CroquisSettings, kind: CroquisKind, choice: ComparablesChoice, imageId?: string): Partial<CroquisSettings> {
  if (imageId) return withDraft(settings, imageId, { comparables: choice });
  return { included: { ...settings.included, [kind]: choice.on }, markets: { ...settings.markets, [kind]: choice.markets } };
}

/** The boxes that show ticked: the markets of the choice the valuation has, none when the map carries no comparables. */
export function tickedMarkets(choice: ComparablesChoice, present: readonly ComparableType[]): ComparableType[] {
  if (!choice.on) return [];
  return present.filter((type) => !choice.markets.length || choice.markets.includes(type));
}

/**
 * One box ticked or unticked; the others stay as they were (video 8.16,
 * 2:08: unticking the last one brought them all back, because an empty list
 * was «all»). Without any box left the map carries no comparables, and the
 * last choice waits for «Incluir comparables».
 */
export function withMarketTicked(choice: ComparablesChoice, present: readonly ComparableType[], type: ComparableType, ticked: boolean): ComparablesChoice {
  const current: readonly ComparableType[] = !choice.on ? [] : choice.markets.length ? choice.markets : COMPARABLE_TYPES;
  const next = COMPARABLE_TYPES.filter((item) => (item === type ? ticked : current.includes(item)));
  if (!present.some((item) => next.includes(item))) return { on: false, markets: choice.markets };
  return { on: true, markets: present.every((item) => next.includes(item)) ? [] : next };
}

/** «Incluir comparables»: on again, the markets as they were left; the ones the valuation no longer has would show nothing, so then all of them. */
export function withComparablesIncluded(choice: ComparablesChoice, present: readonly ComparableType[], on: boolean): ComparablesChoice {
  return { on, markets: on && present.length && !present.some((type) => choice.markets.includes(type)) ? [] : choice.markets };
}

/** The pins a croquis carries, printed when they fall in its frame: the generator's map and the image take the same list. */
export function pinsOfChoice(pins: readonly ComparablePin[], choice: ComparablesChoice) {
  return choice.on ? pinsOfMarkets(pins, choice.markets) : [];
}

const isLatitude = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 90;
const isLongitude = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 180;

export const latLonSchema = z.tuple([z.number().finite().min(-90).max(90), z.number().finite().min(-180).max(180)]).readonly();

/* ------------------------------------------------------------------ */
/*  Overlay of the croquis image                                       */
/* ------------------------------------------------------------------ */

/** Radius of a numbered pin on the image, in map pixels (the image is at scale 2). */
const PIN_RADIUS = 9;

function escapeXml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/**
 * The numbered pins of the comparables as an SVG the size of the image (at
 * `scale`), each where its point falls; the ones outside the frame are left
 * out. The Static API's own markers only take one character as a label, so
 * "C-12" is drawn here.
 */
export function pinsOverlaySvg(center: LatLon, zoom: number, pins: readonly ComparablePin[], scale = 2, subject?: LatLon) {
  const width = STATIC_MAP_SIZE.width * scale;
  const height = STATIC_MAP_SIZE.height * scale;
  const r = PIN_RADIUS * scale;
  // The subject's drop (drawn over the pins): a number that would fall under it goes to the other side of its pin.
  const drop = subject ? imagePosition(center, zoom, subject) : null;
  const underDrop = (left: number, top: number, chipWidth: number, chipHeight: number) =>
    drop !== null && left < drop.x * width + 15 * scale && left + chipWidth > drop.x * width - 15 * scale && top < drop.y * height && top + chipHeight > drop.y * height - 38 * scale;
  const items = pins.flatMap((pin) => {
    const at = imagePosition(center, zoom, pin.point);
    if (!at) return [];
    const x = at.x * width;
    const y = at.y * height;
    const color = COMPARABLE_PIN_COLORS[pin.type];
    const chipWidth = (pin.label.length * 7 + 8) * scale;
    const chipHeight = r * 1.7;
    const top = y - r * 0.85;
    const right = x + r * 0.6;
    const left = underDrop(right, top, chipWidth, chipHeight) ? x - r * 0.6 - chipWidth : right;
    return [
      `<g>` +
        `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${color}" stroke="#fff" stroke-width="${1.5 * scale}"/>` +
        `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${chipWidth}" height="${chipHeight}" rx="${2 * scale}" fill="rgba(255,255,255,0.92)" stroke="${color}" stroke-width="${scale}"/>` +
        `<text x="${(left + 4 * scale).toFixed(1)}" y="${(y + r * 0.4).toFixed(1)}" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${11 * scale}" fill="#12212f">${escapeXml(pin.label)}</text>` +
        `</g>`,
    ];
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${items.join("")}</svg>`;
}

/** Height of a street name's band on the image, in map pixels, for letters of `LABEL_FONT`; its width follows the text. */
const LABEL_HEIGHT = 20;
const LABEL_FONT = 13;

/**
 * The size of the street names on a frame (video 8.14, 27 nov 2026: on a
 * wide map the names were as big as on a block's and covered it): the
 * appraiser's size when he chose one, otherwise 13 from zoom 17 in, a
 * point less for each zoom out, 9 at most on a city's frame.
 */
export function streetLabelFontSize(zoom: number, chosen?: number | null) {
  if (chosen) return chosen;
  return Math.round(Math.min(LABEL_FONT, Math.max(9, LABEL_FONT - (17 - zoom))) * 2) / 2;
}
/** Average width of a character of the label's bold font, in map pixels. */
const LABEL_CHAR_WIDTH = 7.8;
/** The font of the names: the document's, then the ones a server without it has. */
export const STREET_LABEL_FONT_FAMILY = "'Open Sans', 'DejaVu Sans', Arial, Helvetica, sans-serif";

/**
 * Where a street name sits on the image, in map pixels: centered on its
 * point, along its street (`angle`), kept whole inside the image. The
 * generator's «Letreros» and the server's image use the same box, so what
 * the appraiser arranges is what prints.
 */
export function streetLabelBox(center: LatLon, zoom: number, label: Pick<StreetLabel, "name" | "point" | "angle" | "size">) {
  const at = imagePixel(center, zoom, label.point);
  const fontSize = label.size ?? LABEL_FONT;
  const ratio = fontSize / LABEL_FONT;
  const width = (label.name.length * LABEL_CHAR_WIDTH + 14) * ratio;
  const height = LABEL_HEIGHT * ratio;
  const radians = (label.angle * Math.PI) / 180;
  const halfX = Math.abs((width / 2) * Math.cos(radians)) + Math.abs((height / 2) * Math.sin(radians));
  const halfY = Math.abs((width / 2) * Math.sin(radians)) + Math.abs((height / 2) * Math.cos(radians));
  const inside = at.x >= 0 && at.x <= STATIC_MAP_SIZE.width && at.y >= 0 && at.y <= STATIC_MAP_SIZE.height;
  const clamp = (value: number, half: number, max: number) => Math.min(Math.max(value, Math.min(half + 2, max / 2)), Math.max(max - half - 2, max / 2));
  return {
    inside,
    x: clamp(at.x, halfX, STATIC_MAP_SIZE.width),
    y: clamp(at.y, halfY, STATIC_MAP_SIZE.height),
    width,
    height,
    angle: label.angle,
    fontSize,
  };
}

/** A street name as the generator's map shows it: where, how big and how turned the image prints it. */
export interface PrintedLabel extends StreetLabel {
  /** The map point of the band's center on the image (pulled whole inside it, like the image does). */
  at: LatLon;
  width: number;
  height: number;
  fontSize: number;
  /** False: its point fell out of the frame, so the image does not print it. */
  inside: boolean;
}

/** Video 8.16: the names over the generator's map are the image's own boxes, not chips of another size. */
export function printedLabels(center: LatLon, zoom: number, labels: readonly StreetLabel[]): PrintedLabel[] {
  return labels.map((label) => {
    const { inside, x, y, width, height, fontSize } = streetLabelBox(center, zoom, label);
    return { ...label, at: inside ? pointAtPixel(center, zoom, x, y) : label.point, width, height, fontSize, inside };
  });
}

/**
 * The street names as an SVG the size of the image (V5.7-14): each name on
 * its street and turned along it (or where and how the appraiser placed it),
 * in bold dark letters on a white rounded band edged with the color of its
 * category, readable over the map or the satellite photo. Names whose point
 * falls outside the frame are left out.
 */
export function streetLabelsOverlaySvg(center: LatLon, zoom: number, labels: readonly StreetLabel[], scale = 2) {
  const width = STATIC_MAP_SIZE.width * scale;
  const height = STATIC_MAP_SIZE.height * scale;
  const items = labels.flatMap((label) => {
    const box = streetLabelBox(center, zoom, label);
    if (!box.inside) return [];
    const w = box.width * scale;
    const h = box.height * scale;
    return [
      `<g transform="translate(${(box.x * scale).toFixed(1)} ${(box.y * scale).toFixed(1)}) rotate(${box.angle.toFixed(1)})">` +
        `<rect x="${(-w / 2).toFixed(1)}" y="${(-h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${(h / 2).toFixed(1)}" fill="#ffffff" fill-opacity="0.93" stroke="${escapeXml(label.color)}" stroke-width="${(1.4 * scale).toFixed(1)}"/>` +
        `<text x="0" y="${(box.fontSize * 0.36 * scale).toFixed(1)}" text-anchor="middle" font-family="${STREET_LABEL_FONT_FAMILY}" font-weight="700" font-size="${box.fontSize * scale}" letter-spacing="${(0.2 * scale).toFixed(1)}" fill="#1b2733">${escapeXml(label.name)}</text>` +
        `</g>`,
    ];
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${items.join("")}</svg>`;
}

/** Video 8.14: the pins of the markets a croquis shows; no choice (or an empty one) keeps them all. */
export function pinsOfMarkets(pins: readonly ComparablePin[], markets: readonly ComparableType[] | undefined) {
  if (!markets?.length) return [...pins];
  const wanted = new Set(markets);
  return pins.filter((pin) => wanted.has(pin.type));
}

/** The pins that would show on an image framed this way (for the legend and the tests). */
export function pinsInFrame(center: LatLon, zoom: number, pins: readonly ComparablePin[]) {
  return pins.filter((pin) => imagePosition(center, zoom, pin.point) !== null);
}

/** FAL-10: the pins an image framed this way leaves out, so the generator can say which. */
export function pinsOutsideFrame(center: LatLon, zoom: number, pins: readonly ComparablePin[]) {
  return pins.filter((pin) => imagePosition(center, zoom, pin.point) === null);
}

/** Room kept between the outermost pin and the edge of the image, in map pixels: the pin's number sits to its right. */
const FIT_MARGIN = { x: 64, y: 40 } as const;
/** Closer than this the streets around one comparable say nothing of the others. */
const FIT_MAX_ZOOM = 17;
const FIT_MIN_ZOOM = 3;

/**
 * FAL-10: the frame of the map of comparables that shows the subject and
 * every comparable with coordinates, as close as they fit: centered on all
 * of them, at the largest zoom (in quarter steps) where they stay inside the image with
 * room for their numbers. Without comparables, the default frame.
 */
export function comparablesFitFrame(subject: LatLon, pins: readonly ComparablePin[]): CroquisFrame {
  if (!pins.length) return COMPARABLES_FRAME;
  // The step is read into a local first: Turbopack left the imported binding unresolved inside this
  // loop's update expression, and the browser threw «ZOOM_STEP is not defined» (QA, 27 nov 2026).
  const step = ZOOM_STEP;
  for (let zoom = FIT_MAX_ZOOM; zoom >= FIT_MIN_ZOOM; zoom -= step) {
    const pixels = [subject, ...pins.map((pin) => pin.point)].map((point) => imagePixel(subject, zoom, point));
    const xs = pixels.map((at) => at.x);
    const ys = pixels.map((at) => at.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    if (spanX > STATIC_MAP_SIZE.width - 2 * FIT_MARGIN.x || spanY > STATIC_MAP_SIZE.height - 2 * FIT_MARGIN.y) continue;
    const center = pointAtPixel(subject, zoom, (Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2);
    return { offset: [center[0] - subject[0], center[1] - subject[1]], zoom };
  }
  return { offset: [0, 0], zoom: FIT_MIN_ZOOM };
}

/* ------------------------------------------------------------------ */
/*  Legend («Simbología»)                                              */
/* ------------------------------------------------------------------ */

export interface CroquisLegendEntry {
  color: string;
  label: string;
  /** The subject's pin is a drop, the comparables' a circle. */
  shape: "subject" | "comparable";
}

const COMPARABLE_LEGEND_LABELS: Record<ComparableType, string> = {
  TERRENO_VENTA: "Terrenos en venta",
  INMUEBLE_VENTA: "Inmuebles en venta",
  INMUEBLE_RENTA: "Inmuebles en renta",
  TERRENO_RENTA: "Terrenos en renta",
};

/** The markets the generator offers, with the legend's names. */
export const COMPARABLE_MARKETS = COMPARABLE_TYPES.map((type) => ({ type, title: COMPARABLE_LEGEND_LABELS[type] }));

/**
 * The pins left out of a frame, by market: «Terrenos en venta: C-2; Inmuebles en renta: C-2».
 * Each market numbers its comparables from C-1, so a bare «C-2, C-2» said nothing (QA, 27 nov 2026).
 */
export function pinsByMarketText(pins: readonly Pick<ComparablePin, "type" | "reference">[]): string {
  return COMPARABLE_MARKETS
    .map(({ type, title }) => ({ title, references: pins.filter((pin) => pin.type === type).map((pin) => pin.reference) }))
    .filter((market) => market.references.length)
    .map((market) => `${market.title}: ${pinNumbers(market.references)}`)
    .join("; ");
}

/** "C-1 a C-3, C-5": the numbers of the pins, the runs written as ranges. */
export function pinNumbers(references: readonly number[]) {
  const sorted = [...new Set(references)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const value of sorted) {
    const last = runs[runs.length - 1];
    if (last && value === last[1] + 1) last[1] = value;
    else runs.push([value, value]);
  }
  return runs.map(([from, to]) => (from === to ? `C-${from}` : to === from + 1 ? `C-${from}, C-${to}` : `C-${from} a C-${to}`)).join(", ");
}

/**
 * V7.3-09 (16 nov 2026), FAL-10: what the colors of an image with
 * comparables mean. The subject, then only the markets of the pins the
 * image shows, in the order of the markets, each with the numbers it shows
 * (the dictamen's, per market); nothing when no comparable falls in the frame.
 */
export function croquisLegend(center: LatLon, zoom: number, pins: readonly ComparablePin[], subjectLegend = ""): CroquisLegendEntry[] {
  const shown = pinsInFrame(center, zoom, pins);
  if (!shown.length) return [];
  return [
    { color: SUBJECT_PIN_COLOR, label: subjectLegend.trim() || DEFAULT_SUBJECT_LEGEND, shape: "subject" },
    ...COMPARABLE_TYPES.flatMap((type): CroquisLegendEntry[] => {
      const numbers = shown.filter((pin) => pin.type === type).map((pin) => pin.reference);
      return numbers.length ? [{ color: COMPARABLE_PIN_COLORS[type], label: `${COMPARABLE_LEGEND_LABELS[type]}: ${pinNumbers(numbers)}`, shape: "comparable" }] : [];
    }),
  ];
}

const LEGEND_ROW = 18;
const LEGEND_PADDING = 8;
const LEGEND_FONT = 11;
const LEGEND_CHAR_WIDTH = 5.9;
const LEGEND_MARGIN = 10;
/** The credit to OpenStreetMap runs along the bottom (osm-base-map.ts): a legend there sits above it. */
const LEGEND_BOTTOM_ROOM = 26;

/** The legend's box on the image, in map pixels, in a corner. */
export function legendBox(entries: readonly CroquisLegendEntry[], corner: MapCorner) {
  const width = LEGEND_PADDING * 2 + 18 + Math.max("Simbología".length, ...entries.map((entry) => entry.label.length)) * LEGEND_CHAR_WIDTH;
  const height = LEGEND_PADDING * 2 + LEGEND_ROW * (entries.length + 1);
  const x = corner.endsWith("left") ? LEGEND_MARGIN : STATIC_MAP_SIZE.width - width - LEGEND_MARGIN;
  const y = corner.startsWith("top") ? LEGEND_MARGIN : STATIC_MAP_SIZE.height - height - LEGEND_BOTTOM_ROOM;
  return { x, y, width, height };
}

/** Corners tried for the legend, the top ones first; the north arrow keeps its own. */
const LEGEND_CORNERS: readonly MapCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/**
 * FAL-10: the free corner for the legend. Of the corners the north arrow
 * does not take, the one that covers the fewest pins (the subject's counts
 * double, it must never hide), the top ones first on a tie.
 */
export function legendCorner(
  entries: readonly CroquisLegendEntry[],
  northCorner: MapCorner,
  center: LatLon,
  zoom: number,
  pins: readonly ComparablePin[],
  subject: LatLon = center,
): MapCorner {
  const points = [subject, subject, ...pins.map((pin) => pin.point)].map((point) => imagePixel(center, zoom, point));
  // A pin a little outside the box still hides under it: its circle and its number reach that far.
  const reach = 14;
  const covered = (corner: MapCorner) => {
    const box = legendBox(entries, corner);
    return points.filter((at) => at.x >= box.x - reach && at.x <= box.x + box.width + reach && at.y >= box.y - reach && at.y <= box.y + box.height + reach).length;
  };
  const corners = LEGEND_CORNERS.filter((corner) => corner !== northCorner);
  return corners.reduce((best, corner) => (covered(corner) < covered(best) ? corner : best), corners[0]);
}

/** The legend as an SVG the size of the image (at `scale`), in a white box in the given corner (`legendCorner`). */
export function legendOverlaySvg(entries: readonly CroquisLegendEntry[], corner: MapCorner, scale = 2) {
  const width = STATIC_MAP_SIZE.width * scale;
  const height = STATIC_MAP_SIZE.height * scale;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  if (!entries.length) return `${open}</svg>`;
  const box = legendBox(entries, corner);
  const x = box.x * scale;
  const y = box.y * scale;
  const text = (dx: number, dy: number, value: string, weight: number) =>
    `<text x="${(x + dx * scale).toFixed(1)}" y="${(y + dy * scale).toFixed(1)}" font-family="${STREET_LABEL_FONT_FAMILY}" font-weight="${weight}" font-size="${LEGEND_FONT * scale}" fill="#1b2733">${escapeXml(value)}</text>`;
  const rows = entries.map((entry, index) => {
    const cy = LEGEND_PADDING + LEGEND_ROW * (index + 1) + LEGEND_ROW / 2;
    const cx = LEGEND_PADDING + 6;
    const symbol = entry.shape === "subject"
      ? `<path transform="translate(${(x + cx * scale).toFixed(1)} ${(y + (cy + 6) * scale).toFixed(1)}) scale(${scale})" d="M0 0C0 0-6-7-6-11.5a6 6 0 0 1 12 0C6-7 0 0 0 0z" fill="${entry.color}" stroke="#fff" stroke-width="1"/>`
      : `<circle cx="${(x + cx * scale).toFixed(1)}" cy="${(y + cy * scale).toFixed(1)}" r="${5.5 * scale}" fill="${entry.color}" stroke="#fff" stroke-width="${1.2 * scale}"/>`;
    return symbol + text(LEGEND_PADDING + 18, cy + LEGEND_FONT * 0.36, entry.label, 400);
  });
  return open
    + `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(box.width * scale).toFixed(1)}" height="${(box.height * scale).toFixed(1)}" rx="${4 * scale}" fill="#ffffff" fill-opacity="0.94" stroke="#9aa5b1" stroke-width="${scale}"/>`
    + text(LEGEND_PADDING, LEGEND_PADDING + LEGEND_ROW / 2 + LEGEND_FONT * 0.36, "Simbología", 700)
    + rows.join("")
    + "</svg>";
}

/** The legend of an image with comparables, its corner and its box; null when no comparable falls in the frame. */
export function croquisLegendPlacement(center: LatLon, zoom: number, pins: readonly ComparablePin[], northCorner: MapCorner, subject: LatLon = center, subjectLegend = "") {
  const entries = croquisLegend(center, zoom, pins, subjectLegend);
  if (!entries.length) return null;
  const corner = legendCorner(entries, northCorner, center, zoom, pinsInFrame(center, zoom, pins), subject);
  return { entries, corner, box: legendBox(entries, corner) };
}

/**
 * The subject's pin as an SVG the size of the image (at `scale`), its tip
 * on the subject, the same drop as on the interactive map (subject-map.tsx).
 * Composed last, over the comparables, their numbers and the legend, so
 * nothing hides it: until 24 nov 2026 it was the Static API's own marker,
 * under every overlay, and a comparable next door covered it. Nothing when
 * the subject falls outside the frame.
 */
export function subjectPinSvg(center: LatLon, zoom: number, subject: LatLon, scale = 2) {
  const width = STATIC_MAP_SIZE.width * scale;
  const height = STATIC_MAP_SIZE.height * scale;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  const at = imagePosition(center, zoom, subject);
  if (!at) return `${open}</svg>`;
  // The drop is drawn in a 30 × 40 box with its tip at (15, 38).
  const x = at.x * width - 15 * scale;
  const y = at.y * height - 38 * scale;
  return open
    + `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale})">`
    + `<path d="${SUBJECT_PIN_PATH}" fill="${SUBJECT_PIN_COLOR}" stroke="#fff" stroke-width="3"/>`
    + `<circle cx="15" cy="14" r="4" fill="#fff"/>`
    + `</g></svg>`;
}
