/**
 * The layers of the map of comparables, one per type like folders, as the
 * client approved them in the demonstration: each with its color, a filled
 * pin for a valid comparable and a hollow one for an expired one. Pure.
 */
import { COMPARABLE_TYPE_LABELS, COMPARABLE_TYPES, type ComparableType } from "@/features/valuations/calculation/market-types";

export interface BaseMapLayer {
  type: ComparableType;
  title: string;
  color: string;
}

/**
 * In the order of the demonstration: buildings for sale first, land for rent
 * last. On the map the buildings read «Casas» (video 9.5, 12:42: «todo lo que
 * diga inmuebles, pues casas»); the markets of a valuation keep their names.
 */
export const BASE_MAP_LAYERS: readonly BaseMapLayer[] = [
  { type: "INMUEBLE_VENTA", title: "Casas en venta", color: "#1f7ac2" },
  { type: "TERRENO_VENTA", title: COMPARABLE_TYPE_LABELS.TERRENO_VENTA, color: "#2f8a4f" },
  { type: "INMUEBLE_RENTA", title: "Casas en renta", color: "#8e44ad" },
  { type: "TERRENO_RENTA", title: COMPARABLE_TYPE_LABELS.TERRENO_RENTA, color: "#b06d10" },
];

export function baseMapLayer(type: ComparableType) {
  return BASE_MAP_LAYERS.find((layer) => layer.type === type) ?? BASE_MAP_LAYERS[0];
}

export type LayerVisibility = Readonly<Record<ComparableType, boolean>>;

/** Every layer on, or only the ones given. */
export function layerVisibility(on: readonly ComparableType[] = COMPARABLE_TYPES): LayerVisibility {
  return Object.fromEntries(COMPARABLE_TYPES.map((type) => [type, on.includes(type)])) as Record<ComparableType, boolean>;
}

export interface PinStyle {
  fill: string;
  stroke: string;
}

/** Filled with the layer's color while valid; white with the color as border once expired. */
export function pinStyle(type: ComparableType, expired: boolean): PinStyle {
  const { color } = baseMapLayer(type);
  return expired ? { fill: "#ffffff", stroke: color } : { fill: color, stroke: "#ffffff" };
}

/** The pins of the layers that are on. */
export function visiblePins<T extends { type: ComparableType }>(pins: readonly T[], layers: LayerVisibility) {
  return pins.filter((pin) => layers[pin.type]);
}

/** How many pins each layer has, for the counts next to the checkboxes. */
export function countByLayer(pins: readonly { type: ComparableType }[]): Record<ComparableType, number> {
  const counts = Object.fromEntries(COMPARABLE_TYPES.map((type) => [type, 0])) as Record<ComparableType, number>;
  for (const pin of pins) counts[pin.type] += 1;
  return counts;
}

/** The firm's valuations on the map: dark squares, like the demonstration. */
export const VALUATION_PIN_COLOR = "#0b3a5b";
/** The center and circle of the radius search. */
export const RADIUS_COLOR = "#1f7ac2";

/**
 * The layers by kind (video 8.12, 16:20: «casas en venta, casas en renta,
 * oficinas, naves industriales… según los comparables que ya tenga»): a
 * layer per kind and operation among the pins, in the order of the markets,
 * with its count. Only the kinds that have comparables are listed.
 */
export interface KindLayer {
  key: string;
  type: ComparableType;
  title: string;
  color: string;
  count: number;
}

/** The layer of a pin: its market and its kind. */
export const kindLayerKey = (pin: { type: ComparableType; kind?: { key: string } | null }) => `${pin.type}|${pin.kind?.key ?? ""}`;

const operationOf = (type: ComparableType) => (type === "INMUEBLE_RENTA" || type === "TERRENO_RENTA" ? "en renta" : "en venta");

/**
 * What a pin is, in words: its kind and operation («Casa habitación en
 * venta») or, without a kind, its market as the map names it («Casas en
 * venta (sin tipo)»).
 */
export function pinMarketTitle(pin: { type: ComparableType; kind?: { label: string } | null }) {
  return pin.kind ? `${pin.kind.label} ${operationOf(pin.type)}` : `${baseMapLayer(pin.type).title} (sin tipo)`;
}

/**
 * The quick filters over the map (video 9.4, 09:15: «el filtro de terrenos,
 * inmuebles… poder cambiar rápidamente»): land or buildings, sale or rent,
 * each a pair of the four markets.
 */
export const QUICK_LAYER_GROUPS = [
  { key: "terrenos", label: "Terrenos", types: ["TERRENO_VENTA", "TERRENO_RENTA"] },
  { key: "casas", label: "Casas", types: ["INMUEBLE_VENTA", "INMUEBLE_RENTA"] },
  { key: "venta", label: "Venta", types: ["TERRENO_VENTA", "INMUEBLE_VENTA"] },
  { key: "renta", label: "Renta", types: ["TERRENO_RENTA", "INMUEBLE_RENTA"] },
] as const satisfies ReadonlyArray<{ key: string; label: string; types: readonly ComparableType[] }>;
/** A quick filter: the four of a property map, or «Venta» and «Renta» of the machinery one. */
export type QuickLayerGroup = { key: string; label: string; types: readonly ComparableType[] };
/** The quick filters of a machinery map (QA of 6 dic 2026): its cards are for sale or for rent, never land. */
export const MACHINERY_QUICK_LAYER_GROUPS: readonly QuickLayerGroup[] = [
  { key: "venta", label: "Venta", types: ["INMUEBLE_VENTA"] },
  { key: "renta", label: "Renta", types: ["INMUEBLE_RENTA"] },
];

/** On while any market of the group is on. */
export const quickGroupOn = (layers: LayerVisibility, group: QuickLayerGroup) => group.types.some((type) => layers[type]);

/**
 * The layers after pressing a quick filter: off, its markets go off; on, the
 * markets of the group that cross the other axis (land or buildings with sale
 * or rent) as it is on, or all of the group when nothing of that axis is on.
 */
export function toggledQuickGroup(layers: LayerVisibility, group: QuickLayerGroup): LayerVisibility {
  const next = { ...layers };
  if (quickGroupOn(layers, group)) {
    for (const type of group.types) next[type] = false;
    return next;
  }
  const axis = group.key === "terrenos" || group.key === "casas" ? ["venta", "renta"] : ["terrenos", "casas"];
  const crossing = QUICK_LAYER_GROUPS.filter((item) => axis.includes(item.key) && quickGroupOn(layers, item));
  for (const type of group.types) {
    next[type] = !crossing.length || crossing.some((item) => (item.types as readonly ComparableType[]).includes(type));
  }
  return next;
}

export function kindLayersOf(pins: readonly { type: ComparableType; kind?: { key: string; label: string } | null }[]): KindLayer[] {
  const layers = new Map<string, KindLayer>();
  for (const pin of pins) {
    const key = kindLayerKey(pin);
    const known = layers.get(key);
    if (known) {
      known.count += 1;
      continue;
    }
    const market = baseMapLayer(pin.type);
    layers.set(key, {
      key,
      type: pin.type,
      title: pinMarketTitle(pin),
      color: market.color,
      count: 1,
    });
  }
  const rank = (type: ComparableType) => BASE_MAP_LAYERS.findIndex((layer) => layer.type === type);
  return [...layers.values()].sort((a, b) => rank(a.type) - rank(b.type) || a.title.localeCompare(b.title, "es-MX"));
}

/** The pins of the layers on: their market on and their kind not taken off. */
export function visibleKindPins<T extends { type: ComparableType; kind?: { key: string } | null }>(pins: readonly T[], layers: LayerVisibility, hidden: ReadonlySet<string>) {
  return pins.filter((pin) => layers[pin.type] && !hidden.has(kindLayerKey(pin)));
}
