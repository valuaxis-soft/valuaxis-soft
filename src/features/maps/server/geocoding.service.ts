/**
 * Address search for the croquis panel, through the Geocoding API with the
 * server's key: the browser never calls Google with it. Nothing is stored.
 */
import { ValuationWorkflowError } from "@/features/valuations/services/valuation-workflow/errors";

import type { LatLon } from "../types";
import { MAPS_NOT_CONFIGURED, googleMapsServerKey } from "./google-maps-keys";

const GEOCODING_URL = "https://maps.googleapis.com/maps/api/geocode/json";
/** Results beyond this are rarely the one wanted and would clutter the list. */
const MAX_RESULTS = 5;
export const MAX_QUERY_LENGTH = 300;

export interface GeocodingResult {
  address: string;
  point: LatLon;
  /** Google's precision: "ROOFTOP" is the building, "APPROXIMATE" the colonia or town. */
  precision: string;
  /** The result is an area (a city, a colonia, a postal code), not an address: its point is a centroid, which faces no street. */
  approximate?: boolean;
  /** The street of the result (its «route»), when it has one: on a corner, the pin faces it and not the closest street. */
  street?: string;
}

/** Google's types of a result that is an area and not a place on a street. */
const AREA_TYPES = new Set(["country", "locality", "sublocality", "neighborhood", "colloquial_area", "postal_code", "postal_town", "political"]);

/** Whether a result of the Geocoding API is an area: Google says so in its precision ("APPROXIMATE") or in its types (a city, a state, a colonia). */
export function isAreaResult(result: { types?: readonly string[]; geometry: { location_type: string } }) {
  if (result.geometry.location_type === "APPROXIMATE") return true;
  return (result.types ?? []).some((type) => AREA_TYPES.has(type) || type.startsWith("administrative_area_level_") || type.startsWith("sublocality_level_"));
}

interface GeocodingResponse {
  status: string;
  error_message?: string;
  results?: { formatted_address: string; types?: string[]; address_components?: { long_name?: string; types?: string[] }[]; geometry: { location: { lat: number; lng: number }; location_type: string } }[];
}

/** The Geocoding API's answer for a query, Mexico first; empty when nothing matches. Only the typed address goes to Google: no data of the valuation, its owner or its solicitante. */
export async function geocodeAddress(query: string, fetchImpl: typeof fetch = fetch, key = googleMapsServerKey()): Promise<GeocodingResult[]> {
  if (!key) throw new ValuationWorkflowError(MAPS_NOT_CONFIGURED, 503);
  const text = query.trim().slice(0, MAX_QUERY_LENGTH);
  if (!text) return [];
  const params = new URLSearchParams({ address: text, region: "mx", language: "es", key });
  const response = await fetchImpl(`${GEOCODING_URL}?${params.toString()}`);
  if (!response.ok) throw new Error(`Geocoding API answered ${response.status}`);
  const body = (await response.json()) as GeocodingResponse;
  if (body.status === "ZERO_RESULTS") return [];
  if (body.status !== "OK") {
    // The key is rejected or the API is not enabled: the message names the cause, the client gets a generic one.
    console.error(`[GEOCODING] ${body.status}: ${body.error_message ?? ""}`);
    throw new ValuationWorkflowError("La búsqueda de direcciones no está disponible; revisa la llave de Google Maps.", 503);
  }
  return (body.results ?? []).slice(0, MAX_RESULTS).map((result) => {
    const street = result.address_components?.find((component) => component.types?.includes("route"))?.long_name?.trim();
    return {
      address: result.formatted_address,
      point: [result.geometry.location.lat, result.geometry.location.lng],
      precision: result.geometry.location_type,
      approximate: isAreaResult(result),
      ...(street ? { street: street.slice(0, 200) } : {}),
    };
  });
}
