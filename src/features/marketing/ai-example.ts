/**
 * The listing of the home page's «Pega el anuncio» and what the AI reading
 * proposes from it. The proposal is not written by hand: the model's answer
 * (the literal fragments) goes through the same verification and the same
 * rows of the comparable card as a real listing, so the example shows every
 * datum the reading takes (Álvaro, 4 Dec 2026: «no toma los datos completos
 * ni siquiera en ese ejemplo») and changes when the reading does.
 */
import { z } from "zod";
import { listingExtractionSchema, verifyListingExtraction, type ListingExtraction } from "@/features/ai/listing-extraction";
import { listingRows } from "@/features/ai/listing-prefill";

/** An invented listing. */
export const EXAMPLE_LISTING =
  "Se vende casa de dos plantas con 168 m2 de construcción, en Real del Valle, a dos cuadras de la avenida. " +
  "Tres recámaras, jardín, uso habitacional. Precio $3.98 mdp, acepto crédito. Informes con Laura.";

/** What the model answers for it: one literal fragment per datum. */
const MODEL_ANSWER: Partial<ListingExtraction> = {
  operation: "venta", operationEvidence: "Se vende",
  propertyType: "casa",
  levels: "dos plantas",
  builtArea: "168 m2 de construcción",
  neighborhood: "Real del Valle",
  bedrooms: "Tres recámaras",
  amenities: ["jardín"],
  landUse: "uso habitacional",
  price: "$3.98 mdp",
  // How it is paid has its own field; the distance, with no field, is another fact.
  financing: "acepto crédito",
  otherFacts: ["a dos cuadras de la avenida"],
  contactName: "Laura",
};

/** Every field of the model's answer empty, whatever fields the reading has. */
const emptyAnswer = () =>
  Object.fromEntries(Object.entries(listingExtractionSchema.shape).map(([field, schema]) =>
    [field, schema instanceof z.ZodArray ? [] : field === "operation" ? "no_indicado" : ""]));

export type ExampleField = {
  label: string;
  value: string;
  /** The fragments of the listing it was read from, as written. */
  fragments: string[];
  /** Wide: the observations, which gather several fragments. */
  wide: boolean;
};

const money = (value: string) => `$${Number(value).toLocaleString("es-MX")}`;
const squareMeters = (value: string) => `${Number(value).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;

/** The proposal of the example, in the order of the card, each field with its fragments. */
export function exampleProposal(): { fields: ExampleField[]; discarded: number } {
  const answer = listingExtractionSchema.parse({ ...emptyAnswer(), ...MODEL_ANSWER });
  const proposal = verifyListingExtraction(EXAMPLE_LISTING, null, answer);
  const fields: ExampleField[] = [];
  if (proposal.operation) {
    fields.push({ label: "Operación", value: proposal.operation.value === "venta" ? "Venta" : "Renta", fragments: [proposal.operation.evidence], wide: false });
  }
  for (const row of listingRows(proposal, "INMUEBLE_VENTA", "Precio de oferta ($)").rows) {
    if (!row.value.trim() || !row.evidence) continue;
    const value = row.field === "price" ? money(row.value) : row.field === "area" || row.field === "landArea" ? squareMeters(row.value) : row.value;
    fields.push({
      // The unit goes with the value: «Precio de oferta ($)» → «Precio de oferta».
      label: row.label.replace(/\s*\([^)]*\)$/, ""),
      value,
      fragments: row.evidence.split(" · "),
      wide: row.field === "notes",
    });
  }
  // The observations, which gather several fragments, close the card as they close the comparable's.
  return { fields: [...fields.filter((field) => !field.wide), ...fields.filter((field) => field.wide)], discarded: proposal.discarded.length };
}

/**
 * The listing cut into plain text and fragments, each fragment with its
 * place in reading order (0, 1, 2…): the highlighter and the field light up
 * together. A fragment the listing does not have is left out.
 */
export function listingSegments(fragments: string[]): Array<{ text: string; read: number | null }> {
  const found = [...new Set(fragments)]
    .map((fragment) => ({ fragment, at: EXAMPLE_LISTING.indexOf(fragment) }))
    .filter((item) => item.at >= 0)
    .sort((a, b) => a.at - b.at);
  const segments: Array<{ text: string; read: number | null }> = [];
  let from = 0;
  found.forEach((item, read) => {
    if (item.at < from) return;
    if (item.at > from) segments.push({ text: EXAMPLE_LISTING.slice(from, item.at), read: null });
    segments.push({ text: item.fragment, read });
    from = item.at + item.fragment.length;
  });
  if (from < EXAMPLE_LISTING.length) segments.push({ text: EXAMPLE_LISTING.slice(from), read: null });
  return segments;
}
