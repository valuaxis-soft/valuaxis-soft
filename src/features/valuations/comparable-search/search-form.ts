/**
 * The form of «Buscar comparables» in the firm's base, as data: what the
 * appraiser typed and chose, the filters it sends, what it says when nothing
 * is found and how it names what it found. Pure, so it is tested without a
 * browser.
 *
 * Video 9.4 (3 Dec 2026): one «Tipo de inmueble» (there were two, and the one
 * left in «Otro…» emptied the search without saying so), the type and the
 * operation first with the zone and the status, and the rest under «Más
 * filtros», the areas last (video 9.5, 10:40).
 */
import { STREET_TYPE_LABELS, type StreetType } from "../calculation/comparable-card";
import { parseDecimal } from "../calculation/free-formula";
import { VALIDITY_STATUS_LABELS, type ValidityStatus } from "../calculation/comparable-validity";
import { isBuiltInStatus, REVIEW_STATUS_LABELS } from "../calculation/comparable-review";
import { isLandComparableType, isRentComparableType, type ComparableType } from "../calculation/market-types";
import { SEARCH_TEXT_MIN, searchText } from "./normalize";
import { searchedTypes } from "./schemas";

/** «Tipo de inmueble»: any, land, any building, or one kind of the card (a key of comparable-kinds). */
export const KIND_ANY = "TODOS";
export const KIND_LAND = "TERRENO";
export const KIND_BUILT = "CONSTRUIDO";

export const OPERATION_LABELS = { VENTA: "Venta", RENTA: "Renta", TODAS: "Cualquiera" } as const;
export type SearchOperation = keyof typeof OPERATION_LABELS;

/** The places and choices of the form; empty does not filter. */
export const PLACE_KEYS = [
  "state", "municipality", "neighborhood", "postalCode", "operation", "consultedFrom", "consultedTo", "streetType", "landUse", "constructionType",
  "validity", "review",
] as const;
type PlaceKey = (typeof PLACE_KEYS)[number];
/** V7.3-12: the land and the built area apart, as in /comparables («Superficie» alone did not say which). */
export type RangeKey = "landAreaMin" | "landAreaMax" | "builtAreaMin" | "builtAreaMax" | "priceMin" | "priceMax" | "bedrooms" | "bathrooms";
export type SearchDraft = Record<"text" | "kindChoice" | RangeKey | PlaceKey, string>;

/** The kind of the market searched for: land for a land market, any building for the others. */
export const defaultKindChoice = (type: ComparableType) => (isLandComparableType(type) ? KIND_LAND : KIND_BUILT);

/** The kind and operation start as those of the market searched for; «Cualquiera» widens them. */
export const emptySearchDraft = (type: ComparableType): SearchDraft => ({
  text: "", landAreaMin: "", landAreaMax: "", builtAreaMin: "", builtAreaMax: "", priceMin: "", priceMax: "", bedrooms: "", bathrooms: "",
  state: "", municipality: "", neighborhood: "", postalCode: "", consultedFrom: "", consultedTo: "", streetType: "", landUse: "", constructionType: "",
  validity: "", review: "",
  kindChoice: defaultKindChoice(type),
  operation: isRentComparableType(type) ? "RENTA" : "VENTA",
});

const RANGE_LABELS: Record<RangeKey, string> = {
  landAreaMin: "la superficie de terreno mínima", landAreaMax: "la superficie de terreno máxima",
  builtAreaMin: "la superficie construida mínima", builtAreaMax: "la superficie construida máxima",
  priceMin: "el precio mínimo", priceMax: "el precio máximo", bedrooms: "las recámaras", bathrooms: "los baños",
};
const RANGE_KEYS = Object.keys(RANGE_LABELS) as RangeKey[];

/** The fields under «Más filtros»: what the quick search (zone, kind, operation, status) leaves out. */
export const ADVANCED_KEYS = [
  "state", "municipality", "neighborhood", "postalCode", "streetType", "consultedFrom", "consultedTo", "landUse", "constructionType", ...RANGE_KEYS,
] as const satisfies readonly (keyof SearchDraft)[];

/** How many of «Más filtros» are set: the summary says it, and the section opens with them. */
export const advancedFilterCount = (draft: SearchDraft) => ADVANCED_KEYS.filter((key) => draft[key].trim()).length;

/** The type, operation and kind of the card the choice of «Tipo de inmueble» sends. */
export function kindFilters(choice: string): { kind: "TERRENO" | "CONSTRUIDO" | "TODOS"; propertyKind: string } {
  if (choice === KIND_LAND || choice === KIND_BUILT || choice === KIND_ANY) return { kind: choice, propertyKind: "" };
  // One kind of the card: in any market, as /comparables filters it (a firm's own kind may be land or not).
  return { kind: "TODOS", propertyKind: choice };
}

/** The search's filters as api-client sends them. */
export type SearchFormFilters = {
  text: string;
  areaMin: null;
  areaMax: null;
  priceMin: number | null;
  priceMax: number | null;
  landAreaMin: number | null;
  landAreaMax: number | null;
  builtAreaMin: number | null;
  builtAreaMax: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  kind?: string;
  operation?: string;
  propertyKind?: string;
} & Partial<Record<Exclude<PlaceKey, "operation">, string>>;

/** The filters the form holds, or what the appraiser has to correct. */
export function searchFiltersOf(draft: SearchDraft, type: ComparableType): { filters: SearchFormFilters } | { error: string } {
  const defaults = emptySearchDraft(type);
  const filtered = [...RANGE_KEYS, ...PLACE_KEYS.filter((key) => key !== "operation")].some((key) => draft[key].trim())
    || draft.kindChoice !== defaults.kindChoice || draft.operation !== defaults.operation;
  if (draft.text.trim() ? searchText(draft.text).length < SEARCH_TEXT_MIN : !filtered) {
    return { error: `Escribe al menos ${SEARCH_TEXT_MIN} letras de la zona, colonia, municipio o calle, o usa un filtro.` };
  }
  if (draft.postalCode.trim() && !/^\d{5}$/.test(draft.postalCode.trim())) return { error: "El código postal lleva 5 dígitos." };
  if (draft.consultedFrom && draft.consultedTo && draft.consultedFrom > draft.consultedTo) {
    return { error: "La fecha de consulta final debe ser igual o posterior a la inicial." };
  }
  const ranges = Object.fromEntries(RANGE_KEYS.map((key) => [key, null])) as Record<RangeKey, number | null>;
  for (const key of RANGE_KEYS) {
    if (!draft[key].trim()) continue;
    const value = parseDecimal(draft[key]);
    if (value === null || value <= 0) return { error: `Revisa ${RANGE_LABELS[key]}: debe ser un número mayor que cero.` };
    ranges[key] = value;
  }
  if (ranges.landAreaMin !== null && ranges.landAreaMax !== null && ranges.landAreaMin > ranges.landAreaMax) {
    return { error: "La superficie de terreno máxima debe ser mayor o igual que la mínima." };
  }
  if (ranges.builtAreaMin !== null && ranges.builtAreaMax !== null && ranges.builtAreaMin > ranges.builtAreaMax) {
    return { error: "La superficie construida máxima debe ser mayor o igual que la mínima." };
  }
  if (ranges.priceMin !== null && ranges.priceMax !== null && ranges.priceMin > ranges.priceMax) {
    return { error: "El precio máximo debe ser mayor o igual que el mínimo." };
  }
  const places = Object.fromEntries(PLACE_KEYS.flatMap((key) => (draft[key].trim() ? [[key, draft[key].trim()]] : [])));
  // The market's own kind and operation are not sent: the server starts from them.
  const { kind, propertyKind } = kindFilters(draft.kindChoice);
  const defaultKind = kindFilters(defaults.kindChoice).kind;
  if (places.operation === defaults.operation) delete places.operation;
  return {
    filters: {
      text: draft.text.trim(), areaMin: null, areaMax: null, ...ranges, ...places,
      ...(kind !== defaultKind ? { kind } : {}),
      ...(propertyKind ? { propertyKind } : {}),
    },
  };
}

/** The comparable types the form asks for: those of its kind and operation. */
export function searchedTypesOf(draft: Pick<SearchDraft, "kindChoice" | "operation">, type: ComparableType) {
  const operation = (["VENTA", "RENTA", "TODAS"] as const).find((item) => item === draft.operation);
  return searchedTypes(type, kindFilters(draft.kindChoice).kind, operation);
}

/**
 * What was found, in words (video 9.4, 09:44: «me encontró veinte, pero
 * veinte qué»): «20 terrenos en venta», «1 casa en renta», «3 terrenos y
 * casas en venta», «5 comparables».
 */
export function foundCountText(count: number, types: readonly ComparableType[]) {
  const one = count === 1;
  const land = types.some(isLandComparableType);
  const built = types.some((item) => !isLandComparableType(item));
  const sale = types.some((item) => !isRentComparableType(item));
  const rent = types.some(isRentComparableType);
  const nouns = [land ? (one ? "terreno" : "terrenos") : null, built ? (one ? "casa" : "casas") : null].filter(Boolean);
  if (!types.length || (land && built && sale && rent)) return `${count} ${one ? "comparable" : "comparables"}`;
  const operation = sale && rent ? "en venta y renta" : rent ? "en renta" : "en venta";
  return `${count} ${nouns.join(one ? " o " : " y ")} ${operation}`;
}

/**
 * The filters set besides the text, in words: what a search that found
 * nothing was asked with (video 9.4, 07:03: «Otro…» left in a filter emptied
 * it and nothing said why). `kindLabel` names the choice of «Tipo de inmueble».
 */
export function activeFilterTexts(draft: SearchDraft, type: ComparableType, kindLabel: string): string[] {
  const defaults = emptySearchDraft(type);
  const texts: string[] = [];
  if (draft.kindChoice !== defaults.kindChoice) texts.push(`Tipo de inmueble: ${kindLabel}`);
  if (draft.operation !== defaults.operation) texts.push(`Operación: ${OPERATION_LABELS[draft.operation as SearchOperation] ?? draft.operation}`);
  if (draft.validity) texts.push(`Estatus: ${VALIDITY_STATUS_LABELS[draft.validity as ValidityStatus] ?? draft.validity}`);
  if (draft.review) texts.push(`Revisión: ${isBuiltInStatus(draft.review) ? REVIEW_STATUS_LABELS[draft.review] : draft.review}`);
  const named: Array<[keyof SearchDraft, string]> = [
    ["state", "Estado"], ["municipality", "Municipio"], ["neighborhood", "Colonia"], ["postalCode", "C.P."],
    ["consultedFrom", "Consultado desde"], ["consultedTo", "Consultado hasta"], ["landUse", "Uso de suelo"], ["constructionType", "Tipo de construcción"],
    ["landAreaMin", "Sup. de terreno desde"], ["landAreaMax", "Sup. de terreno hasta"], ["builtAreaMin", "Sup. construida desde"], ["builtAreaMax", "Sup. construida hasta"],
    ["bedrooms", "Recámaras"], ["bathrooms", "Baños"], ["priceMin", "Precio desde"], ["priceMax", "Precio hasta"],
  ];
  if (draft.streetType) texts.push(`Vialidad: ${STREET_TYPE_LABELS[draft.streetType as StreetType] ?? draft.streetType}`);
  for (const [key, label] of named) if (draft[key].trim()) texts.push(`${label}: ${draft[key].trim()}`);
  return texts;
}

/** The form without its filters: the text kept, the kind and operation of the market. */
export const withoutFilters = (draft: SearchDraft, type: ComparableType): SearchDraft => ({ ...emptySearchDraft(type), text: draft.text });
