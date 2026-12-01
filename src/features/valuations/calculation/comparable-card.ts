/**
 * What identifies a comparable in the firm's base and where it is: its
 * number ("C-00123"), its structured address, and the standard fields of the
 * capture (urban proximity, type of operation). Pure, shared by the browser
 * and the server.
 */

import type { ComparableClass } from "./comparable-classes";

/** "C-00123": the comparable's number in the firm's base; copies of it keep the number. */
export function formatComparableId(folio: number | null | undefined) {
  return folio && folio > 0 ? `C-${String(folio).padStart(5, "0")}` : null;
}

/** A text that can only be a comparable's number: "C-00123". "123" or "c123" may also be a street number, a postal code or a lot. */
export const isExplicitComparableId = (text: string) => /^\s*c\s*-/i.test(text) && parseComparableId(text) !== null;

/** "C-00123", "c123" or "123" → 123; anything else → null. */
export function parseComparableId(text: string) {
  const match = /^\s*(?:c\s*-?\s*)?0*(\d{1,9})\s*$/i.exec(text);
  const value = match ? Number(match[1]) : NaN;
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** `crossStreet`: «Esquina con» (video 7.3), the street the property is on the corner of. */
export const ADDRESS_PARTS = ["state", "municipality", "postalCode", "neighborhood", "subdivision", "street", "number", "crossStreet"] as const;
export type AddressPart = (typeof ADDRESS_PARTS)[number];

/**
 * «Tipo de vialidad» (video 5.4): what kind of road the «Vialidad» is. It
 * prints before its name in the location line and filters the search. A
 * comparable captured before it existed has none and reads as «Calle».
 * «Otro» asks which (`streetTypeOther`, video 7.2): it prints before the name
 * and the firm's other comparables offer it afterwards.
 */
export const STREET_TYPES = [
  "TERRACERIA", "CALLE", "CALLEJON", "CERRADA", "PRIVADA", "ANDADOR", "AVENIDA", "BOULEVARD", "CALZADA", "CIRCUITO", "PROLONGACION",
  "PERIFERICO", "LIBRAMIENTO", "CARRETERA", "CAMINO", "OTRO",
] as const;
export type StreetType = (typeof STREET_TYPES)[number];
export const DEFAULT_STREET_TYPE: StreetType = "CALLE";
export const STREET_TYPE_LABELS: Record<StreetType, string> = {
  TERRACERIA: "Terracería",
  CALLE: "Calle",
  CALLEJON: "Callejón",
  CERRADA: "Cerrada",
  PRIVADA: "Privada",
  ANDADOR: "Andador",
  AVENIDA: "Avenida",
  BOULEVARD: "Boulevard",
  CALZADA: "Calzada",
  CIRCUITO: "Circuito",
  PROLONGACION: "Prolongación",
  PERIFERICO: "Periférico",
  LIBRAMIENTO: "Libramiento",
  CARRETERA: "Carretera",
  CAMINO: "Camino",
  OTRO: "Otro",
};
/**
 * How the type prints before the name: the abbreviations usual in Mexico
 * («Av.», «Blvd.», «Calz.», «Cda.», «Priv.»…), or the whole word when there
 * is none in common use. «Otro» prints the type the appraiser wrote, or the
 * name alone.
 */
const STREET_TYPE_PRINTED: Record<StreetType, string> = {
  TERRACERIA: "Terracería",
  CALLE: "Calle",
  CALLEJON: "Callejón",
  CERRADA: "Cda.",
  PRIVADA: "Priv.",
  ANDADOR: "And.",
  AVENIDA: "Av.",
  BOULEVARD: "Blvd.",
  CALZADA: "Calz.",
  CIRCUITO: "Cto.",
  PROLONGACION: "Prol.",
  PERIFERICO: "Periférico",
  LIBRAMIENTO: "Lib.",
  CARRETERA: "Carr.",
  CAMINO: "Camino",
  OTRO: "",
};

/** The location in parts, as the competitor's and the SHF formats ask for it; every part is optional. */
export type ComparableAddress = Partial<Record<AddressPart, string | null>> & {
  streetType?: StreetType | null;
  /** With «Otro»: which type it is («Callejuela»), as written. */
  streetTypeOther?: string | null;
};

export const ADDRESS_LABELS: Record<AddressPart, string> = {
  state: "Estado",
  municipality: "Municipio o alcaldía",
  postalCode: "Código postal",
  neighborhood: "Colonia",
  subdivision: "Fraccionamiento",
  street: "Vialidad",
  number: "Número",
  crossStreet: "Esquina con",
};
export const STREET_TYPE_LABEL = "Tipo de vialidad";

/** The type of road of an address; one captured before the type existed is a «Calle». */
export const streetTypeOf = (address: Pick<ComparableAddress, "streetType"> | null | undefined): StreetType =>
  address?.streetType ?? DEFAULT_STREET_TYPE;

const part = (value: string | null | undefined) => value?.trim() ?? "";

const plainWord = (value: string) => value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * "Av. Juárez 12": the road with its type, when one was chosen. A name that
 * already starts with it ("Avenida Juárez", "Av. Juárez") is not given it
 * twice; an address of before, without a type, prints as it always did.
 */
function streetWithType(address: ComparableAddress) {
  const name = normalizeCrossing(part(address.street));
  const other = address.streetType === "OTRO";
  const printed = other ? part(address.streetTypeOther) : address.streetType ? STREET_TYPE_PRINTED[address.streetType] : "";
  if (!name || !printed || !address.streetType) return name;
  const first = plainWord(name.split(/\s+/)[0] ?? "");
  const already = [printed, other ? printed : STREET_TYPE_LABELS[address.streetType]].some((word) => plainWord(word) === first || plainWord(word).replace(/\.$/, "") === first.replace(/\.$/, ""));
  return already ? name : `${printed} ${name}`;
}

/**
 * The type of road a name already starts with («Av. Hidalgo» → AVENIDA,
 * «Boulevard Juárez» → BOULEVARD), so a road read from a listing is not
 * printed «Calle Av. Hidalgo». Null when the name does not start with one.
 */
export function streetTypeOfName(name: string): StreetType | null {
  const first = plainWord(name.trim().split(/\s+/)[0] ?? "").replace(/\.$/, "");
  if (!first) return null;
  const found = STREET_TYPES.find((type) => type !== "OTRO"
    && [STREET_TYPE_LABELS[type], STREET_TYPE_PRINTED[type]].some((word) => word && plainWord(word).replace(/\.$/, "") === first));
  return found ?? (first === "blvr" || first === "bulevar" ? "BOULEVARD" : first === "avda" ? "AVENIDA" : null);
}

/** The type of road as the card shows it: «Avenida», or «Otro: Callejuela». */
export function streetTypeText(address: Pick<ComparableAddress, "streetType" | "streetTypeOther"> | null | undefined) {
  const type = streetTypeOf(address);
  const other = part(address?.streetTypeOther);
  return type === "OTRO" && other ? `${STREET_TYPE_LABELS.OTRO}: ${other}` : STREET_TYPE_LABELS[type];
}

/**
 * A crossing as the dictamen prints it (video 7.3): «&», «cruce con», «esq.»
 * or «esquina» between two streets read «esquina con». Anything else stays as
 * written.
 */
export function normalizeCrossing(text: string) {
  return text
    .replace(/\s*&\s*/g, " esquina con ")
    // «La Esquina» is a name, not a crossing.
    .replace(/(^|\s)(?<!(?:^|\s)(?:la|las|el|los)\s)(?:cruce\s+con|esq\.?\s*con|esq\.|esq|esquina\s+con|esquina)(?=\s)/giu, "$1esquina con")
    .replace(/(esquina con)(?:\s+con)+(?=\s)/giu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * "Av. Juárez 12 esquina con Calle Hidalgo, col. Centro, fracc. Valle Real,
 * C.P. 47180, Arandas, Jalisco": the parts as one line, the way the dictamen
 * prints a location.
 */
export function formatAddress(address: ComparableAddress | null | undefined) {
  if (!address) return "";
  const corner = normalizeCrossing(part(address.crossStreet)).replace(/^esquina con\s+/i, "");
  const street = [streetWithType(address), part(address.number), corner ? `esquina con ${corner}` : ""].filter(Boolean).join(" ");
  // A part captured with its own prefix («Col. Centro», «Fracc. Valle Real», «C.P. 47180») prints it once.
  const neighborhood = withoutNeighborhoodPrefix(part(address.neighborhood));
  const subdivision = part(address.subdivision).replace(SUBDIVISION_PREFIX, "").trim();
  const postalCode = part(address.postalCode).replace(POSTAL_CODE_PREFIX, "").trim();
  return [
    street,
    neighborhood ? `col. ${neighborhood}` : "",
    subdivision ? `fracc. ${subdivision}` : "",
    postalCode ? `C.P. ${postalCode}` : "",
    part(address.municipality),
    part(address.state),
  ].filter(Boolean).join(", ");
}

/**
 * What «Ubicación como la imprime el dictamen» shows as typed for a stored
 * comparable: the stored line when the appraiser wrote one of their own, and
 * empty when it is just the line the parts assemble (every capture stores the
 * printed line, and «Crear fichas» stored it so), so editing the street
 * later moves the printed location with it (24 Nov 2026).
 */
export function customLocationText(location: string | null | undefined, address: ComparableAddress | null | undefined) {
  const stored = location?.trim() ?? "";
  return stored && normalizeCrossing(stored) === formatAddress(address) ? "" : stored;
}

/**
 * V8.11: a card of «Circuito Del Lince Poniente» printed «Callejón del Iris
 * 155…», another comparable's address, because its «Ubicación como la imprime
 * el dictamen» kept a line typed apart from its fields. The name of the street
 * of the fields (without its type) when a typed line does not mention it, so
 * the card can say so; null when the line names it, or there is nothing typed
 * or no street to compare.
 */
export function typedLocationMismatch(typed: string | null | undefined, address: ComparableAddress | null | undefined): string | null {
  const line = plainWord(part(typed)).replace(/[^\p{L}\d]+/gu, " ").trim();
  const street = normalizeCrossing(part(address?.street));
  if (!line || !street) return null;
  // The words that name the street: «Del Lince Poniente» → lince, poniente; articles and its type do not count.
  const words = plainWord(street).replace(/[^\p{L}\d]+/gu, " ").split(" ")
    .filter((word) => word.length > 2 && !["del", "las", "los", "calle", "avenida", "circuito", "privada", "andador", "callejon"].includes(word));
  if (!words.length) return null;
  const said = ` ${line} `;
  return words.some((word) => said.includes(` ${word} `)) ? null : streetWithType({ ...address, street } as ComparableAddress);
}

const NEIGHBORHOOD_PREFIX = /^(?:colonia(?!\p{L})|col\.|col(?=\s))\s*/iu;
const SUBDIVISION_PREFIX = /^(?:fraccionamiento(?!\p{L})|fracc?\.|fracc?(?=\s))\s*/iu;
const POSTAL_CODE_PREFIX = /^(?:c\.\s?p\.?|cp(?!\p{L}))\s*:?\s*/iu;

/** «Col. Centro», «col Centro» or «Colonia Centro» → «Centro». «Colonial» is a name, not the prefix. */
export function withoutNeighborhoodPrefix(value: string) {
  return value.trim().replace(NEIGHBORHOOD_PREFIX, "").trim();
}

/** The parts of a stored address (a snapshot read as a record); null when none is captured. */
export function addressFromRecord(record: Record<string, unknown>): ComparableAddress | null {
  const parts = Object.fromEntries(ADDRESS_PARTS.map((key) => {
    const value = record[key];
    return [key, typeof value === "string" && value.trim() ? value.trim() : null];
  })) as ComparableAddress;
  if (!Object.values(parts).some(Boolean)) return null;
  const streetType = STREET_TYPES.find((type) => type === record.streetType);
  const other = typeof record.streetTypeOther === "string" && record.streetTypeOther.trim() ? record.streetTypeOther.trim() : null;
  return {
    ...parts,
    ...(streetType ? { streetType } : {}),
    ...(streetType === "OTRO" && other ? { streetTypeOther: other } : {}),
  };
}

/** True when the address has at least one part captured. */
export const hasAddress = (address: ComparableAddress | null | undefined) =>
  Boolean(address && ADDRESS_PARTS.some((key) => part(address[key])));

/**
 * "Proximidad urbana" of the SHF rules: the five zones a comparable may be
 * in, numbered as the rules number them.
 */
export const URBAN_PROXIMITIES = ["CENTRICA", "INTERMEDIA", "PERIFERICA", "EXPANSION", "RURAL"] as const;
export type UrbanProximity = (typeof URBAN_PROXIMITIES)[number];
export const URBAN_PROXIMITY_LABELS: Record<UrbanProximity, string> = {
  CENTRICA: "1 Céntrica",
  INTERMEDIA: "2 Intermedia",
  PERIFERICA: "3 Periférica",
  EXPANSION: "4 De expansión",
  RURAL: "5 Rural",
};

/**
 * Offered while typing the type of construction (the kind of good) of a built
 * comparable; any other text is kept as written. The text is kept as the
 * comparable's `constructionType` and filed under the nearest type of the
 * inmuebles catalog (propertyTypeKeyOf): no catalog or enum changes for a
 * new kind.
 */
export const CONSTRUCTION_TYPE_SUGGESTIONS = [
  "Casa habitación", "Departamento", "Local comercial", "Oficina", "Bodega", "Nave industrial", "Edificio", "Consultorio", "Hotel",
  "Equipo y maquinaria",
];

/**
 * Quality and conservation of a built comparable: offered as lists, open to
 * any other wording (in the capture and as an "information" alert in the
 * master workbook), because each appraiser words them his own way.
 */
export const QUALITY_OPTIONS = ["Económica", "Media", "Buena", "Muy buena", "Lujo", "Industrial", "Otro", "Sin dato"];
export const CONSERVATION_OPTIONS = ["Nueva", "Muy bueno", "Bueno", "Regular", "Malo", "Ruinoso"];

export const OPERATION_TYPES = ["VENTA", "RENTA"] as const;
export type OperationType = (typeof OPERATION_TYPES)[number];
export const OPERATION_TYPE_LABELS: Record<OperationType, string> = { VENTA: "Venta", RENTA: "Renta" };

/** Latitude and longitude are both captured or both left out; each within its range. */
export function coordinatesError(latitude: number | null | undefined, longitude: number | null | undefined) {
  const hasLatitude = latitude !== null && latitude !== undefined;
  const hasLongitude = longitude !== null && longitude !== undefined;
  if (hasLatitude !== hasLongitude) return "Captura la latitud y la longitud, o deja las dos vacías.";
  if (hasLatitude && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) return "La latitud va de -90 a 90.";
  if (hasLongitude && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) return "La longitud va de -180 a 180.";
  return null;
}

const HEMISPHERES: Record<string, 1 | -1> = { N: 1, S: -1, E: 1, O: -1, W: -1 };

/**
 * One coordinate as the appraiser pastes it: a decimal ("20.7254", "-102,34")
 * or degrees, minutes and seconds as Google Earth copies them
 * ("20°43'31.39\"N", "102°20'44.85\"O", "102 20 44.85 W"). South and west (O or
 * W) are negative. Null when the text is not a coordinate.
 */
export function parseCoordinate(text: string): number | null {
  const value = text.trim().replace(/[′’]/g, "'").replace(/[″”“]|''/g, "\"").toUpperCase();
  if (!value) return null;
  if (/^[-+]?\d+(?:[.,]\d+)?$/.test(value)) return Number(value.replace(",", "."));
  const match = /^([NSEOW])?\s*([-+])?\s*(\d+(?:[.,]\d+)?)\s*(?:°|º|\s)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:'|\s)\s*)?(?:(\d+(?:[.,]\d+)?)\s*"?\s*)?([NSEOW])?$/.exec(value);
  if (!match) return null;
  const [, before, sign, degrees, minutes, seconds, after] = match;
  if (before && after) return null;
  const number = (part: string | undefined) => (part ? Number(part.replace(",", ".")) : 0);
  if (number(minutes) >= 60 || number(seconds) >= 60) return null;
  const magnitude = number(degrees) + number(minutes) / 60 + number(seconds) / 3600;
  const hemisphere = before ?? after;
  const direction = (hemisphere ? HEMISPHERES[hemisphere] : 1) * (sign === "-" ? -1 : 1);
  return Math.round(direction * magnitude * 1e7) / 1e7;
}

/**
 * A decimal coordinate in degrees, minutes and seconds, as Google Earth shows
 * it: 20.6153444 → «20°36'55.24" N», -103.47377 → «103°28'25.57" O». Shown
 * beside the decimal the form keeps, so the change of format is not read as a
 * change of the number (video 7.2, 12:33).
 */
export function formatCoordinateDms(value: number, axis: "latitude" | "longitude") {
  const hemisphere = axis === "latitude" ? (value < 0 ? "S" : "N") : value < 0 ? "O" : "E";
  let hundredths = Math.round(Math.abs(value) * 360_000);
  const degrees = Math.floor(hundredths / 360_000);
  hundredths -= degrees * 360_000;
  const minutes = Math.floor(hundredths / 6000);
  const seconds = (hundredths - minutes * 6000) / 100;
  return `${degrees}°${String(minutes).padStart(2, "0")}'${seconds.toFixed(2).padStart(5, "0")}" ${hemisphere}`;
}

/**
 * "lat, lon" pasted in one field, decimal or in degrees ("20.72, -102.34",
 * "20°43'31.39\"N 102°20'44.85\"O"): both coordinates, or null when the text
 * is not a pair.
 */
export function parseCoordinatePair(text: string): { latitude: number; longitude: number } | null {
  const value = text.trim();
  const decimal = /^([-+]?\d+(?:\.\d+)?)\s*[,;\s]\s*([-+]?\d+(?:\.\d+)?)$/.exec(value);
  if (decimal) return { latitude: Number(decimal[1]), longitude: Number(decimal[2]) };
  const split = /^(.+?[NS])\s*[,;]?\s*(.+?[EOW])$/i.exec(value);
  if (!split) return null;
  const latitude = parseCoordinate(split[1]);
  const longitude = parseCoordinate(split[2]);
  return latitude === null || longitude === null ? null : { latitude, longitude };
}

/**
 * The name of a characteristic added by the appraiser, as the card shows it:
 * the label of its column in the market ("N° DORMITORIOS" → "N° dormitorios").
 * Without one (a comparable of the base), the key without its prefix and
 * generated suffix ("edad-mvqrj8g8" → "Edad"); never the internal key alone.
 */
export function characteristicLabelOf(key: string, labels?: Record<string, string> | null): string {
  const label = labels?.[key]?.trim();
  const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
  if (label) return sentence(label);
  const words = key.replace(/^custom:/, "").replace(/(?:^|[-_])[a-z0-9]*\d[a-z0-9]*$/i, "").replace(/[-_]+/g, " ").trim();
  return words ? sentence(words) : "Característica adicional";
}

/** A day YYYY-MM-DD as "23 oct 2026". */
export const formatDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Today in Mexico City, YYYY-MM-DD: the default "fecha de consulta". */
export function todayInMexico(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Currencies of an offer; one in dollars keeps its amount and rate, and its price is the pesos (comparable-currency). */
export const CURRENCIES = ["MXN", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

/** What the unit price of an offer divides by ("Base del unitario" of the master workbook). */
export const UNIT_BASES = ["TERRENO_M2", "CONSTRUCCION_M2", "TERRENO_HA"] as const;
export type UnitBasis = (typeof UNIT_BASES)[number];
export const UNIT_BASIS_LABELS: Record<UnitBasis, string> = {
  TERRENO_M2: "Terreno m²",
  CONSTRUCCION_M2: "Construcción m²",
  TERRENO_HA: "Terreno ha",
};

/** "Datos verificados" of the master workbook. */
export const DATA_VERIFIED = ["SI", "NO", "PARCIAL"] as const;
export type DataVerified = (typeof DATA_VERIFIED)[number];
export const DATA_VERIFIED_LABELS: Record<DataVerified, string> = { SI: "Sí", NO: "No", PARCIAL: "Parcialmente" };

/** The property facts of the master workbook that the homologation does not use. */
export type ComparablePropertyDetails = {
  /** «Tipo de inmueble» / «Tipo de bien» (comparable-kinds): its key, its name and its class. */
  kind?: string | null;
  kindLabel?: string | null;
  assetClass?: ComparableClass | null;
  /** Years; for machinery it may come from the model year and the valuation date, and stays editable. */
  age?: number | null;
  /** «Año» (model year) of a machine or vehicle. */
  year?: number | null;
  levels?: number | null;
  parking?: number | null;
  paving?: string | null;
  blockPosition?: string | null;
  unitBasis?: UnitBasis | null;
};

/** The listing facts of the master workbook: its id in the portal, currency, photo link, dates and verification. */
export type ComparableListingDetails = {
  publicationId?: string | null;
  currency?: Currency | null;
  /** An offer in dollars: its amount in dollars, and the rate (pesos per dollar) with its day and source; its price is the pesos. */
  priceInCurrency?: number | null;
  exchangeRate?: number | null;
  exchangeRateDate?: string | null;
  exchangeRateSource?: string | null;
  photoUrl?: string | null;
  priceChangedOn?: string | null;
  dataOrigin?: string | null;
  extractionConfidence?: string | null;
  dataVerified?: DataVerified | null;
};

/**
 * The unit price of an offer by the base it is quoted on: per m² of land, per
 * m² built, or per hectare of land. Null when the area it needs is missing.
 */
export function unitPriceByBasis(price: number | null, basis: UnitBasis, areas: { landArea: number | null; builtArea: number | null }) {
  if (!price || price <= 0) return null;
  const area = basis === "CONSTRUCCION_M2" ? areas.builtArea : areas.landArea;
  if (!area || area <= 0) return null;
  return basis === "TERRENO_HA" ? price / (area / 10_000) : price / area;
}

/**
 * «Edad (años)» from «Año» (the model year of a machine or vehicle) on a day
 * YYYY-MM-DD, the valuation's: 2018 on 2026-11-24 is 8. Null for a year
 * after that day or out of range. The card fills it and the appraiser may
 * change it.
 */
export function ageFromYear(year: number | null | undefined, onDay: string): number | null {
  const current = Number(onDay.slice(0, 4));
  if (!year || !Number.isInteger(year) || !Number.isInteger(current) || year > current || year < 1800) return null;
  return current - year;
}
