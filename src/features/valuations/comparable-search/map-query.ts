/**
 * The filters of «Buscar comparables» (in a valuation) as the query string of
 * /comparables, which the map of the firm's base reads (api.maps.comparables
 * and comparablesAround). Until V7.3-10 (16 nov 2026) the dialog opened its
 * map with no filter at all: the appraiser asked for at most 200 m² and the
 * map showed 260 and 300. Pure, so it is tested without a browser.
 */
import { buildComparableListHref } from "../comparable-base/comparable-list-params";
import type { StreetType } from "../calculation/comparable-card";
import { comparableClassOfType } from "../calculation/comparable-classes";
import { VALIDITY_STATUSES } from "../calculation/comparable-validity";
import { REVIEW_STATUSES } from "../calculation/comparable-review";
import type { ComparableType } from "../calculation/market-types";
import { SEARCH_KINDS, SEARCH_OPERATIONS, searchedTypes } from "./schemas";

/** What the dialog sends to its own search (api-client's ComparableSearchFilters), as far as the map needs it. */
export type SearchMapFilters = {
  text: string;
  areaMin?: number | null;
  areaMax?: number | null;
  priceMin: number | null;
  priceMax: number | null;
  state?: string;
  municipality?: string;
  neighborhood?: string;
  postalCode?: string;
  kind?: string;
  operation?: string;
  consultedFrom?: string;
  consultedTo?: string;
  streetType?: string;
  landAreaMin?: number | null;
  landAreaMax?: number | null;
  builtAreaMin?: number | null;
  builtAreaMax?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  landUse?: string;
  constructionType?: string;
  /** «Tipo de inmueble» of the card (comparable-kinds), apart from `kind` (land, built or both). */
  propertyKind?: string;
  /** «Estatus»: "VIGENTE" or "VENCIDO". */
  validity?: string;
  review?: string;
};

const oneOf = <T extends string>(value: string | undefined, allowed: readonly T[]) =>
  (value && (allowed as readonly string[]).includes(value) ? (value as T) : undefined);

/**
 * The query string of /comparables for the map, without the leading "?":
 * the comparable types of the market searched (or of the kind and operation
 * chosen), and every filter the map understands. The old single «Superficie»
 * (the area of each comparable's own type) goes as the land area of a land
 * market and as the built area of the others.
 */
export function searchMapQuery(type: ComparableType, filters: SearchMapFilters | null) {
  const kind = oneOf(filters?.kind, SEARCH_KINDS);
  const operation = oneOf(filters?.operation, SEARCH_OPERATIONS);
  const types = searchedTypes(type, kind, operation);
  const landMarket = types.every((item) => item.startsWith("TERRENO"));
  const href = buildComparableListHref({
    types,
    // The market's class only: a valuation's map never shows machinery among its real estate.
    assetClass: comparableClassOfType(type),
    kind: filters?.propertyKind?.trim() || "",
    q: filters?.text.trim(),
    state: filters?.state?.trim(),
    municipality: filters?.municipality?.trim(),
    neighborhood: filters?.neighborhood?.trim(),
    postalCode: filters?.postalCode?.trim(),
    priceMin: filters?.priceMin ?? null,
    priceMax: filters?.priceMax ?? null,
    landAreaMin: filters?.landAreaMin ?? (landMarket ? filters?.areaMin : null) ?? null,
    landAreaMax: filters?.landAreaMax ?? (landMarket ? filters?.areaMax : null) ?? null,
    builtAreaMin: filters?.builtAreaMin ?? (landMarket ? null : filters?.areaMin) ?? null,
    builtAreaMax: filters?.builtAreaMax ?? (landMarket ? null : filters?.areaMax) ?? null,
    bedrooms: filters?.bedrooms ?? null,
    bathrooms: filters?.bathrooms ?? null,
    landUse: filters?.landUse?.trim(),
    constructionType: filters?.constructionType?.trim(),
    consultedFrom: filters?.consultedFrom || null,
    consultedTo: filters?.consultedTo || null,
    streetType: (filters?.streetType as StreetType | undefined) || null,
    validity: oneOf(filters?.validity, VALIDITY_STATUSES) ?? null,
    review: oneOf(filters?.review, REVIEW_STATUSES) ?? null,
  });
  return href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
}

/** A year typed in a filter, when it is one. */
const typedYear = (value: string) => (/^\d{4}$/.test(value.trim()) ? Number(value.trim()) : null);

/**
 * The query string of /comparables for the map of «Buscar comparables» of
 * machinery (QA of 6 dic 2026, video 9.17 obs. 5: «uniformarlo»): the
 * machinery class only, for sale and for rent unless an operation is chosen,
 * with the same words, kind, brand and years as its list.
 */
export function machineryMapQuery(filters: { q: string; operation: "" | "VENTA" | "RENTA"; kind: string; brand: string; yearMin: string; yearMax: string } | null) {
  const types: ComparableType[] = filters?.operation === "VENTA" ? ["INMUEBLE_VENTA"] : filters?.operation === "RENTA" ? ["INMUEBLE_RENTA"] : ["INMUEBLE_VENTA", "INMUEBLE_RENTA"];
  const href = buildComparableListHref({
    types,
    assetClass: "MAQUINARIA",
    q: filters?.q.trim(),
    kind: filters?.kind.trim() || "",
    brand: filters?.brand.trim(),
    yearMin: filters ? typedYear(filters.yearMin) : null,
    yearMax: filters ? typedYear(filters.yearMax) : null,
  });
  return href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
}
