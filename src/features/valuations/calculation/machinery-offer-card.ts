/**
 * The offer of a machinery market and its card in the firm's base (video 9.9,
 * 14:10: «cuando agregues oferta… como está en inmuebles, que me aparece la
 * ficha… en realidad es lo mismo, pero cambian simplemente algunos datos»).
 * The card is the real estate one in its machinery class (Datos de la máquina
 * or del vehículo, Oferta, Ubicación, Fuente, fotos and pantalla de
 * referencia); the offer keeps in the valuation what its tables print.
 *
 * Which wins: the offer. The card opens with what the tables of the offer say
 * (`cardWithOffer`), so saving it never brings back an older value; what is
 * saved in the card is written in the offer (`offerPatchFromCard`). What the
 * card has no field for (the description, the email, the notes, the factors)
 * stays as the offer has it, and so does a value the card cannot hold (a
 * «Año» written «2021 GLX»), unless the card writes one of its own.
 *
 * Pure: no React, no database.
 */
import type { ComparableMachineryDetails } from "./comparable-machinery";
import type { ComparableDto } from "./market-types";
import type { MachineryOfferDto } from "./machinery-types";

/** What the card gives the offer, and the offer the card. */
export type MachineryCardValues = Pick<ComparableDto, "price" | "location" | "sourceName" | "contactName" | "contactPhone" | "url" | "offerDate"> & {
  consultedOn?: string | null;
  propertyDetails?: ComparableDto["propertyDetails"];
  machinery?: ComparableMachineryDetails | null;
};

/** The data of the offer the card holds, as the offer's draft has them (text). */
export const CARD_OFFER_FIELDS = ["brand", "model", "year", "hours", "attachments", "date", "price", "contact", "company", "phone", "link", "location", "age"] as const;
export type CardOfferField = (typeof CARD_OFFER_FIELDS)[number];
type OfferTexts = Record<CardOfferField, string>;

/** The data the card names as the market does: its key in the card → the offer's (fieldLabels of the card ↔ of the market). */
export const CARD_FIELD_OF_OFFER: Partial<Record<string, CardOfferField>> = {
  offerDate: "date", sourceName: "company", contactName: "contact", contactPhone: "phone", url: "link", location: "location",
};

/** «2026-12-15» → «15/12/2026», as the offers print their date (and as the AI search writes it). */
export function offerDateFromCard(iso: string | null | undefined): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** «15/12/2026», «15-12-26» or «2026-12-15» → «2026-12-15»; null for what is not a whole date. */
export function cardDateFromOffer(text: string): string | null {
  const value = text.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(value);
  if (!match) return null;
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  const month = Number(match[2]);
  const day = Number(match[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const numberIn = (text: string) => {
  const cleaned = text.replace(/[$,\s]/g, "").replace(/(km|kms|hrs?|horas)$/i, "");
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
};
const textOf = (value: string | number | null | undefined) => (value === null || value === undefined ? "" : String(value));

/** The kind of a new card of the market: an automobile for a vehicle, equipment for a machine; the appraiser changes it in the card. */
const newKind = (vehicle: boolean) => (vehicle ? { kind: "AUTOMOVIL", kindLabel: "Automóvil" } : { kind: "EQUIPO", kindLabel: "Equipo" });

/**
 * What the card opens with, from the offer: its data the card has a field
 * for. A machine's use is in hours, a vehicle's in km (the odometer).
 */
export function cardValuesFromOffer(offer: Partial<OfferTexts>, options: { vehicle?: boolean } = {}): MachineryCardValues {
  const year = numberIn(offer.year ?? "");
  const reading = numberIn(offer.hours ?? "");
  const age = numberIn(offer.age ?? "");
  return {
    price: numberIn(offer.price ?? ""),
    location: (offer.location ?? "").trim(),
    sourceName: (offer.company ?? "").trim() || null,
    contactName: (offer.contact ?? "").trim() || null,
    contactPhone: (offer.phone ?? "").trim() || null,
    url: (offer.link ?? "").trim() || null,
    offerDate: cardDateFromOffer(offer.date ?? ""),
    propertyDetails: {
      ...newKind(options.vehicle === true),
      assetClass: "MAQUINARIA",
      ...(age === null ? {} : { age }),
    },
    machinery: {
      brand: (offer.brand ?? "").trim() || null,
      model: (offer.model ?? "").trim() || null,
      year: year !== null && Number.isInteger(year) && year >= 1900 && year <= 2100 ? year : null,
      meterKind: reading === null ? null : options.vehicle ? "ODOMETRO" : "HOROMETRO",
      meterReading: reading !== null && reading >= 0 ? reading : null,
      attachments: (offer.attachments ?? "").trim() || null,
    },
  };
}

/** The offer's data in the card, in place of the card's: the card opens saying what the tables say. Its kind and its other data stay. */
export function cardWithOffer<T extends MachineryCardValues>(card: T, offer: Partial<OfferTexts>, options: { vehicle?: boolean } = {}): T {
  const from = cardValuesFromOffer(offer, options);
  const { kind: _kind, kindLabel: _kindLabel, assetClass: _assetClass, ...offerDetails } = from.propertyDetails ?? {};
  const stored = card.machinery ?? {};
  return {
    ...card,
    price: from.price ?? card.price,
    location: from.location || card.location,
    sourceName: from.sourceName ?? card.sourceName,
    contactName: from.contactName ?? card.contactName,
    contactPhone: from.contactPhone ?? card.contactPhone,
    url: from.url ?? card.url,
    offerDate: from.offerDate ?? card.offerDate,
    propertyDetails: { ...card.propertyDetails, ...offerDetails },
    machinery: {
      ...stored,
      ...Object.fromEntries(Object.entries(from.machinery ?? {}).filter(([, value]) => value !== null && value !== undefined)),
      // A card of a machine keeps its own kind of meter.
      ...(from.machinery?.meterReading !== null && stored.meterKind ? { meterKind: stored.meterKind } : {}),
    },
  };
}

/**
 * What the saved card writes in the offer. A datum the card left empty that
 * it could not hold from the offer either (a year with letters) stays as the
 * offer has it; the date of the offer is the card's, or the day it was
 * consulted (today, for a new card) when the offer has none.
 */
export function offerPatchFromCard(card: MachineryCardValues, offer: Partial<OfferTexts> = {}, options: { vehicle?: boolean } = {}): Partial<OfferTexts> {
  const machine = card.machinery ?? {};
  const given: OfferTexts = {
    brand: textOf(machine.brand),
    model: textOf(machine.model),
    year: textOf(machine.year),
    hours: textOf(machine.meterReading),
    attachments: textOf(machine.attachments),
    date: offerDateFromCard(card.offerDate) || ((offer.date ?? "").trim() ? "" : offerDateFromCard(card.consultedOn)),
    price: textOf(card.price),
    contact: textOf(card.contactName),
    company: textOf(card.sourceName),
    phone: textOf(card.contactPhone),
    link: textOf(card.url),
    location: textOf(card.location),
    age: textOf(card.propertyDetails?.age),
  };
  // What the card could hold of the offer when it opened: an empty field there that the offer had is the appraiser's choice.
  const held = cardValuesFromOffer(offer, options);
  const heldText = offerPatchOf(held);
  return Object.fromEntries(CARD_OFFER_FIELDS.flatMap((field) => {
    const before = (offer[field] ?? "").trim();
    if (!given[field] && before && !heldText[field]) return [];
    return [[field, given[field]]];
  }));
}

/** The texts of the card's data, without the fallbacks of `offerPatchFromCard`. */
function offerPatchOf(card: MachineryCardValues): OfferTexts {
  const machine = card.machinery ?? {};
  return {
    brand: textOf(machine.brand), model: textOf(machine.model), year: textOf(machine.year), hours: textOf(machine.meterReading),
    attachments: textOf(machine.attachments), date: offerDateFromCard(card.offerDate), price: textOf(card.price),
    contact: textOf(card.contactName), company: textOf(card.sourceName), phone: textOf(card.contactPhone), link: textOf(card.url),
    location: textOf(card.location), age: textOf(card.propertyDetails?.age),
  };
}

/** The offer's description, when it has none: what the card is (its kind, brand, model and year). */
export function offerDescriptionFromCard(card: MachineryCardValues): string {
  const machine = card.machinery ?? {};
  return [card.propertyDetails?.kindLabel, machine.brand, machine.model, machine.year].filter((part) => part !== null && part !== undefined && String(part).trim()).join(" ").slice(0, 300);
}

/** Which card an offer has: its id in the firm's base, once it has been saved there. */
export const offerHasCard = (offer: Pick<MachineryOfferDto, "comparableId">) => Boolean(offer.comparableId?.trim());
