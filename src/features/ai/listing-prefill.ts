/**
 * A verified listing proposal laid out for the comparable form: one row per
 * field of the card the listing can fill, with the value as the form takes it
 * and the fragment of the listing it came from. What the card has no field
 * for (amenities, other facts, rooms of a land) goes to «Observaciones», as
 * written. Runs in the browser.
 */
import { withoutNeighborhoodPrefix } from "@/features/valuations/calculation/comparable-card";
import { isBuiltComparableType, isRentComparableType, type ComparableType } from "@/features/valuations/calculation/market-types";
import type { ListingProposal } from "./listing-extraction";
import { plainText } from "./text-figures";

/** The fields of the comparable card a listing can fill, as the form's inputs hold them. */
export const LISTING_FORM_FIELDS = [
  // Ubicación, by parts.
  "state", "municipality", "postalCode", "neighborhood", "subdivision", "street", "number",
  // Oferta y construcción.
  "price", "area", "landArea", "constructionType", "bedrooms", "bathrooms", "parking", "levels", "age", "conservation",
  // Terreno y características.
  "frontCount", "frontage", "depth", "shape", "zone", "landUse", "topography", "services", "notes",
  // Fuente.
  "sourceName", "contactName", "contactPhone", "url", "offerDate", "publicationId",
  // Datos de la máquina o del vehículo (comparable-machinery-fields).
  "brand", "model", "year", "serial", "capacity", "meterReading", "meterKind", "color", "engine", "doors", "condition",
] as const;
export type ListingFormField = (typeof LISTING_FORM_FIELDS)[number];
export type ComparablePrefill = Partial<Record<ListingFormField, string>>;
/** The machine's or vehicle's fields of the card a listing can fill. */
export const LISTING_MACHINERY_FIELDS = ["brand", "model", "year", "serial", "capacity", "meterReading", "meterKind", "color", "engine", "doors", "condition"] as const satisfies readonly ListingFormField[];

/** A row of one of the appraiser's own columns of the card: «column:» and the column's key. */
export type ListingColumnField = `column:${string}`;
const COLUMN_FIELD_PREFIX = "column:";
export const isColumnField = (field: string): field is ListingColumnField => field.startsWith(COLUMN_FIELD_PREFIX);

/** The longest «Observaciones» the card keeps. */
const NOTES_MAX = 1000;

export type ListingRow = {
  field: ListingFormField | ListingColumnField;
  label: string;
  /** Empty when the listing does not say it: the field stays empty. */
  value: string;
  /** The fragment of the listing, or null without one. */
  evidence: string | null;
  /** Something the appraiser must know about how the value was read. */
  note?: string;
};

const number = (value: number) => value.toLocaleString("es-MX", { maximumFractionDigits: 6 });
type Item = { value: string; evidence: string } | null;
type Figure = { value: number; evidence: string } | null;

/** What the card of the listing is: a property (by its market type), or a machine or vehicle, with the appraiser's own columns. */
export type ListingCardOptions = { machinery?: boolean; columns?: ReadonlyArray<{ key: string; label: string }> };

/** The value without the word the field already says («color verde» → «verde»); the fragment stays as written. */
function withoutWord(item: { value: string; evidence: string } | null, word: RegExp) {
  if (!item) return null;
  const value = item.value.replace(word, "").trim();
  return value ? { ...item, value } : item;
}

/** The first letter of a fact capitalized: «a dos cuadras de la avenida» opens a sentence of the observations. */
const sentence = (value: string) => value.charAt(0).toLocaleUpperCase("es-MX") + value.slice(1);

/** The rows of the card, and what the listing says that the appraiser must know. */
export function listingRows(
  proposal: ListingProposal, type: ComparableType, priceLabel: string, options: ListingCardOptions = {},
): { rows: ListingRow[]; notices: string[] } {
  const notices: string[] = [];
  const machinery = options.machinery === true;
  const built = !machinery && isBuiltComparableType(type);
  const text = (field: ListingFormField, label: string, item: Item): ListingRow =>
    ({ field, label, value: item?.value ?? "", evidence: item?.evidence ?? null });
  const figure = (field: ListingFormField, label: string, item: Figure): ListingRow =>
    ({ field, label, value: item ? String(item.value) : "", evidence: item?.evidence ?? null });

  // A messy listing names the same place for two parts: the first one keeps it.
  const places = new Set<string>();
  const place = (item: Item): Item => {
    if (!item) return null;
    const key = plainText(item.value);
    if (places.has(key)) return null;
    places.add(key);
    return item;
  };
  const address = [
    text("state", "Estado", place(proposal.state)),
    text("municipality", "Municipio o alcaldía", place(proposal.municipality)),
    text("postalCode", "Código postal", proposal.postalCode),
    text("neighborhood", "Colonia", neighborhoodName(place(proposal.neighborhood))),
    text("subdivision", "Fraccionamiento", place(proposal.subdivision)),
    text("street", "Vialidad", place(proposal.street)),
    text("number", "Número", proposal.streetNumber),
  ];

  const surface = machinery ? null : built ? proposal.builtArea : proposal.landArea;
  const hectares = (item: ListingProposal["landArea"]) =>
    // Never a silent conversion: the form is in m², and the listing said hectares.
    (item?.unit === "ha" ? `El anuncio dice ${number(item.value)} ha; se convirtió a m² (1 ha = 10,000 m²). Revísalo.` : undefined);
  const area: ListingRow = {
    field: "area", label: built ? (isRentComparableType(type) ? "Superficie rentable (m²)" : "Superficie construida (m²)") : "Superficie de terreno (m²)",
    value: surface ? String(surface.squareMeters) : "",
    evidence: surface?.evidence ?? null,
    note: hectares(surface),
  };

  const dollars = proposal.price?.currency === "USD";
  const perUnit = proposal.price?.per ?? null;
  const price: ListingRow = {
    field: "price", label: priceLabel,
    value: proposal.price && !dollars && !perUnit ? String(proposal.price.amount) : "",
    evidence: proposal.price?.evidence ?? null,
    note: perUnit
      ? `El anuncio da el importe por ${perUnit === "ha" ? "hectárea" : "m²"}, no el de la oferta completa: no se calculó. Captura el importe de la oferta.`
      : dollars
        ? "El anuncio da el importe en dólares y el formulario es en pesos: no se convirtió. Captura el equivalente que tú determines."
        : proposal.price && proposal.price.currency === null ? "El anuncio no indica la moneda." : undefined,
  };

  if (proposal.operation) {
    const rent = isRentComparableType(type);
    if ((proposal.operation.value === "renta") !== rent) {
      notices.push(`El anuncio es de ${proposal.operation.value} («${proposal.operation.evidence}») y estás capturando comparables en ${rent ? "renta" : "venta"}.`);
    }
  }

  // Whole bathrooms and half ones are captured as one number: 2 and a half is 2.5.
  const full = proposal.bathrooms;
  const halves = proposal.halfBaths;
  const bathrooms: ListingRow = full && !Number.isInteger(full.value)
    ? figure("bathrooms", "Baños", full)
    : full || halves
      ? {
        field: "bathrooms", label: "Baños",
        value: String((full?.value ?? 0) + (halves?.value ?? 0) / 2),
        evidence: [full?.evidence, halves?.evidence].filter(Boolean).join(" · "),
        note: halves?.value
          ? `${full ? `${number(full.value)} baño${full.value === 1 ? "" : "s"} y ` : ""}${number(halves.value)} medio${halves.value === 1 ? "" : "s"} baño${halves.value === 1 ? "" : "s"}: cada medio baño se captura como 0.5.`
          : undefined,
      }
      : figure("bathrooms", "Baños", null);

  // The construction of a land has no field in its card: what the listing says of it goes to «Observaciones», as written.
  const asNotes: string[] = [];
  const building: ListingRow[] = [];
  if (built) {
    const land = proposal.landArea;
    building.push(
      { field: "landArea", label: "Superficie de terreno (m²)", value: land ? String(land.squareMeters) : "", evidence: land?.evidence ?? null, note: hectares(land) },
      text("constructionType", "Tipo de construcción", proposal.propertyType),
      figure("bedrooms", "Recámaras", proposal.bedrooms),
      bathrooms,
      figure("parking", "Estacionamientos", proposal.parking),
      figure("levels", "Niveles", proposal.levels),
      figure("age", "Edad (años)", proposal.age),
      text("conservation", "Conservación", proposal.conservation),
    );
  } else if (machinery) {
    // A vehicle or a machine: its own data, in the fields of «Datos de la máquina o equipo».
    const meter = proposal.meter;
    building.push(
      text("brand", "Marca", proposal.brand),
      // «420F modelo 2018»: the year read has its own field («Kenworth T2000» keeps its number).
      text("model", "Modelo", proposal.year ? withoutWord(proposal.model, new RegExp(`[\\s,]+(?:(?:modelo|año)\\s+)?${proposal.year.value}$`, "i")) : proposal.model),
      figure("year", "Año", proposal.year),
      text("serial", "Número de serie", proposal.serial),
      text("capacity", "Capacidad / potencia", proposal.capacity),
      { field: "meterReading", label: meter?.unit === "horas" ? "Horómetro (horas)" : "Odómetro (km)", value: meter ? String(meter.value) : "", evidence: meter?.evidence ?? null },
      text("color", "Color", withoutWord(proposal.color, /^color\s*:?\s*/i)),
      text("engine", "Motor", withoutWord(proposal.engine, /^motor\s*:?\s*/i)),
      figure("doors", "Puertas", proposal.doors),
      text("condition", "Conservación", proposal.conservation),
    );
    if (proposal.propertyType) notices.push(`Tipo de bien según el anuncio: «${proposal.propertyType.evidence}».`);
    if (proposal.transmission) asNotes.push(/transmisi/i.test(proposal.transmission.value) ? proposal.transmission.value : `Transmisión: ${proposal.transmission.value}`);
  } else {
    if (proposal.propertyType) notices.push(`Tipo de inmueble según el anuncio: «${proposal.propertyType.evidence}».`);
    asNotes.push(...landRooms(proposal, true));
    if (proposal.builtArea) notices.push(`El anuncio también indica superficie construida («${proposal.builtArea.evidence}»): un terreno no tiene campo para ella y va en Observaciones.`);
  }

  if (proposal.amenities.length) asNotes.push(`${machinery ? "Equipamiento" : "Amenidades"}: ${proposal.amenities.map((item) => item.value).join(", ")}`);
  // How it is paid and the email of the contact have no field in the card: they are told in the observations (A7, «acepto crédito»).
  if (proposal.financing) asNotes.push(`Forma de pago: ${proposal.financing.value}`);
  asNotes.push(...proposal.otherFacts.map((item) => item.value));
  if (proposal.contactEmail) asNotes.push(`Correo del anunciante: ${proposal.contactEmail.value}`);
  const notesValue = asNotes.map((item) => sentence(item.replace(/[.;\s]+$/, ""))).join(". ");
  const notesEvidence = [
    ...(built || machinery ? [] : landRooms(proposal)), ...(machinery && proposal.transmission ? [proposal.transmission] : []), ...proposal.amenities,
    ...(proposal.financing ? [proposal.financing] : []), ...proposal.otherFacts, ...(proposal.contactEmail ? [proposal.contactEmail] : []),
  ].map((item) => (typeof item === "string" ? item : item.evidence));
  const notes: ListingRow = {
    field: "notes", label: "Observaciones",
    value: notesValue ? `${notesValue}.`.slice(0, NOTES_MAX) : "",
    evidence: notesEvidence.length ? notesEvidence.join(" · ") : null,
    note: notesValue ? "Lo que el anuncio dice y la ficha no tiene campo para ello, tal como está escrito. El dictamen imprime las observaciones: edítalas a tu gusto." : undefined,
  };

  // Without a portal named in the text, the site of the link is the source.
  let source = proposal.portal;
  if (!source && proposal.url) {
    try {
      const host = new URL(proposal.url.value).hostname.replace(/^www\./, "");
      source = { value: host, evidence: proposal.url.value };
    } catch {
      // Not a link the browser can read: no source from it.
    }
  }

  // The appraiser's own columns the listing fills (A7: «jardín», «crédito»… where the card has a column for them).
  const labelOf = new Map((options.columns ?? []).map((column) => [column.key, column.label]));
  const columns: ListingRow[] = proposal.columns.flatMap((item) => {
    const label = labelOf.get(item.key);
    return label ? [{ field: `${COLUMN_FIELD_PREFIX}${item.key}` as ListingColumnField, label, value: item.value, evidence: item.evidence }] : [];
  });

  return {
    rows: [
      ...address,
      price,
      ...(machinery ? [] : [area]),
      ...building,
      ...(machinery ? [] : [
        figure("frontCount", "Número de frentes", proposal.frontCount),
        figure("frontage", "Frente (m)", proposal.frontage),
        figure("depth", "Fondo (m)", proposal.depth),
        text("shape", "Forma", proposal.shape),
        text("zone", "Zona", proposal.zone),
        text("landUse", "Uso de suelo (descripción)", proposal.landUse),
        text("topography", "Topografía", proposal.topography),
        text("services", "Servicios", proposal.services),
      ]),
      ...columns,
      notes,
      text("sourceName", "Fuente", source),
      text("contactName", "Contacto", proposal.contactName),
      text("contactPhone", "Teléfono", proposal.contactPhone),
      text("url", "Liga del anuncio", proposal.url),
      text("offerDate", "Fecha de la oferta", proposal.listingDate),
      text("publicationId", "ID de publicación", proposal.publicationId),
    ],
    notices,
  };
}

/**
 * What «Pegar anuncio» hands the card: its values, the values of the
 * appraiser's own columns by their key, each row with its fragment, what to
 * know and what was discarded.
 */
export type ListingReading = { values: ComparablePrefill; columns: Record<string, string>; rows: ListingRow[]; notices: string[]; discarded: number };

/**
 * The card's values from a verified proposal. The offer is dated `today` when
 * the listing writes no date (V8.12: «si hoy lo estoy agregando, debería
 * quedar al día de hoy»), and its row says so.
 */
export function listingPrefill(proposal: ListingProposal, type: ComparableType, priceLabel: string, today: string, options: ListingCardOptions = {}): ListingReading {
  const { rows, notices } = listingRows(proposal, type, priceLabel, options);
  const dated = rows.map((row) => (row.field === "offerDate" && !row.value.trim()
    ? { ...row, value: today, note: "El anuncio no dice su fecha: se puso la de hoy, el día en que lo capturas. Cámbiala si la sabes." }
    : row));
  const filled = dated.filter((row) => row.value.trim());
  const values = Object.fromEntries(filled.filter((row) => !isColumnField(row.field)).map((row) => [row.field, row.value.trim()])) as ComparablePrefill;
  // The meter of a vehicle or a machine says whether it is read in km or in hours.
  if (options.machinery && proposal.meter) values.meterKind = proposal.meter.unit === "horas" ? "HOROMETRO" : "ODOMETRO";
  const columns = Object.fromEntries(filled.filter((row) => isColumnField(row.field)).map((row) => [row.field.slice(COLUMN_FIELD_PREFIX.length), row.value.trim()]));
  return { values, columns, rows: dated, notices, discarded: proposal.discarded.length };
}

/** The sections of the card each field read from the listing goes to, in the card's order. */
export const LISTING_SECTIONS: Array<{ title: string; fields: ListingFormField[] }> = [
  { title: "Oferta", fields: ["price", "area", "offerDate"] },
  { title: "Ubicación", fields: ["state", "municipality", "postalCode", "neighborhood", "subdivision", "street", "number"] },
  { title: "Fuente de información", fields: ["sourceName", "contactName", "contactPhone", "url", "publicationId"] },
  { title: "Terreno", fields: ["frontCount", "frontage", "depth", "shape", "zone", "landUse", "topography", "services"] },
  { title: "Construcción", fields: ["landArea", "constructionType", "bedrooms", "bathrooms", "parking", "levels", "age", "conservation"] },
  { title: "Datos de la máquina o equipo", fields: ["brand", "model", "year", "serial", "capacity", "meterReading", "color", "engine", "doors", "condition"] },
  { title: "Características y observaciones", fields: ["notes"] },
];

/** The colonia without the «Col.» the listing writes before it: the dictamen prints its own «col.». */
function neighborhoodName(item: Item): Item {
  if (!item) return null;
  const value = withoutNeighborhoodPrefix(item.value);
  return value ? { ...item, value } : null;
}

/**
 * What each fact of the construction of a land is called in its
 * «Observaciones», and the words that already say it («3 recámaras» needs no label).
 */
const LAND_ROOM_LABELS = [
  ["builtArea", "Construcción", /constru/i],
  ["bedrooms", "Recámaras", /rec[aá]mara|habitaci[oó]n|dormitorio|cuarto/i],
  ["bathrooms", "Baños", /baño/i],
  ["halfBaths", "Medios baños", /baño/i],
  ["parking", "Estacionamientos", /estacionamiento|caj[oó]n|cochera|auto/i],
  ["levels", "Niveles", /nivel|planta|piso/i],
  ["age", "Antigüedad", /antig|año/i],
  ["conservation", "Conservación", /conserva|estado|estrenar|remodelar/i],
] as const;

/**
 * The fragments of the construction of a land, which travel in its
 * «Observaciones». With `labeled`, each keeps the label the listing wrote
 * before it («Estado: excelente»), or gets one when the fragment alone does
 * not say what it is («excelente», «90 m2»): the observations read on their own.
 */
function landRooms(proposal: ListingProposal, labeled = false) {
  return LAND_ROOM_LABELS.flatMap(([field, label, says]) => {
    const item = proposal[field];
    if (!item) return [];
    if (!labeled) return [item.evidence];
    const written = item.label ?? (says.test(item.evidence) ? null : label);
    return [written ? `${written}: ${item.evidence}` : item.evidence];
  });
}
