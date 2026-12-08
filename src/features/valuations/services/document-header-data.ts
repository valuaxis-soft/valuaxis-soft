/**
 * The firm's data the header of every page prints (video 10.1, 7 Dec 2026):
 * the name, the RFC, the address, the phone and the email. Each one either
 * follows «Datos del despacho» or is written in this valuation; each one can
 * be hidden in this valuation. A datum written here and left empty prints
 * nothing (it refilled with the firm's while it was being written).
 *
 * The address, the phone and the email written here are the concepts of the
 * carátula's company header block (caratula-company-header.ts); the name and
 * the RFC, with which data are written here and which are hidden, are kept in
 * that block's configuration (`headerData`). A valuation of before has none
 * of it: what it wrote is its own, what it left empty follows the firm, and
 * everything prints, as it always did.
 *
 * Pure: no React, no side effects.
 */
import type { CaratulaFormData, HeaderDataSettings, HeaderDatumKey, Letterhead } from "../model";

export const HEADER_DATUM_KEYS: readonly HeaderDatumKey[] = ["nombre", "rfc", "direccion", "telefono", "correo"];

export const HEADER_NAME_MAX = 220;
export const HEADER_RFC_MAX = 20;

/** The field of the carátula that keeps the datum written here, for the three that are concepts. */
const CONCEPT_FIELDS = {
  direccion: "direccionEmpresa",
  telefono: "telefonoEmpresa",
  correo: "correoEmpresa",
} as const satisfies Partial<Record<HeaderDatumKey, keyof CaratulaFormData>>;

const keyList = (value: unknown): HeaderDatumKey[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const keys = HEADER_DATUM_KEYS.filter((key) => value.some((item) => item === key));
  return keys.length ? keys : undefined;
};

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : undefined);

/** The settings as stored: known keys once each, texts within their lengths; nothing to keep is undefined. */
export function normalizeHeaderData(value: unknown): HeaderDataSettings | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const hidden = keyList(row.hidden);
  const own = keyList(row.own);
  const nombre = text(row.nombre, HEADER_NAME_MAX);
  const rfc = text(row.rfc, HEADER_RFC_MAX);
  const settings: HeaderDataSettings = {
    ...(hidden ? { hidden } : {}),
    ...(own ? { own } : {}),
    ...(nombre ? { nombre } : {}),
    ...(rfc ? { rfc } : {}),
  };
  return Object.keys(settings).length ? settings : undefined;
}

/** What this valuation wrote of the datum, empty when nothing. */
function ownText(caratula: Pick<CaratulaFormData, "direccionEmpresa" | "telefonoEmpresa" | "correoEmpresa" | "datosEncabezado">, key: HeaderDatumKey) {
  if (key === "nombre") return caratula.datosEncabezado?.nombre ?? "";
  if (key === "rfc") return caratula.datosEncabezado?.rfc ?? "";
  return caratula[CONCEPT_FIELDS[key]] ?? "";
}

/** The firm's datum («Datos del despacho»); the name is its legal name, the team's name while it has none. */
export function firmHeaderValue(letterhead: Letterhead | null | undefined, key: HeaderDatumKey): string {
  if (!letterhead) return "";
  switch (key) {
    case "nombre": return letterhead.legalName?.trim() || letterhead.name?.trim() || "";
    case "rfc": return letterhead.rfc?.trim() ?? "";
    case "direccion": return letterhead.address?.trim() ?? "";
    case "telefono": return letterhead.phone?.trim() ?? "";
    case "correo": return letterhead.email?.trim() ?? "";
  }
}

export type HeaderDatum = {
  key: HeaderDatumKey;
  /** What the header prints of it, before «pendiente»: the valuation's own or the firm's. */
  value: string;
  /** "firm": it follows «Datos del despacho»; "own": written here (empty: it prints nothing). */
  source: "firm" | "own";
  /** The firm's, to offer it back. */
  firmValue: string;
  /** Whether the appraiser prints it in this valuation. */
  shown: boolean;
};

/**
 * Whether the datum is this valuation's own: marked as written here, or (a
 * valuation of before) with something written in it.
 */
export function isOwnHeaderDatum(caratula: Pick<CaratulaFormData, "direccionEmpresa" | "telefonoEmpresa" | "correoEmpresa" | "datosEncabezado">, key: HeaderDatumKey) {
  return Boolean(caratula.datosEncabezado?.own?.includes(key)) || ownText(caratula, key).trim() !== "";
}

/** One datum of the header as this valuation has it. */
export function headerDatum(
  caratula: Pick<CaratulaFormData, "direccionEmpresa" | "telefonoEmpresa" | "correoEmpresa" | "datosEncabezado">,
  letterhead: Letterhead | null | undefined,
  key: HeaderDatumKey,
): HeaderDatum {
  const firmValue = firmHeaderValue(letterhead, key);
  const own = isOwnHeaderDatum(caratula, key);
  return {
    key,
    value: own ? ownText(caratula, key) : firmValue,
    source: own ? "own" : "firm",
    firmValue,
    shown: !caratula.datosEncabezado?.hidden?.includes(key),
  };
}

/**
 * What the header prints of a datum: nothing when hidden or written here
 * empty; the firm's or the valuation's otherwise. `pending` stands in while
 * it follows a firm that has none (the header always said «Dirección
 * pendiente»); null prints no line.
 */
export function printedHeaderDatum(
  caratula: Pick<CaratulaFormData, "direccionEmpresa" | "telefonoEmpresa" | "correoEmpresa" | "datosEncabezado">,
  letterhead: Letterhead | null | undefined,
  key: HeaderDatumKey,
  pending: string | null,
): string | null {
  const datum = headerDatum(caratula, letterhead, key);
  if (!datum.shown) return null;
  if (datum.value.trim()) return datum.value.trim();
  return datum.source === "own" ? null : pending;
}

/** The patch of the carátula that writes a datum in this valuation (empty too: it prints nothing). */
export function writeHeaderDatum(caratula: Pick<CaratulaFormData, "datosEncabezado">, key: HeaderDatumKey, value: string): Partial<CaratulaFormData> {
  const settings = caratula.datosEncabezado ?? {};
  const marked = Boolean(settings.own?.includes(key));
  const own = marked ? settings.own : [...(settings.own ?? []), key];
  if (key === "nombre" || key === "rfc") {
    return { datosEncabezado: { ...settings, own, [key]: value } };
  }
  // Once marked, the text alone: the keystrokes of one field are one step of «Deshacer».
  return marked ? { [CONCEPT_FIELDS[key]]: value } : { [CONCEPT_FIELDS[key]]: value, datosEncabezado: { ...settings, own } };
}

/** The patch of the carátula that gives the datum back to «Datos del despacho». */
export function followFirmHeaderDatum(caratula: Pick<CaratulaFormData, "datosEncabezado">, key: HeaderDatumKey): Partial<CaratulaFormData> {
  const { nombre, rfc, ...rest } = caratula.datosEncabezado ?? {};
  const own = rest.own?.filter((item) => item !== key);
  const settings: HeaderDataSettings = {
    ...rest,
    own: own?.length ? own : undefined,
    ...(key !== "nombre" && nombre ? { nombre } : {}),
    ...(key !== "rfc" && rfc ? { rfc } : {}),
  };
  const datosEncabezado = normalizeHeaderData(settings) ?? {};
  if (key === "nombre" || key === "rfc") return { datosEncabezado };
  return { [CONCEPT_FIELDS[key]]: "", datosEncabezado };
}

/** The patch of the carátula that prints the datum, or hides it, in this valuation. */
export function showHeaderDatum(caratula: Pick<CaratulaFormData, "datosEncabezado">, key: HeaderDatumKey, shown: boolean): Partial<CaratulaFormData> {
  const settings = caratula.datosEncabezado ?? {};
  const hidden = (settings.hidden ?? []).filter((item) => item !== key);
  return { datosEncabezado: normalizeHeaderData({ ...settings, hidden: shown ? hidden : [...hidden, key] }) ?? {} };
}

/**
 * The header block's configuration without what this valuation wrote of the
 * firm's data: a template, or a valuation started from one, follows «Datos
 * del despacho» (video 10.1: a new valuation kept an address of before).
 * Which data are hidden stays, as a choice of the format.
 */
export function withoutOwnFirmData(settings: HeaderDataSettings | undefined): HeaderDataSettings | undefined {
  return settings?.hidden ? { hidden: settings.hidden } : undefined;
}
