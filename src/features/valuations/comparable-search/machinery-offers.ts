/**
 * A listing found with «Buscar con IA» in the machinery panel, as an offer of
 * its market approach (MEH book: «Resumen de comparables» and «Información de
 * contacto», whose contact and phone the appraiser writes by hand). Only what the listing gave, each datum in its column: brand,
 * model, year and km or hours (video 9.10: they came empty and all in
 * «Observaciones»). Without a date in the listing, the offer is dated the day
 * it was consulted, as the cards of the markets (V8.1). Pure.
 */
import { emptyOffer, type MachineryOfferDto } from "../calculation/machinery-types";
import { formatComparableId, todayInMexico } from "../calculation/comparable-card";
import type { WebListingCandidate } from "./web-listings";

type ListingOfOffer = Pick<WebListingCandidate,
  "title" | "price" | "currency" | "listingDate" | "portal" | "url" | "neighborhood" | "municipality" | "state"
  | "reference" | "notes"> & Partial<Pick<WebListingCandidate, "brand" | "model" | "year" | "mileage" | "hours" | "amenities">>;

const dayOf = (iso: string) => iso.split("-").reverse().join("/");

export function offerFromListing(candidate: ListingOfOffer, folio: number | null, index: number, today: string = todayInMexico()): MachineryOfferDto {
  const place = [candidate.reference, candidate.neighborhood, candidate.municipality, candidate.state].filter(Boolean).join(", ");
  const card = formatComparableId(folio);
  // A price in dollars is not a price in pesos: it stays in the notes, as published, for the appraiser to convert.
  const dollars = candidate.currency === "USD" && candidate.price !== null;
  // A vehicle's use is in km, a machine's in hours: the column «Kms» / «Horas» takes the one the listing published.
  const use = candidate.mileage != null ? candidate.mileage : candidate.hours ?? null;
  const notes = [
    candidate.notes,
    dollars ? `Precio publicado: USD ${candidate.price?.toLocaleString("es-MX")}` : null,
    candidate.listingDate ? null : "Fecha de consulta: el anuncio no publica la suya",
    `Búsqueda con IA, sin verificar${card ? `; ficha ${card} de la base del despacho` : ""}`,
  ].filter(Boolean).join(". ");
  return {
    ...emptyOffer(index),
    // Its card in the firm's base: the summary prints its ID beside the reference.
    folio,
    description: candidate.title,
    brand: candidate.brand ?? "",
    model: candidate.model ?? "",
    year: candidate.year != null ? String(candidate.year) : "",
    hours: use === null ? "" : use.toLocaleString("es-MX"),
    attachments: candidate.amenities ?? "",
    date: dayOf(candidate.listingDate ?? today),
    price: dollars ? null : candidate.price,
    // Nothing of the advertiser (AI annex 3.3): the appraiser writes contact and phone by hand if he needs them.
    contact: "",
    company: candidate.portal,
    phone: "",
    link: candidate.url,
    location: place,
    notes: notes.slice(0, 500),
  };
}
