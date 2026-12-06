/**
 * The query string of /comparables (the firm's base of comparables) as safe
 * values, and back. Pure, so it is tested without a request; anything that
 * does not parse is left out rather than rejected.
 */
import { OPERATION_TYPES, STREET_TYPES, type OperationType, type StreetType } from "../calculation/comparable-card";
import { COMPARABLE_CLASSES, type ComparableClass } from "../calculation/comparable-classes";
import { isKnownKindKey } from "../calculation/comparable-kinds";
import { VALIDITY_STATUSES, type ValidityStatus } from "../calculation/comparable-validity";
import { REVIEW_STATUSES, type BuiltInReviewStatus } from "../calculation/comparable-review";
import { COMPARABLE_TYPES, type ComparableType } from "../calculation/market-types";

export const COMPARABLE_LIST_PAGE_SIZE = 25;
const TEXT_MAX_LENGTH = 100;
const MAX_PAGE = 10_000;

export const COMPARABLE_SORTS = [
  "reciente", "antiguo", "precio_asc", "precio_desc", "superficie_asc", "superficie_desc", "numero", "numero_desc",
  "ubicacion_asc", "ubicacion_desc", "tipo_asc", "tipo_desc", "vigencia_asc", "vigencia_desc",
] as const;
export type ComparableSort = (typeof COMPARABLE_SORTS)[number];
export const COMPARABLE_SORT_LABELS: Record<ComparableSort, string> = {
  reciente: "Actualizados recientemente",
  antiguo: "Actualizados hace más tiempo",
  precio_asc: "Precio: menor a mayor",
  precio_desc: "Precio: mayor a menor",
  superficie_asc: "Superficie: menor a mayor",
  superficie_desc: "Superficie: mayor a menor",
  numero: "Número (C-00001 primero)",
  numero_desc: "Número (el más reciente primero)",
  ubicacion_asc: "Ubicación: A a Z",
  ubicacion_desc: "Ubicación: Z a A",
  tipo_asc: "Tipo: terrenos primero",
  tipo_desc: "Tipo: inmuebles primero",
  vigencia_asc: "Vigencia: vence primero",
  vigencia_desc: "Vigencia: vence al último",
};

/** How a count filter compares: exactly that many, at least or at most. */
export const COUNT_MODES = ["al_menos", "exacto", "hasta"] as const;
export type CountMode = (typeof COUNT_MODES)[number];
export const COUNT_MODE_LABELS: Record<CountMode, string> = { al_menos: "Al menos", exacto: "Exactamente", hasta: "Hasta" };

/** The base as a table, or on the map (etapa 3 of the maps); the filters are the same. */
export const COMPARABLE_VIEWS = ["lista", "mapa"] as const;
export type ComparableView = (typeof COMPARABLE_VIEWS)[number];

/** With coordinates (on the map) or without them ("sin ubicar"). */
export const LOCATED_FILTERS = ["con", "sin"] as const;
export type LocatedFilter = (typeof LOCATED_FILTERS)[number];
export const LOCATED_FILTER_LABELS: Record<LocatedFilter, string> = { con: "Con ubicación en el mapa", sin: "Sin ubicar" };

export type ComparableListParams = {
  view: ComparableView;
  page: number;
  /** Words of the location, use or source, or a comparable's number ("C-00123"). */
  q: string;
  /** Comparables used in valuations of this client. */
  client: string;
  state: string;
  municipality: string;
  neighborhood: string;
  subdivision: string;
  postalCode: string;
  /** Empty: every type. */
  types: ComparableType[];
  operation: OperationType | null;
  /** Real estate or machinery (`clase=`); null, both. They never mix in a valuation's search or map. */
  assetClass: ComparableClass | null;
  /** «Tipo de inmueble / de bien» (`tipoBien=`), a key of Valuaxis or of the firm; empty, every kind. */
  kind: string;
  /**
   * A machine's or vehicle's «Marca» (`marca=`, its words) and «Año» from and
   * to (`anioDesde=`, `anioHasta=`): the filters of «Buscar comparables» of
   * machinery and of its map (video 9.17, obs. 5). The page does not offer them.
   */
  brand?: string;
  yearMin?: number | null;
  yearMax?: number | null;
  constructionType: string;
  landUse: string;
  /** Words of the source or portal of the listing ("Inmuebles24"). */
  source: string;
  /** An added characteristic of the comparable: its name and, optionally, words of its value. */
  attribute: string;
  attributeValue: string;
  landAreaMin: number | null;
  landAreaMax: number | null;
  builtAreaMin: number | null;
  builtAreaMax: number | null;
  /** Bedrooms and bathrooms (halves too), compared as their mode says; at least by default. */
  bedrooms: number | null;
  bedroomsMode: CountMode;
  bathrooms: number | null;
  bathroomsMode: CountMode;
  /** Offer price (or monthly rent) from and to. */
  priceMin: number | null;
  priceMax: number | null;
  /** "Fecha de alta / actualización" from and to, YYYY-MM-DD, both inclusive. */
  from: string | null;
  to: string | null;
  validity: ValidityStatus | null;
  /** «Revisión» of «Buscar comparables» (video 9.5, 10:40): one state of the review; «Sin revisar» counts the ones never reviewed. */
  review?: BuiltInReviewStatus | null;
  located: LocatedFilter | null;
  /**
   * "Fecha de consulta" from and to and «Tipo de vialidad», the filters of
   * «Buscar comparables» in the valuation, so its map shows what its list
   * shows (V7.3-10). The page's own filters do not offer them.
   */
  consultedFrom?: string | null;
  consultedTo?: string | null;
  streetType?: StreetType | null;
  sort: ComparableSort;
};

type RawParam = string | string[] | undefined;

const first = (value: RawParam) => (Array.isArray(value) ? value[0] : value);
const all = (value: RawParam) => (Array.isArray(value) ? value : value === undefined ? [] : [value]);
/** The search takes the address of a listing. */
const SEARCH_MAX_LENGTH = 500;
const textOf = (value: RawParam, max = TEXT_MAX_LENGTH) => (first(value) ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();

function pageOf(value: RawParam) {
  const raw = first(value)?.trim() ?? "";
  if (!/^\d+$/.test(raw)) return 1;
  const page = Number.parseInt(raw, 10);
  return page < 1 ? 1 : Math.min(page, MAX_PAGE);
}

/** "1,250.5" or "1250,5" → 1250.5; null when empty, negative or not a number. */
function numberOf(value: RawParam) {
  const raw = textOf(value).replace(/\s/g, "");
  if (!raw) return null;
  const normalized = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replace(/,/g, "") : raw.replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1e12 ? parsed : null;
}

/** A model year, 1900–2100; null otherwise. */
function yearOf(value: RawParam) {
  const raw = textOf(value);
  if (!/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  return year >= 1900 && year <= 2100 ? year : null;
}

function dayOf(value: RawParam) {
  const raw = textOf(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === raw ? raw : null;
}

function oneOf<T extends string>(value: RawParam, allowed: readonly T[], map: (raw: string) => string = (raw) => raw) {
  const raw = map(textOf(value));
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : null;
}

export function parseComparableListParams(searchParams: Record<string, RawParam>): ComparableListParams {
  const postalCode = textOf(searchParams.cp);
  return {
    view: oneOf(searchParams.vista, COMPARABLE_VIEWS) ?? "lista",
    page: pageOf(searchParams.page),
    q: textOf(searchParams.q, SEARCH_MAX_LENGTH),
    client: textOf(searchParams.cliente),
    state: textOf(searchParams.estado),
    municipality: textOf(searchParams.municipio),
    neighborhood: textOf(searchParams.colonia),
    subdivision: textOf(searchParams.fraccionamiento),
    postalCode: /^\d{5}$/.test(postalCode) ? postalCode : "",
    types: [...new Set(all(searchParams.tipo).map((item) => item.trim().toUpperCase()))]
      .filter((item): item is ComparableType => (COMPARABLE_TYPES as readonly string[]).includes(item)),
    operation: oneOf(searchParams.operacion, OPERATION_TYPES, (raw) => raw.toUpperCase()),
    assetClass: oneOf(searchParams.clase, COMPARABLE_CLASSES, (raw) => raw.toUpperCase()),
    kind: isKnownKindKey(textOf(searchParams.tipoBien)) ? textOf(searchParams.tipoBien) : "",
    brand: textOf(searchParams.marca),
    yearMin: yearOf(searchParams.anioDesde),
    yearMax: yearOf(searchParams.anioHasta),
    constructionType: textOf(searchParams.construccion),
    landUse: textOf(searchParams.uso),
    source: textOf(searchParams.fuente),
    attribute: textOf(searchParams.caracteristica),
    attributeValue: textOf(searchParams.valorCaracteristica),
    landAreaMin: numberOf(searchParams.terrenoMin),
    landAreaMax: numberOf(searchParams.terrenoMax),
    builtAreaMin: numberOf(searchParams.construidaMin),
    builtAreaMax: numberOf(searchParams.construidaMax),
    bedrooms: numberOf(searchParams.recamaras),
    bedroomsMode: oneOf(searchParams.recamarasModo, COUNT_MODES) ?? "al_menos",
    bathrooms: numberOf(searchParams.banos),
    bathroomsMode: oneOf(searchParams.banosModo, COUNT_MODES) ?? "al_menos",
    priceMin: numberOf(searchParams.precioMin),
    priceMax: numberOf(searchParams.precioMax),
    from: dayOf(searchParams.desde),
    to: dayOf(searchParams.hasta),
    validity: oneOf(searchParams.vigencia, VALIDITY_STATUSES, (raw) => raw.toUpperCase()),
    review: oneOf(searchParams.revision, REVIEW_STATUSES, (raw) => raw.toUpperCase()),
    located: oneOf(searchParams.ubicacion, LOCATED_FILTERS),
    consultedFrom: dayOf(searchParams.consultaDesde),
    consultedTo: dayOf(searchParams.consultaHasta),
    streetType: oneOf(searchParams.vialidad, STREET_TYPES, (raw) => raw.toUpperCase()),
    sort: oneOf(searchParams.orden, COMPARABLE_SORTS) ?? "reciente",
  };
}

/** Whether any filter beyond the text and the order is set: the page opens its "Más filtros" then. */
export function hasAdvancedFilters(params: ComparableListParams) {
  return Boolean(params.client || params.state || params.municipality || params.neighborhood || params.subdivision || params.postalCode
    || params.types.length || params.operation || params.assetClass || params.kind || params.brand || params.yearMin != null || params.yearMax != null || params.constructionType || params.landUse || params.source || params.attribute || params.attributeValue
    || [params.landAreaMin, params.landAreaMax, params.builtAreaMin, params.builtAreaMax, params.bedrooms, params.bathrooms, params.priceMin, params.priceMax]
      .some((value) => value !== null)
    || params.from || params.to || params.validity || params.review || params.located || params.consultedFrom || params.consultedTo || params.streetType);
}

export const hasFilters = (params: ComparableListParams) => Boolean(params.q) || hasAdvancedFilters(params);

/** The /comparables href with these filters; page 1, the list view, the default order and empty values are left out. */
export function buildComparableListHref(params: Partial<ComparableListParams>) {
  const query = new URLSearchParams();
  const set = (key: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== "") query.set(key, String(value));
  };
  set("q", params.q);
  set("cliente", params.client);
  set("estado", params.state);
  set("municipio", params.municipality);
  set("colonia", params.neighborhood);
  set("fraccionamiento", params.subdivision);
  set("cp", params.postalCode);
  for (const type of params.types ?? []) query.append("tipo", type);
  set("operacion", params.operation?.toLowerCase());
  set("clase", params.assetClass?.toLowerCase());
  set("tipoBien", params.kind);
  set("marca", params.brand);
  set("anioDesde", params.yearMin);
  set("anioHasta", params.yearMax);
  set("construccion", params.constructionType);
  set("uso", params.landUse);
  set("fuente", params.source);
  set("caracteristica", params.attribute);
  set("valorCaracteristica", params.attributeValue);
  set("terrenoMin", params.landAreaMin);
  set("terrenoMax", params.landAreaMax);
  set("construidaMin", params.builtAreaMin);
  set("construidaMax", params.builtAreaMax);
  set("recamaras", params.bedrooms);
  if (params.bedroomsMode && params.bedroomsMode !== "al_menos") set("recamarasModo", params.bedroomsMode);
  set("banos", params.bathrooms);
  if (params.bathroomsMode && params.bathroomsMode !== "al_menos") set("banosModo", params.bathroomsMode);
  set("precioMin", params.priceMin);
  set("precioMax", params.priceMax);
  set("desde", params.from);
  set("hasta", params.to);
  set("vigencia", params.validity?.toLowerCase());
  set("revision", params.review?.toLowerCase());
  set("ubicacion", params.located);
  set("consultaDesde", params.consultedFrom);
  set("consultaHasta", params.consultedTo);
  set("vialidad", params.streetType);
  if (params.sort && params.sort !== "reciente") query.set("orden", params.sort);
  if (params.page && params.page > 1) query.set("page", String(params.page));
  if (params.view === "mapa") query.set("vista", "mapa");
  const text = query.toString();
  return text ? `/comparables?${text}` : "/comparables";
}
