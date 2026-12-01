/**
 * How the firm tells its valuations apart (video 9.3, 22:13: «no me quedo por
 * folios… me gustaría más por el título, la ubicación o municipio… una
 * combinación»): which data, in which order, name a valuation in Inicio, the
 * list, the search, the editor and the notices. A valuation with a name of
 * its own goes by it. Nothing of this is printed.
 *
 * Pure TypeScript.
 */
import { z } from "zod";

export const IDENTITY_PARTS = ["titulo", "cliente", "ubicacion", "municipio", "folio"] as const;
export type IdentityPart = (typeof IDENTITY_PARTS)[number];

export const IDENTITY_PART_LABELS: Record<IdentityPart, string> = {
  titulo: "Título del bien", cliente: "Cliente", ubicacion: "Ubicación", municipio: "Municipio", folio: "Folio",
};

export const DEFAULT_IDENTITY: readonly IdentityPart[] = ["titulo", "municipio"];
export const OWN_NAME_MAX = 160;

export const identitySchema = z.object({
  parts: z.array(z.enum(IDENTITY_PARTS)).min(1, "Elige al menos un dato.").max(IDENTITY_PARTS.length)
    .refine((parts) => new Set(parts).size === parts.length, "Un dato está repetido."),
}).strict();

export const ownNameSchema = z.object({
  name: z.string().max(OWN_NAME_MAX, `Máximo ${OWN_NAME_MAX} caracteres.`).nullable().transform((value) => value?.replace(/\s+/g, " ").trim() || null),
}).strict();

export function resolveIdentity(stored: unknown): IdentityPart[] {
  const parsed = identitySchema.safeParse(stored);
  return parsed.success ? parsed.data.parts : [...DEFAULT_IDENTITY];
}

const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[.\s]+/g, " ").trim();

const STATES = new Set([
  "aguascalientes", "baja california", "baja california sur", "campeche", "chiapas", "chihuahua", "ciudad de mexico", "cdmx", "coahuila",
  "coahuila de zaragoza", "colima", "durango", "estado de mexico", "edo de mexico", "mexico", "guanajuato", "guerrero", "hidalgo", "jalisco", "jal", "michoacan",
  "michoacan de ocampo", "morelos", "nayarit", "nuevo leon", "oaxaca", "puebla", "queretaro", "quintana roo", "san luis potosi", "sinaloa",
  "sonora", "tabasco", "tamaulipas", "tlaxcala", "veracruz", "veracruz de ignacio de la llave", "yucatan", "zacatecas",
]);

/**
 * The municipality of an address as it is written: what goes before the state
 * («…, C.P. 00000, Zapopan, Jalisco.» → «Zapopan»). Empty when the address does
 * not say its state.
 */
export function municipalityOf(address: string): string {
  const pieces = address.split(",").map((piece) => piece.replace(/^\s*(c\.?\s*p\.?\s*)?\d{5}\b/i, "").replace(/[.\s]+$/, "").trim()).filter(Boolean);
  for (let index = pieces.length - 1; index > 0; index -= 1) {
    if (!STATES.has(fold(pieces[index]))) continue;
    // The country's name is also a state's: «…, Jalisco, México» names Jalisco.
    if (fold(pieces[index]) === "mexico" && STATES.has(fold(pieces[index - 1])) && index > 1) continue;
    const name = pieces[index - 1].replace(/^(municipio de|mpio\.? de|c\.?p\.? ?\d{5})\s*/i, "").trim();
    return /\d/.test(name) ? "" : name;
  }
  return "";
}

export type IdentifiedValuation = {
  folio: string;
  title?: string | null;
  client?: string | null;
  location?: string | null;
  municipality?: string | null;
  ownName?: string | null;
};

export type ValuationIdentity = {
  /** What it goes by, highlighted everywhere. */
  name: string;
  /** The rest, in a second line: the folio and what the name does not say. */
  detail: string;
};

/** What a valuation goes by for the firm, and the rest of what tells it apart. */
export function valuationIdentity(item: IdentifiedValuation, parts: readonly IdentityPart[] = DEFAULT_IDENTITY): ValuationIdentity {
  const title = item.title?.trim() ?? "";
  const location = item.location?.trim() ?? "";
  const values: Record<IdentityPart, string> = {
    folio: item.folio.trim(),
    // A valuation with no title yet was created with its folio as one.
    titulo: fold(title) === fold(item.folio) ? "" : title,
    cliente: item.client?.trim() ?? "",
    ubicacion: location,
    municipio: item.municipality?.trim() || municipalityOf(location),
  };
  const chosen: string[] = [];
  const says = (text: string) => chosen.some((value) => fold(value) === fold(text));
  for (const part of parts) if (values[part] && !says(values[part])) chosen.push(values[part]);
  const own = item.ownName?.trim() ?? "";
  const name = own || chosen.join(" · ") || values.titulo || values.folio;
  if (own) chosen.splice(0, chosen.length, own);
  else if (!chosen.length) chosen.push(name);
  const detail: string[] = [];
  for (const part of ["folio", "titulo", "cliente", "municipio"] as const) {
    const value = values[part];
    if (value && !says(value) && !detail.some((text) => fold(text) === fold(value))) detail.push(value);
  }
  return { name, detail: detail.join(" · ") };
}
