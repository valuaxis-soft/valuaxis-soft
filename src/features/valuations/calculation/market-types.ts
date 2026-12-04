/**
 * Market approach data as the editor and the API exchange it, and its
 * conversion to the engine input. Shared by the browser (live results) and the
 * server (stored results and trace), so both compute the same thing.
 */
import { SURFACE_SLOT, marketSurfaceFormulaText, surfaceFactorFormula, type CapturedFactor, type FactorSlot } from "../engine/factors";
import type { ComparableMachineryDetails } from "./comparable-machinery";
import { DEFAULT_ENGINE_CONFIG, withRounding, type EngineConfig } from "../engine/config";
import { HOMOLOGATION_FIGURES, type ComparableInput, type HomologationFigure, type MarketApproachInput } from "../engine/market";
import { formulaOfText, type CapturedFormulas } from "./captured-formulas";
import type { MarketRegressionDto } from "./market-regression";
import type { ComparableAddress, ComparableListingDetails, ComparablePropertyDetails, OperationType, UrbanProximity } from "./comparable-card";
import type { ComparableReviewDto } from "./comparable-review";
import { withPrecision, type CalculationPrecision } from "./calculation-precision";
import type { ImageFraming } from "../services/image-framing";
import { priceInPesos } from "./comparable-currency";

export const COMPARABLE_TYPES = ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA", "TERRENO_RENTA"] as const;
export type ComparableType = (typeof COMPARABLE_TYPES)[number];

/**
 * A valuation may carry several markets, one per comparable type, each with
 * its own comparables, homologation, value and pages: land and buildings for
 * sale in the market section, and for rent in the rent market.
 */
export const SALE_COMPARABLE_TYPES: ComparableType[] = ["TERRENO_VENTA", "INMUEBLE_VENTA"];
export const RENT_COMPARABLE_TYPES: ComparableType[] = ["INMUEBLE_RENTA", "TERRENO_RENTA"];

export const COMPARABLE_TYPE_LABELS: Record<ComparableType, string> = {
  TERRENO_VENTA: "Terrenos en venta",
  INMUEBLE_VENTA: "Inmuebles en venta",
  INMUEBLE_RENTA: "Inmuebles en renta",
  TERRENO_RENTA: "Terrenos en renta",
};

/**
 * «(TERRENOS EN VENTA)», after the titles of a market's pages: the market is
 * named alike in its tab, its titles, the factors and the dictamen (video
 * 8.17, 00:10: «homogenizar esos nombres»).
 */
export const marketScope = (type: ComparableType) => `(${COMPARABLE_TYPE_LABELS[type].toLocaleUpperCase("es-MX")})`;

export const isRentComparableType = (type: ComparableType) => type === "INMUEBLE_RENTA" || type === "TERRENO_RENTA";
export const isLandComparableType = (type: ComparableType) => type === "TERRENO_VENTA" || type === "TERRENO_RENTA";

/** Wording that changes between sale and rent comparables. */
export const MARKET_LABELS: Record<ComparableType, {
  /** Header of the calculation panel, apart from the pages of the dictamen it writes. */
  title: string;
  subjectArea: string;
  price: string;
  unitValue: string;
  adopted: string;
  value: string;
}> = {
  TERRENO_VENTA: {
    title: "Especificaciones del cálculo del enfoque de mercado", subjectArea: "Superficie del sujeto (m²)", price: "Oferta",
    unitValue: "Valor unitario", adopted: "Valor unitario adoptado ($/m²)", value: "Valor comparativo de mercado",
  },
  INMUEBLE_VENTA: {
    title: "Especificaciones del cálculo del enfoque de mercado", subjectArea: "Superficie construida del sujeto (m²)", price: "Oferta",
    unitValue: "Valor unitario", adopted: "Valor unitario adoptado ($/m²)", value: "Valor comparativo de mercado",
  },
  INMUEBLE_RENTA: {
    title: "Especificaciones del cálculo del mercado de rentas", subjectArea: "Superficie rentable del sujeto (m²)", price: "Renta mensual",
    unitValue: "Renta unitaria", adopted: "Renta unitaria adoptada ($/m²/mes)", value: "Renta mensual estimada del sujeto",
  },
  TERRENO_RENTA: {
    title: "Especificaciones del cálculo del mercado de rentas", subjectArea: "Superficie de terreno del sujeto (m²)", price: "Renta mensual",
    unitValue: "Renta unitaria", adopted: "Renta unitaria adoptada ($/m²/mes)", value: "Renta mensual estimada del terreno",
  },
};

/** Factor types of the catalog (devpware_tipos_factores_homologacion). */
export const FACTOR_TYPES = [
  "NEGOCIACION", "UBICACION", "SUPERFICIE", "ZONA", "FRENTE", "USO_SUELO", "SERVICIOS", "CLASIFICACION",
  "TOPOGRAFIA", "CALIDAD", "CONSERVACION", "EDAD", "FORMA", "PROYECTO", "OTRO",
] as const;
export type FactorType = (typeof FACTOR_TYPES)[number];

export const FACTOR_TYPE_LABELS: Record<FactorType, string> = {
  NEGOCIACION: "Negociación",
  UBICACION: "Ubicación",
  SUPERFICIE: "Superficie",
  ZONA: "Zona",
  FRENTE: "Frente",
  USO_SUELO: "Uso de suelo",
  SERVICIOS: "Servicios",
  CLASIFICACION: "Clasificación",
  TOPOGRAFIA: "Topografía",
  CALIDAD: "Calidad",
  CONSERVACION: "Conservación",
  EDAD: "Edad",
  FORMA: "Forma",
  PROYECTO: "Proyecto",
  OTRO: "Otro",
};

/** Factor columns of the homologation, in multiplication order. SUPERFICIE is computed. */
export type FactorSlotConfig = {
  type: FactorType;
  label: string;
  /** The subject's rating in the firm's factor catalog: the same for every comparable. */
  subjectOption?: string | null;
  /** A factor the firm created ("custom:vista"); its type is OTRO and it has no catalog ratings. */
  key?: string | null;
};

/**
 * At most six factors per homologation, the FRe not among them (video 8.13,
 * 18:01: «máximo son seis… lo de hasta ocho lo sacaron de la IA»). The eight
 * of FAL-12 came from an audit, not from the appraiser.
 */
export const MAX_FACTOR_SLOTS = 6;
/** What a homologation saved while eight were allowed may still hold: it keeps its factors and adds no more. */
export const LEGACY_MAX_FACTOR_SLOTS = 8;
export const FACTOR_LIMIT_MESSAGE = `La homologación lleva hasta ${MAX_FACTOR_SLOTS} factores, sin contar el FRe. Quita uno para agregar otro.`;

/**
 * Whether a homologation may have `next` factors after having `previous`:
 * up to six, or no more than it already had (one saved with seven or eight
 * keeps them, and may take one out, but not add one).
 */
export const factorCountAllowed = (next: number, previous: number) => next <= MAX_FACTOR_SLOTS || next <= previous;

/** What identifies a factor in a homologation: the firm's own key, or its type. */
export const factorKey = (item: { type: FactorType; key?: string | null }) => item.key ?? item.type;

/** The name a factor of the homologation prints with: the appraiser's, or the format's. */
export function factorSlotName(slot: Pick<FactorSlotConfig, "type" | "label" | "key">) {
  const key = factorKey(slot);
  if (slot.label?.trim()) return slot.label.trim();
  return key.startsWith("custom:") ? key.replace(/^custom:/, "").replace(/-/g, " ").replace(/^./, (first) => first.toUpperCase()) : FACTOR_TYPE_LABELS[slot.type];
}

/**
 * The justifications written by factor (video 9.5, 04:20), in the order of the
 * homologation's factors, each with its name; none while written by comparable.
 */
export function factorJustificationEntries(settings: Pick<MarketSettingsDto, "justificationBy" | "factorJustifications" | "factorSlots">): Array<{ key: string; label: string; text: string }> {
  if (settings.justificationBy !== "factor") return [];
  return settings.factorSlots.flatMap((slot) => {
    const text = settings.factorJustifications?.[factorKey(slot)]?.trim();
    return text ? [{ key: factorKey(slot), label: factorSlotName(slot), text }] : [];
  });
}

/** Keys of the factors the firm created: "custom:" and a slug of the name. */
export const CUSTOM_FACTOR_KEY = /^custom:[a-z0-9-]{1,50}$/;

/** The columns of the Arandas land homologation: Neg., Ubic., Sup., Zona, Frente, Uso. */
export const DEFAULT_FACTOR_SLOTS: FactorSlotConfig[] = ["NEGOCIACION", "UBICACION", "SUPERFICIE", "ZONA", "FRENTE", "USO_SUELO"]
  .map((type) => ({ type: type as FactorType, label: FACTOR_TYPE_LABELS[type as FactorType] }));

/**
 * "Nivel de oferta observada durante la investigación de mercado": the six
 * options the appraiser's format prints, in its order.
 */
export const OFFER_LEVELS = ["MUY_ALTA", "ALTA", "MEDIA", "MEDIA_BAJA", "BAJA", "NULA"] as const;
export type OfferLevel = (typeof OFFER_LEVELS)[number];

export const OFFER_LEVEL_LABELS: Record<OfferLevel, string> = {
  MUY_ALTA: "MUY ALTA",
  ALTA: "ALTA",
  MEDIA: "MEDIA",
  MEDIA_BAJA: "MEDIA BAJA",
  BAJA: "BAJA",
  NULA: "NULA",
};

/**
 * The offer level grid: up to six options the appraiser may rename, the one
 * marked, and the sentence above it. A capture made before they were editable
 * keeps the six options of the format and its mark.
 */
export const MAX_OFFER_OPTIONS = 6;
export const DEFAULT_OFFER_LABELS = OFFER_LEVELS.map((level) => OFFER_LEVEL_LABELS[level]);

export const offerLabelsOf = (settings: Pick<MarketSettingsDto, "offerLabels">) =>
  settings.offerLabels?.length ? settings.offerLabels : DEFAULT_OFFER_LABELS;

export function offerMarkOf(settings: Pick<MarketSettingsDto, "offerMark" | "offerLevel" | "offerLabels">): number | null {
  const mark = settings.offerMark !== undefined ? settings.offerMark : settings.offerLevel ? OFFER_LEVELS.indexOf(settings.offerLevel) : null;
  return mark !== null && mark >= 0 && mark < offerLabelsOf(settings).length ? mark : null;
}

/** Built properties, for sale or rent: their comparables also carry conservación and calidad. */
export const isBuiltComparableType = (type: ComparableType) => !isLandComparableType(type);

/** "Homologación de acuerdo a": the lote tipo (indirect homologation) or the subject (direct). */
export const HOMOLOGATION_BASES = ["LOTE_TIPO", "SUJETO"] as const;
export type HomologationBasis = (typeof HOMOLOGATION_BASES)[number];

/**
 * Only land markets (terrenos en venta y en renta) choose between the lote tipo
 * and the subject; every other market homologates against the subject
 * (Álvaro, 25 Nov 2026), whatever an earlier capture stored.
 */
export const homologatesAgainstLotOrSubject = (type: ComparableType) => isLandComparableType(type);

/** A homologation captured before the choice existed is against the lote tipo when it has one. */
export const homologationBasisOf = (settings: Pick<MarketSettingsDto, "comparableType" | "homologationBasis" | "baseArea">): HomologationBasis =>
  !homologatesAgainstLotOrSubject(settings.comparableType) ? "SUJETO" : settings.homologationBasis ?? (settings.baseArea ? "LOTE_TIPO" : "SUJETO");

/**
 * The characteristics of the comparables: a list of fields the appraiser may
 * rename, remove, reorder or add to. Fields of the capture form keep their
 * key; added ones are "custom:" keys whose values live with each comparable.
 */
export const BUILTIN_CHARACTERISTICS = [
  "frontCount", "landUseKey", "shape", "zone", "frontage", "depth", "area", "conservation", "quality", "topography",
  "services", "price", "notes",
] as const;
export type BuiltinCharacteristic = (typeof BUILTIN_CHARACTERISTICS)[number];
/**
 * A field of the characteristics line; hidden, it keeps what was captured but
 * prints nothing. An added field may be a figure (V7.2-18): a number
 * ("Cajones: 2") or an area with its own name ("Sup. común: 12 m²").
 */
export type CharacteristicField = { key: string; label: string; hidden?: boolean; kind?: CharacteristicKind };
export const CHARACTERISTIC_KINDS = ["number", "area"] as const;
export type CharacteristicKind = (typeof CHARACTERISTIC_KINDS)[number];

/** As many characteristics as a market's list takes: the thirteen of the format and the appraiser's own. */
export const MAX_CHARACTERISTIC_FIELDS = 30;

/** The name of the next characteristic added: "Nueva característica", then "Nueva característica 2", 3… */
export function nextCharacteristicLabel(fields: ReadonlyArray<Pick<CharacteristicField, "label">>): string {
  const base = "Nueva característica";
  const taken = new Set(fields.map((field) => field.label.trim().toLocaleLowerCase("es-MX")));
  if (!taken.has(base.toLocaleLowerCase("es-MX"))) return base;
  let number = 2;
  while (taken.has(`${base} ${number}`.toLocaleLowerCase("es-MX"))) number += 1;
  return `${base} ${number}`;
}

/** Another field with the same name (apart from the one at `index`), to warn before two lines print alike. */
export function duplicateCharacteristicLabel(fields: ReadonlyArray<CharacteristicField>, label: string, index: number): CharacteristicField | null {
  const wanted = label.trim().toLocaleLowerCase("es-MX");
  return fields.find((field, at) => at !== index && field.label.trim().toLocaleLowerCase("es-MX") === wanted) ?? null;
}

/** The fields the dictamen prints: those not hidden. */
export const printedCharacteristicFields = (fields: ReadonlyArray<CharacteristicField>) => fields.filter((field) => !field.hidden);

export const isBuiltinCharacteristic = (key: string): key is BuiltinCharacteristic =>
  (BUILTIN_CHARACTERISTICS as readonly string[]).includes(key);
/** Numbers of the capture form among the characteristics. */
export const NUMERIC_CHARACTERISTICS: ReadonlySet<string> = new Set(["frontCount", "frontage", "depth", "area", "price"]);

/** A field captured as a figure: one of the form's numbers, or an added number or area. */
export const isNumericCharacteristic = (field: Pick<CharacteristicField, "key" | "kind">) =>
  NUMERIC_CHARACTERISTICS.has(field.key) || field.kind !== undefined;

/** Keys of the characteristics the appraiser adds: "custom:" and a short id. */
export const CUSTOM_CHARACTERISTIC_KEY = /^custom:[a-z0-9-]{1,40}$/;

const AREA_TAGS: Record<ComparableType, string> = {
  TERRENO_VENTA: "SUPERFICIE", INMUEBLE_VENTA: "SUP. CONST.", INMUEBLE_RENTA: "SUP. RENTABLE", TERRENO_RENTA: "SUPERFICIE",
};

/** The fields of the characteristics line, in the order and with the tags of the appraiser's format. */
export function defaultCharacteristicFields(type: ComparableType): CharacteristicField[] {
  const labels: Record<BuiltinCharacteristic, string> = {
    frontCount: "N. FRENTES", landUseKey: "USO DE SUELO", shape: "FORMA", zone: "ZONA", frontage: "FRENTE", depth: "FONDO",
    area: AREA_TAGS[type], conservation: "CONSERVACIÓN", quality: "CALIDAD", topography: "TOPOGRAFÍA", services: "SERVICIOS",
    price: isRentComparableType(type) ? "RENTA MENSUAL" : "OFERTA", notes: "OBSERVACIONES",
  };
  return BUILTIN_CHARACTERISTICS
    .filter((key) => isBuiltComparableType(type) || (key !== "conservation" && key !== "quality"))
    .map((key) => ({ key, label: labels[key] }));
}

export const characteristicFieldsOf = (settings: Pick<MarketSettingsDto, "characteristicFields" | "comparableType">) =>
  settings.characteristicFields ?? defaultCharacteristicFields(settings.comparableType);

type CharacteristicValues = Pick<ComparableDto, BuiltinCharacteristic | "extra" | "formulas">;

/** A characteristic of a comparable as the capture shows it: the number (without its formula) or the text, empty when there is none. */
export function characteristicValueText(comparable: CharacteristicValues, key: string): string {
  if (!isBuiltinCharacteristic(key)) return comparable.extra?.[key] ?? "";
  const value = comparable[key];
  return value === null || value === undefined ? "" : String(value);
}

/** A characteristic as it is edited: a number typed as a formula reads back as typed. */
export function characteristicText(comparable: CharacteristicValues, key: string): string {
  return (NUMERIC_CHARACTERISTICS.has(key) ? comparable.formulas?.[key] : undefined) ?? characteristicValueText(comparable, key);
}

/**
 * The comparable with one characteristic changed: a number of the capture
 * form takes `parsed` (what the formula or number typed gives, null when
 * empty or unreadable); the rest take the text, and an empty text clears it.
 */
export function withCharacteristic<T extends CharacteristicValues>(comparable: T, key: string, value: string, parsed: number | null): T {
  const typed = value.trim();
  if (!isBuiltinCharacteristic(key)) {
    const { [key]: _removed, ...extra } = comparable.extra ?? {};
    return { ...comparable, extra: typed ? { ...extra, [key]: typed } : extra };
  }
  if (!NUMERIC_CHARACTERISTICS.has(key)) return { ...comparable, [key]: typed || null };
  // A number typed as a formula keeps it, to read back as typed and print in the calculation memory.
  const { [key]: _replaced, ...formulas } = comparable.formulas ?? {};
  const formula = parsed === null ? null : formulaOfText(typed);
  return { ...comparable, [key]: parsed, formulas: formula ? { ...formulas, [key]: formula } : formulas };
}

/** COT-2026-001: at least four comparables per homologation. */
export const MIN_COMPARABLES = 4;

export type ComparableFactorDto = {
  type: FactorType;
  /** The firm's own factor, when `type` is OTRO. */
  key?: string | null;
  value: number | null;
  subjectRating: number | null;
  comparableRating: number | null;
  justification: string | null;
};

/** A photo of a comparable; `framing`, its place and zoom in its frame of the dictamen, when the appraiser set one. */
export type ComparablePhotoDto = {
  id: string;
  title: string;
  url: string;
  framing?: ImageFraming;
  /** Video 8.14: the comparable's main photo, the one its ficha prints; without one marked, the first. */
  main?: boolean;
};

/** The photo a comparable's ficha prints: the one marked main, or the first of its gallery. */
export function mainComparablePhoto<T extends Pick<ComparablePhotoDto, "id"> & { main?: boolean }>(photos: readonly T[]): T | undefined {
  return photos.find((photo) => photo.main) ?? photos[0];
}

/** A characteristic added to one comparable: its name and its value, as written. */
export type ComparableAttribute = { name: string; value: string };
export const MAX_COMPARABLE_ATTRIBUTES = 20;
/** Photos of the property a comparable keeps, apart from its screenshot of the listing. */
export const MAX_COMPARABLE_PHOTOS = 10;

/** The attributes with a name and a value, trimmed, each name once (the last value wins), in their order. */
export function cleanAttributes(attributes: ReadonlyArray<{ name?: unknown; value?: unknown }> | null | undefined): ComparableAttribute[] {
  const byName = new Map<string, ComparableAttribute>();
  for (const item of Array.isArray(attributes) ? attributes : []) {
    const name = typeof item?.name === "string" ? item.name.replace(/\s+/g, " ").trim() : "";
    const value = typeof item?.value === "string" ? item.value.replace(/\s+/g, " ").trim() : "";
    if (!name || !value) continue;
    byName.set(name.toLocaleLowerCase("es-MX"), { name, value });
  }
  return [...byName.values()].slice(0, MAX_COMPARABLE_ATTRIBUTES);
}

export type ComparableDto = {
  id: string;
  reference: number;
  location: string;
  /** Land area (land comparables), built area (INMUEBLE_VENTA) or rentable area (INMUEBLE_RENTA), m². */
  area: number | null;
  /** Offer price, or monthly rent for rent comparables. */
  price: number | null;
  /** Description of the land use; the short zoning key goes in `landUseKey`. */
  landUse: string | null;
  /** Zoning key as the plan writes it ("AU-I/CS-D"). */
  landUseKey?: string | null;
  shape: string | null;
  zone: string | null;
  /** Number of street fronts. */
  frontCount?: number | null;
  frontage: number | null;
  depth: number | null;
  topography: string | null;
  services: string | null;
  /** Built properties: state of conservation and quality, as the appraiser words them. */
  conservation?: string | null;
  quality?: string | null;
  notes: string | null;
  /** Characteristics the appraiser added to the list, by field key. */
  extra?: Record<string, string>;
  /** Written instead of the characteristics line, when the appraiser prefers a text of their own. */
  characteristicsText?: string | null;
  /**
   * Characteristics the appraiser adds to this comparable only, by name
   * ("Alberca": "Sí"), to capture and to filter the firm's base; neither the
   * calculation nor the characteristics line of the dictamen reads them.
   */
  attributes?: ComparableAttribute[];
  /** "Justificación de los factores utilizados" for this comparable. */
  factorJustification?: string | null;
  /** Left out of the linear regression by the appraiser; it stays in the homologation. */
  regressionExcluded?: boolean;
  sourceName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  url: string | null;
  offerDate: string | null;
  /** Day the listing was consulted, YYYY-MM-DD; the form starts with today. */
  consultedOn?: string | null;
  /** Day the offer stops being valid: the day of consultation plus `validityMonths`, or the day typed before months existed. */
  validUntil?: string | null;
  /** "Vigencia" in months (1 to 12), from the day of consultation; the firm's months when the comparable is new. */
  validityMonths?: number | null;
  /** The listing as it was pasted ("Pegar anuncio"), kept as evidence. */
  listingText?: string | null;
  /** The location in parts; `location` stays the line the dictamen prints. */
  address?: ComparableAddress | null;
  /** "Proximidad urbana" of the SHF rules. */
  urbanProximity?: UrbanProximity | null;
  /** Sale or rent; missing, the one of the comparable type. */
  operationType?: OperationType | null;
  /** Decimal degrees; filled by hand until there is a map. */
  latitude?: number | null;
  longitude?: number | null;
  /**
   * Data of a built comparable for the search of the firm's base: its land
   * area (its `area` is the built or rentable one), bedrooms, bathrooms (½ for
   * a half bath) and type of construction. The calculation does not read them.
   */
  landArea?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  constructionType?: string | null;
  /** The master workbook's property facts (age, levels, parking, paving, position, unit basis); the calculation does not read them. */
  propertyDetails?: ComparablePropertyDetails | null;
  /** The master workbook's listing facts (id in the portal, currency, photo link, verification). */
  listingDetails?: ComparableListingDetails | null;
  /** The machine's data of a machinery comparable (marca, modelo, horómetro…); the calculation does not read them. */
  machinery?: ComparableMachineryDetails | null;
  photos: ComparablePhotoDto[];
  /** Read only: the comparable's number in the firm's base (formatComparableId), its screenshot and its review. */
  folio?: number | null;
  /** "Pantalla de referencia": the screenshot of the listing as it was when captured, apart from the photos. */
  screenshot?: ComparablePhotoDto | null;
  review?: ComparableReviewDto | null;
  /** Read only: "Fecha de alta / actualización" of its data, YYYY-MM-DD; it is valid six months from it (comparable-validity). */
  updatedOn?: string | null;
  factors: ComparableFactorDto[];
  /**
   * Formulas typed in its numeric fields ("area", "price", "frontage",
   * "depth", "frontCount") and in its factors ("factors.NEGOCIACION");
   * absent keeps the stored ones whose value did not change.
   */
  formulas?: CapturedFormulas;
};

/** Where a factor's formula is kept among the comparable's formulas. */
export const factorFormulaPath = (factor: { type: FactorType; key?: string | null }) => `factors.${factorKey(factor)}`;

/** The numbers of a comparable as its formulas name them: its fields, and its factors by key. */
export function comparableFormulaValues(comparable: Pick<ComparableDto, "area" | "price" | "frontage" | "depth" | "factors"> & { frontCount?: number | null }) {
  return {
    area: comparable.area,
    price: comparable.price,
    frontage: comparable.frontage,
    depth: comparable.depth,
    frontCount: comparable.frontCount ?? null,
    factors: Object.fromEntries(comparable.factors.map((factor) => [factorKey(factor), factor.value])),
  };
}

export type MarketSettingsDto = {
  comparableType: ComparableType;
  subjectArea: number | null;
  /** Lote tipo; used when the homologation is against it. */
  baseArea: number | null;
  surfacePower: number;
  adoptedUnitValue: number | null;
  /** General text of the justification of the factors, before the one of each comparable. */
  justification: string | null;
  additionalAmount: number;
  /** "Cálculo": the additional amount enters the value; missing, it does (as before). */
  additionalAmountInCalculation?: boolean;
  /** "Mostrar en dictamen": the line of the additional amount prints; missing, only when there is one. Never without "cálculo". */
  showAdditionalAmount?: boolean;
  factorSlots: FactorSlotConfig[];
  /** Excel ROUND digits of the value, the appraiser's choice; undefined keeps the default, null is no rounding. */
  rounding?: number | null;
  /**
   * Offer level observed in the market research, among the six options of the
   * format; kept for captures made before the options were editable. The mark
   * is `offerMark` from then on.
   */
  offerLevel?: OfferLevel | null;
  /** The options of the offer level grid, up to six; empty or missing, the six of the format. */
  offerLabels?: string[] | null;
  /** Index of the option observed; printed only once chosen. */
  offerMark?: number | null;
  /** Sentence above the grid; empty, the one of the format. */
  offerIntro?: string | null;
  /** Homologation against the lote tipo or the subject; missing, against the lote tipo when there is one. */
  homologationBasis?: HomologationBasis | null;
  /**
   * Frente and fondo of the basis, metres: "frente/fondo tipo en la zona"
   * against the lote tipo, the subject's own against the subject (often unknown
   * for irregular lots, so optional).
   */
  typicalFrontage?: number | null;
  typicalDepth?: number | null;
  /** The fields of the characteristics; missing, those of the format for the comparable type. */
  characteristicFields?: CharacteristicField[] | null;
  /** The subject's characteristics, beside the comparables', by field key. */
  subjectCharacteristics?: Record<string, string>;
  /** Whether the justification of the factors prints in the dictamen; it does unless turned off. */
  showFactorJustification?: boolean;
  /**
   * The name each comparable's justification prints with, by comparable id;
   * missing, «Comparable N». So it can be written by factor, «Negociación»,
   * «Zona»… (video 9.5, 04:20: «lo de comparable 1, que fuera editable»).
   */
  justificationLabels?: Record<string, string>;
  /**
   * How the justification is written: by comparable (absent, «Comparable 1…») or by factor, one text per
   * factor of the homologation («Negociación», «Zona»…), as his Excel's annex (video 9.5, 04:20: «yo lo trabajo
   * y es más fácil por factor… si lo quieren manejar por factor o por comparables»).
   */
  justificationBy?: "factor" | null;
  /** The text of each factor, by its key (`factorKey`), when written by factor. */
  factorJustifications?: Record<string, string>;
  /** "Homologación por el método de regresión lineal": a reference beside the mean and median; missing, not used. */
  regression?: MarketRegressionDto | null;
  /**
   * Whether the homologation table (the factors of each comparable) prints in
   * the dictamen; it does unless turned off. Off, the comparables, the
   * statistics and the value still print; the memoria de cálculo keeps it.
   */
  showHomologationTable?: boolean;
  /** Whether the note under the homologation table prints; it does unless turned off. */
  showHomologationNote?: boolean;
  /**
   * "Homologar": the comparables are homologated with their factors (as
   * always, when missing). Off, no factor applies: the statistics and the
   * adopted value come from the offers' unit values as captured, the
   * dictamen prints no homologation table, and the ±30 % check stays.
   */
  homologate?: boolean;
  /** The appraiser's own note under the homologation table; empty, the one of the format. */
  homologationNote?: string | null;
  /**
   * Which statistics of the homologation print in the dictamen and in what
   * order (video 5.3, 11:50); missing, the format's: the six of the dispersion
   * and the mean, without the median.
   */
  printedStatistics?: PrintedStatistics | null;
  /**
   * The names the appraiser gave the data of the card in this market (video
   * 8.9): the card and the columns of the tables read the same name; also the
   * names of the subject's area, the lote tipo, the frente and the fondo
   * ("spec.…"). Missing, the card's and the format's.
   */
  fieldLabels?: Record<string, string> | null;
  /** Data of the card shown as columns of the market's tables, by table, in the order added (video 8.9). */
  linkedColumns?: Partial<Record<"caracteristicas" | "ofertas" | "homologacion", string[]>> | null;
  /** Figures of the homologation typed over the ones it gives, by comparable (video 9.3, 25:08); their formulas, at "figures.<comparable>.<figure>". */
  figures?: MarketFigures | null;
  /** Formulas typed in the numeric fields ("subjectArea", "adoptedUnitValue"); absent keeps the stored ones whose value did not change. */
  formulas?: CapturedFormulas;
};

export type MarketFigures = Record<string, Partial<Record<HomologationFigure, number>>>;

/** The figures typed over as stored: numbers of the ones known; undefined when there are none. */
export function marketFiguresOf(stored: unknown): MarketFigures | undefined {
  if (typeof stored !== "object" || stored === null) return undefined;
  const rows = Object.entries(stored).flatMap(([id, row]) => {
    if (typeof row !== "object" || row === null) return [];
    const figures = HOMOLOGATION_FIGURES.flatMap((name) => {
      const value = (row as Record<string, unknown>)[name];
      return typeof value === "number" && Number.isFinite(value) ? [[name, value] as const] : [];
    });
    return figures.length ? [[id, Object.fromEntries(figures)] as const] : [];
  });
  return rows.length ? Object.fromEntries(rows) : undefined;
}

/** The settings with a figure of a comparable typed over, as a number or with its formula; taken back with nothing. */
export function withMarketFigure(settings: Pick<MarketSettingsDto, "figures" | "formulas">, comparableId: string, figure: HomologationFigure, typed: { value: number | null; formula: string | null }): Pick<MarketSettingsDto, "figures" | "formulas"> {
  const { [comparableId]: row = {}, ...others } = settings.figures ?? {};
  const { [figure]: _before, ...kept } = row;
  const next = typed.value === null ? kept : { ...kept, [figure]: typed.value };
  const path = `figures.${comparableId}.${figure}`;
  const { [path]: _formula, ...formulas } = settings.formulas ?? {};
  return {
    figures: Object.keys(next).length ? { ...others, [comparableId]: next } : others,
    formulas: typed.formula ? { ...formulas, [path]: typed.formula } : formulas,
  };
}

export type MarketCalculationDto = {
  settings: MarketSettingsDto;
  comparables: ComparableDto[];
  locked: boolean;
  /** The valuation's precision (decimals shown, calculating with them); missing, the behavior of before. */
  precision?: CalculationPrecision;
  /** The months a new comparable is valid for, the firm's; missing, six. */
  comparableValidityMonths?: number;
  /** The market has stored settings: its tab shows even without comparables. */
  configured?: boolean;
  /** «Fecha del avalúo» (YYYY-MM-DD), once captured: the age of a comparable from its year counts to it. */
  valuationDate?: string;
};

export function defaultMarketSettings(comparableType: ComparableType): MarketSettingsDto {
  return {
    comparableType,
    subjectArea: null,
    baseArea: null,
    surfacePower: 3,
    adoptedUnitValue: null,
    justification: null,
    additionalAmount: 0,
    factorSlots: DEFAULT_FACTOR_SLOTS,
    offerLevel: null,
    typicalFrontage: null,
    typicalDepth: null,
  };
}

/** What a stored comparable carries that its form does not send: its identity, its images and its review. */
export type ComparableReadOnlyKey = "id" | "reference" | "photos" | "folio" | "screenshot" | "review" | "updatedOn";

/** The form values of a stored comparable, to send it back with a change. */
export function comparableFormValues(comparable: ComparableDto): Omit<ComparableDto, ComparableReadOnlyKey> {
  const {
    id: _id, reference: _reference, photos: _photos, folio: _folio, screenshot: _screenshot, review: _review, updatedOn: _updatedOn, ...values
  } = comparable;
  return values;
}

/** The engine settings of a market calculation: the defaults with the rounding the appraiser chose and the valuation's precision. */
/**
 * The formula of each surface factor the homologation computes, by the
 * comparable's reference ("=(408/360)^(1/3)"), with the numbers the engine
 * uses; a factor written by the appraiser has none.
 */
export function surfaceFactorFormulas(dto: Pick<MarketCalculationDto, "settings" | "comparables">, precision?: CalculationPrecision | null): Map<string, string> {
  const input = toMarketEngineInput(dto);
  if (!input.ok) return new Map();
  const { subjectArea, baseArea, surfacePower, comparables } = input.input;
  const orientation = marketEngineConfig(dto.settings, precision).surfaceOrientation.market;
  return new Map(comparables
    .filter((comparable) => comparable.surfaceFactor === undefined)
    .map((comparable) => [comparable.id, surfaceFactorFormula(comparable.area, baseArea ?? subjectArea, surfacePower, orientation)]));
}

/**
 * The surface factor of a market in the appraiser's words, the same text the
 * editor shows, the dictamen prints and the memoria writes: against the
 * subject or against the lote tipo, as the market homologates.
 */
export function marketSurfaceFormula(settings: Pick<MarketSettingsDto, "comparableType" | "homologationBasis" | "baseArea" | "rounding">): string {
  return marketSurfaceFormulaText(marketEngineConfig(settings).surfaceOrientation.market, homologationBasisOf(settings) === "LOTE_TIPO");
}

export function marketEngineConfig(settings: Pick<MarketSettingsDto, "rounding">, precision?: CalculationPrecision | null): EngineConfig {
  const config = settings.rounding === undefined ? DEFAULT_ENGINE_CONFIG : withRounding(DEFAULT_ENGINE_CONFIG, { market: settings.rounding });
  return withPrecision(config, precision);
}

/** The statistics of a homologation that may print, in the format's order. */
export const MARKET_STATISTICS = ["offerMin", "offerMax", "initialDispersion", "min", "max", "dispersion", "mean", "median"] as const;
export type MarketStatistic = (typeof MARKET_STATISTICS)[number];

/**
 * A statistic the appraiser adds to the box (video 8.10, 06:02: «yo quiero
 * que haya uno que diga moda… u otro valor estadístico»): one of the usual
 * ones over the homologated unit values, or a formula of his own over them.
 */
export const EXTRA_STATISTIC_KINDS = ["mode", "stdev", "cv", "range", "count", "formula"] as const;
export type ExtraStatisticKind = (typeof EXTRA_STATISTIC_KINDS)[number];
export type ExtraStatistic = { id: string; label: string; kind: ExtraStatisticKind; formula?: string | null };
/** Keys of the statistics the appraiser adds: "custom:" and a short id. */
export const EXTRA_STATISTIC_KEY = /^custom:[a-z0-9-]{1,40}$/;
export const MAX_EXTRA_STATISTICS = 8;

/** A statistic of the box: one of the homologation's, or one the appraiser added. */
export type StatisticKey = MarketStatistic | `custom:${string}`;

/**
 * The appraiser's choice of statistics: all of them in the order chosen, the
 * ones left out of the dictamen, the names he gave them and the ones he added.
 */
export type PrintedStatistics = {
  order: StatisticKey[];
  hidden: StatisticKey[];
  labels?: Record<string, string>;
  extra?: ExtraStatistic[];
};

/** The mean and the median print beside the adopted value; the rest in the box of the dispersion. */
export const STATISTICS_BESIDE_ADOPTED: ReadonlySet<string> = new Set(["mean", "median"]);

/** The format's: every statistic, the median too (video 8.10, 00:16: «¿dónde me dejaron la mediana?»). */
const DEFAULT_PRINTED_STATISTICS: PrintedStatistics = { order: [...MARKET_STATISTICS], hidden: [] };

/** The choice of statistics with every statistic once, in the order chosen; missing, the format's. */
export function printedStatisticsOf(settings: Pick<MarketSettingsDto, "printedStatistics">): PrintedStatistics {
  const chosen = settings.printedStatistics;
  if (!chosen) return DEFAULT_PRINTED_STATISTICS;
  const extra = (chosen.extra ?? []).filter((item) => EXTRA_STATISTIC_KEY.test(item.id));
  const known = new Set<string>([...MARKET_STATISTICS, ...extra.map((item) => item.id)]);
  const order = [...new Set(chosen.order.filter((key) => known.has(key)))];
  return {
    order: [...order, ...[...MARKET_STATISTICS, ...extra.map((item) => item.id as StatisticKey)].filter((key) => !order.includes(key))],
    hidden: chosen.hidden.filter((key) => known.has(key)),
    ...(chosen.labels && Object.keys(chosen.labels).length ? { labels: chosen.labels } : {}),
    ...(extra.length ? { extra } : {}),
  };
}

/** The statistics that print, in their order. */
export function shownStatistics(settings: Pick<MarketSettingsDto, "printedStatistics">): StatisticKey[] {
  const { order, hidden } = printedStatisticsOf(settings);
  return order.filter((key) => !hidden.includes(key));
}

/**
 * Whether the market homologates its comparables: always (video 8.10, 03:25:
 * «homologar siempre homologa»). The factors are the homologation table's
 * columns, so a factor not wanted is a column taken out; a capture saved
 * with «Homologar» off homologates again with the factors it kept.
 */
export const homologatesOf = (_settings: Pick<MarketSettingsDto, "homologate">) => true;

/** Whether the dictamen prints the homologation table: only when the market homologates and the table was not left out. */
export const printsHomologationTable = (settings: Pick<MarketSettingsDto, "homologate" | "showHomologationTable">) =>
  homologatesOf(settings) && settings.showHomologationTable !== false;

/** The additional amount the value takes: none when the appraiser left it out of the calculation. */
export const additionalAmountOf = (settings: Pick<MarketSettingsDto, "additionalAmount" | "additionalAmountInCalculation">) =>
  (settings.additionalAmountInCalculation === false ? 0 : settings.additionalAmount);

/** Whether the dictamen prints the line of the additional amount: only marked, and only when it is in the calculation. */
export const printsAdditionalAmount = (settings: Pick<MarketSettingsDto, "additionalAmount" | "additionalAmountInCalculation" | "showAdditionalAmount">) =>
  settings.additionalAmountInCalculation !== false && (settings.showAdditionalAmount ?? settings.additionalAmount > 0);

/** Whether the box has the line of the additional amount while it is captured: printed or not, it is there while it counts. */
export const writesAdditionalAmount = (settings: Pick<MarketSettingsDto, "additionalAmount" | "additionalAmountInCalculation" | "showAdditionalAmount">) =>
  settings.additionalAmountInCalculation !== false && (settings.showAdditionalAmount === true || settings.additionalAmount > 0);

/** The rows of the boxes of a homologation: the additional amount's, and each statistic's. */
export const ADDITIONAL_AMOUNT_ROW = "valor.adicional";
export const marketStatisticRowKey = (key: StatisticKey) => `${STATISTICS_BESIDE_ADOPTED.has(key) ? "valores" : "dispersion"}.${key}`;

/**
 * A comparable enters the calculation once it has a positive area and price
 * in pesos: one in dollars needs its exchange rate (comparable-currency).
 */
export function isComparableComplete(comparable: Pick<ComparableDto, "area" | "price" | "listingDetails">) {
  return (comparable.area ?? 0) > 0 && (priceInPesos(comparable) ?? 0) > 0;
}

/** The comparable's capture of a factor of the homologation. */
export const findFactor = (comparable: Pick<ComparableDto, "factors">, slot: Pick<FactorSlotConfig, "type" | "key">) =>
  comparable.factors.find((factor) => factorKey(factor) === factorKey(slot));

/** The value a captured factor takes: subject / comparable rating, its own value, or 1 when not captured. */
export const factorValue = (factor: ComparableFactorDto | undefined) =>
  factor?.subjectRating && factor.comparableRating ? factor.subjectRating / factor.comparableRating : factor?.value ?? 1;

function capturedFactor(slot: FactorSlotConfig, factor: ComparableFactorDto | undefined): CapturedFactor {
  const base = { key: factorKey(slot), label: slot.label };
  if (factor?.subjectRating && factor.comparableRating) {
    return { ...base, subjectRating: factor.subjectRating, comparableRating: factor.comparableRating };
  }
  // A factor the appraiser has not captured does not change the value.
  return { ...base, value: factor?.value ?? 1 };
}

/** The surface factor the appraiser typed for a comparable, instead of the formula. */
function typedSurfaceFactor(comparable: ComparableDto) {
  const value = comparable.factors.find((factor) => factor.type === "SUPERFICIE")?.value;
  return value && value > 0 ? { surfaceFactor: value } : {};
}

/** Engine input, or the reason the calculation cannot run yet. */
export function toMarketEngineInput(dto: Pick<MarketCalculationDto, "settings" | "comparables">):
  | { ok: true; input: MarketApproachInput }
  | { ok: false; reason: string } {
  const { settings } = dto;
  if (!settings.subjectArea || settings.subjectArea <= 0) {
    return { ok: false, reason: "Captura la superficie del sujeto." };
  }
  if (!(settings.surfacePower > 0)) return { ok: false, reason: "La potencia n debe ser mayor que cero." };
  const complete = dto.comparables.filter(isComparableComplete);
  if (!complete.length) return { ok: false, reason: "Captura al menos un comparable con superficie y precio." };

  // Without homologation every factor is 1: the homologated value is the offer's unit value.
  const homologated = homologatesOf(settings);
  const comparables: ComparableInput[] = complete.map((comparable) => ({
    id: String(comparable.reference),
    // An offer in dollars enters with its pesos at the rate the appraiser wrote.
    price: priceInPesos(comparable) as number,
    area: comparable.area as number,
    factors: homologated
      ? settings.factorSlots.map((slot): FactorSlot => (slot.type === "SUPERFICIE" ? SURFACE_SLOT : capturedFactor(slot, findFactor(comparable, slot))))
      : [],
    ...(homologated ? typedSurfaceFactor(comparable) : { surfaceFactor: 1 }),
    ...(homologated && settings.figures?.[comparable.id] ? { typed: settings.figures[comparable.id] } : {}),
  }));
  return {
    ok: true,
    input: {
      subjectArea: settings.subjectArea,
      // Against the subject the lote tipo is left out, even when one was captured before.
      ...(settings.baseArea && homologationBasisOf(settings) === "LOTE_TIPO" ? { baseArea: settings.baseArea } : {}),
      surfacePower: settings.surfacePower,
      comparables,
      ...(settings.adoptedUnitValue ? { adoptedUnitValue: settings.adoptedUnitValue } : {}),
      additionalAmount: additionalAmountOf(settings),
    },
  };
}
