/**
 * The offers of the machinery market («Ofertas del mercado») in Excel, both
 * ways (16 Dec 2026: Álvaro, «sí, importar y exportar»): one layout of
 * columns that «Exportar Excel» writes and «Importar Excel» reads, so an
 * exported file edited and uploaded again comes back as it went. Headers are
 * matched without accents or case, in any order, with the names the
 * appraiser gave the data in the market too. Every row goes through the
 * schema the capture is saved with (`machineryOfferSchema`); its errors are
 * said by row, in Spanish. The advertiser's contact, phone and e-mail are
 * personal data: the export writes them only for who may take them out, and
 * the import never reads them. The factors the appraiser added to the
 * homologation are captured in the table.
 *
 * Pure: no React, no database, no ExcelJS.
 */
import { cellNumber, cellText, normalizeHeader, type CellValue } from "./comparable-import";
import { formatComparableId } from "./comparable-card";
import { MACHINERY_REF_MAX, MACHINERY_REF_PATTERN } from "./machinery-refs";
import { MACHINERY_MAX_OFFERS, machineryOfferSchema } from "./machinery-schemas";
import { MACHINERY_FACTORS, emptyOffer, type MachineryOfferDto } from "./machinery-types";

type Kind = "text" | "number" | "rate" | "factor";
type OfferKey = Exclude<keyof MachineryOfferDto, "extraFactors" | "figures" | "comparableId">;

export type MachineryOfferColumn = {
  key: OfferKey;
  header: string;
  kind: Kind;
  width: number;
  /** What goes in it, for the template's instructions. */
  hint: string;
  /** Other names it is read by (normalized as headers are). */
  aliases?: readonly string[];
  /** The advertiser's personal data: exported only to who may take it out, never imported. */
  contact?: true;
  /** Written by the export, not read back: the number of its card in the firm's base. */
  exportOnly?: true;
};

const factorColumns: MachineryOfferColumn[] = MACHINERY_FACTORS.map((factor) => ({
  key: factor.key,
  header: factor.label,
  kind: "factor",
  width: 14,
  hint: `Factor de ${factor.label.replace(/ \w+$/, "").toLowerCase()}; vacío es 1.00.`,
  aliases: [factor.short],
}));

/** The columns of the file, in the order of the tables: summary, contact, then what homologates the offer. */
export const MACHINERY_OFFER_COLUMNS: readonly MachineryOfferColumn[] = [
  { key: "ref", header: "Ref.", kind: "text", width: 8, hint: "Referencia de la oferta (C1, C2…), sin espacios ni puntos; vacía, se numera sola.", aliases: ["referencia"] },
  { key: "folio", header: "ID del despacho", kind: "text", width: 14, hint: "Número de su ficha en la base del despacho; solo informativo, no se importa.", exportOnly: true, aliases: ["id"] },
  { key: "description", header: "Descripción", kind: "text", width: 36, hint: "Qué es: tipo de máquina o vehículo." },
  { key: "brand", header: "Marca", kind: "text", width: 16, hint: "Marca." },
  { key: "model", header: "Modelo", kind: "text", width: 16, hint: "Modelo." },
  { key: "year", header: "Año", kind: "text", width: 8, hint: "Año del modelo." },
  { key: "hours", header: "Horas", kind: "text", width: 10, hint: "Horas de uso (o kilómetros de un vehículo).", aliases: ["kms", "kilometraje", "kilometros"] },
  { key: "attachments", header: "Aditamentos", kind: "text", width: 24, hint: "Aditamentos que trae." },
  { key: "date", header: "Fecha", kind: "text", width: 12, hint: "Fecha de la oferta." },
  { key: "price", header: "Precio", kind: "number", width: 16, hint: "Valor de oferta en pesos.", aliases: ["valor de oferta", "precio de oferta"] },
  { key: "contact", header: "Contacto", kind: "text", width: 22, hint: "", contact: true },
  { key: "company", header: "Empresa", kind: "text", width: 22, hint: "Empresa o portal que la ofrece." },
  { key: "phone", header: "Teléfono", kind: "text", width: 16, hint: "", contact: true },
  { key: "email", header: "Correo", kind: "text", width: 24, hint: "", contact: true },
  { key: "link", header: "Liga", kind: "text", width: 40, hint: "Liga del anuncio.", aliases: ["link", "url"] },
  { key: "location", header: "Ubicación", kind: "text", width: 28, hint: "Dónde está." },
  { key: "fees", header: "F.E.E.S.", kind: "rate", width: 10, hint: "Fletes, embalajes y seguros: 2 % o 0.02; vacío es 0.", aliases: ["fees"] },
  { key: "installation", header: "Gastos Instal.", kind: "rate", width: 12, hint: "Gastos de instalación: 2 % o 0.02; vacío es 0.", aliases: ["gastos de instalacion", "instalacion"] },
  { key: "age", header: "Edad", kind: "number", width: 8, hint: "Edad en años." },
  { key: "usefulLife", header: "V.U.T.", kind: "number", width: 8, hint: "Vida útil total en años; vacía, la del mercado.", aliases: ["vida util total", "vida util"] },
  { key: "rating", header: "Calificación", kind: "number", width: 12, hint: "Calificación de conservación, de 1 a 10.", aliases: ["calif conservacion", "calificacion de conservacion"] },
  ...factorColumns,
  { key: "notes", header: "Observaciones", kind: "text", width: 36, hint: "Observaciones." },
];

/** The columns written for a user: without the advertiser's contact for who may not take it out. */
export const machineryOfferExportColumns = (includeContact: boolean) =>
  MACHINERY_OFFER_COLUMNS.filter((column) => includeContact || !column.contact);

/** The columns a file can bring back. */
const IMPORTED = MACHINERY_OFFER_COLUMNS.filter((column) => !column.contact && !column.exportOnly);

/** A cell of an offer as the file writes it: rates and factors as numbers, the folio as its ID. */
export function machineryOfferCell(offer: MachineryOfferDto, column: MachineryOfferColumn): string | number | null {
  if (column.key === "folio") return formatComparableId(offer.folio) ?? "";
  const value = offer[column.key];
  return typeof value === "string" ? value.trim() : value;
}

export type MachineryOfferImportRow = {
  /** Its row in the sheet, as Excel numbers it. */
  row: number;
  /** The offer to add, or null when it has errors. */
  offer: MachineryOfferDto | null;
  errors: string[];
};

export type MachineryOfferImport = {
  rows: MachineryOfferImportRow[];
  /** Columns the market needs that the file lacks (none when it brings at least a description or a price). */
  missingColumns: string[];
  /** Columns of the file that are not read (contact, the folio, unknown ones), by their header. */
  ignoredColumns: string[];
  tooManyRows: boolean;
};

/** How many rows from the top the header may be in: the export writes a title over it. */
const HEADER_SEARCH_ROWS = 10;

/** Each normalized name a header is read by, to its column; `labels`: the names the appraiser gave the data in the market. */
function headerIndex(labels: Readonly<Record<string, string>>) {
  const names = new Map<string, MachineryOfferColumn>();
  for (const column of MACHINERY_OFFER_COLUMNS) {
    for (const name of [column.header, ...(column.aliases ?? []), labels[column.key] ?? ""]) {
      const key = normalizeHeader(name);
      if (key && !names.has(key)) names.set(key, column);
    }
  }
  return names;
}

/** A rate as the appraiser writes it: «2 %», «2» or 0.02 are 0.02 (Excel keeps a percent cell as its fraction). */
function rateOf(value: CellValue): { value: number | null; error?: string } {
  const text = cellText(value).trim();
  const percent = text.endsWith("%");
  const parsed = cellNumber(percent ? text.slice(0, -1) : value);
  if (parsed.value === null) return parsed;
  return { value: percent || parsed.value > 1 ? parsed.value / 100 : parsed.value };
}

/** Zod's own messages are in English; the schema's are already the appraiser's. */
function issueMessage(header: string, issue: { code: string; message: string }) {
  if (!/^(Too|Invalid|Expected)/.test(issue.message)) return `«${header}»: ${issue.message}`;
  if (issue.code === "too_big") return `«${header}» es demasiado largo o demasiado grande.`;
  if (issue.code === "too_small") return `«${header}» no puede ser negativo.`;
  return `«${header}» no tiene un valor válido.`;
}

/**
 * The offers of a sheet (rows of cells, row index = spreadsheet row − 1):
 * the header is the first of the top rows that names at least two of the
 * columns; each row under it with any datum is an offer, with its errors.
 */
export function parseMachineryOfferRows(sheet: readonly CellValue[][], labels: Readonly<Record<string, string>> = {}): MachineryOfferImport {
  const names = headerIndex(labels);
  const headerAt = sheet.slice(0, HEADER_SEARCH_ROWS).findIndex((row) =>
    (row ?? []).filter((cell) => names.has(normalizeHeader(cellText(cell)))).length >= 2);
  if (headerAt < 0) {
    return { rows: [], missingColumns: ["Ref.", "Descripción", "Precio"], ignoredColumns: [], tooManyRows: false };
  }
  const positions = new Map<OfferKey, number>();
  const ignoredColumns: string[] = [];
  (sheet[headerAt] ?? []).forEach((cell, index) => {
    const header = cellText(cell).trim();
    if (!header) return;
    const column = names.get(normalizeHeader(header));
    if (column && IMPORTED.includes(column) && !positions.has(column.key)) positions.set(column.key, index);
    else ignoredColumns.push(header);
  });
  const missingColumns = positions.has("description") || positions.has("price") ? [] : ["Descripción", "Precio"];

  const rows: MachineryOfferImportRow[] = [];
  const refs = new Map<string, number>();
  for (let index = headerAt + 1; index < sheet.length; index += 1) {
    const cells = sheet[index] ?? [];
    const read = (key: OfferKey) => (positions.has(key) ? cells[positions.get(key)!] : undefined);
    if (IMPORTED.every((column) => !cellText(read(column.key)).trim())) continue;
    const row = index + 1;
    const errors: string[] = [];
    const offer: MachineryOfferDto = { ...emptyOffer(rows.length), ref: "" };
    for (const column of IMPORTED) {
      if (!positions.has(column.key)) continue;
      const cell = read(column.key);
      if (column.kind === "text") {
        (offer as Record<string, unknown>)[column.key] = cellText(cell).trim();
        continue;
      }
      const parsed = column.kind === "rate" ? rateOf(cell) : cellNumber(cell);
      if (parsed.error) {
        errors.push(`«${column.header}»: ${parsed.error}.`);
        continue;
      }
      // An empty factor is 1 and an empty expense 0, as a new offer of the table.
      if (parsed.value !== null || column.kind === "number") (offer as Record<string, unknown>)[column.key] = parsed.value;
    }
    const ref = offer.ref;
    if (ref) {
      if (!MACHINERY_REF_PATTERN.test(ref)) errors.push(`«Ref.»: «${ref}» no lleva espacios ni puntos.`);
      else if (ref.length > MACHINERY_REF_MAX) errors.push(`«Ref.»: «${ref}» lleva más de ${MACHINERY_REF_MAX} caracteres.`);
      const first = refs.get(ref.toLowerCase());
      if (first !== undefined) errors.push(`«Ref.»: «${ref}» ya la tiene el renglón ${first}.`);
      else refs.set(ref.toLowerCase(), row);
    }
    // The schema the capture is saved with; an empty reference is numbered when it is added.
    const checked = machineryOfferSchema.safeParse({ ...offer, ref: ref || "C1" });
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key === "ref") continue;
        const header = MACHINERY_OFFER_COLUMNS.find((column) => column.key === key)?.header ?? key;
        errors.push(issueMessage(header, issue));
      }
    }
    rows.push({ row, offer: errors.length ? null : offer, errors: [...new Set(errors)] });
  }
  return { rows, missingColumns, ignoredColumns, tooManyRows: rows.length > MACHINERY_MAX_OFFERS };
}

/**
 * The offers of the market with the imported ones: added after them, or in
 * their place. A reference empty or taken by an offer kept is numbered on
 * (C4, C5…); the values of the technical characteristics stay with their
 * offers, empty for the new ones.
 */
export function withImportedOffers<O extends { ref: string }, C extends { values: string[] }>(
  current: { offers: O[]; characteristics: C[] },
  imported: readonly O[],
  mode: "append" | "replace",
): { offers: O[]; characteristics: C[] } {
  const kept = mode === "append" ? current.offers : [];
  const taken = new Set(kept.map((offer) => offer.ref.trim().toLowerCase()));
  let next = kept.length;
  const numbered = imported.map((offer) => {
    const ref = offer.ref.trim();
    if (ref && !taken.has(ref.toLowerCase())) {
      taken.add(ref.toLowerCase());
      return offer;
    }
    let candidate = `C${(next += 1)}`;
    while (taken.has(candidate.toLowerCase())) candidate = `C${(next += 1)}`;
    taken.add(candidate.toLowerCase());
    return { ...offer, ref: candidate };
  });
  const offers = [...kept, ...numbered];
  return {
    offers,
    characteristics: current.characteristics.map((row) => ({
      ...row,
      values: offers.map((_, at) => (at < kept.length ? row.values[at] ?? "" : "")),
    })),
  };
}
