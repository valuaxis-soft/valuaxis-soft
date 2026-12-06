/**
 * The types a concept can be made with, or changed to, in every section:
 * what "+ Concepto" offers and what "Tipo de dato" of the ⋮ menu lists.
 * "Porcentaje" is not a type of its own: it is a number whose unit is "%".
 *
 * Pure: no React, no side effects.
 */
import { DEFAULT_FORMULA_DISPLAY } from "./formula-notation";
import type { Concept, ConceptCreationKind, ConceptType } from "../model";

export type ConceptTypeOption = { kind: ConceptCreationKind; label: string };

/**
 * What "+ Concepto" offers, in this order, and what "Tipo de dato" of the ⋮
 * and right-click menus changes a concept to: every type, the paragraph too
 * (a paragraph inserted by mistake turns into a text, and back).
 */
export const CONCEPT_CREATION_OPTIONS: readonly ConceptTypeOption[] = [
  { kind: "text", label: "Texto" },
  { kind: "longText", label: "Texto largo" },
  // A text with no concept label, printed from edge to edge.
  { kind: "paragraph", label: "Párrafo" },
  { kind: "number", label: "Número" },
  { kind: "currency", label: "Moneda" },
  { kind: "percent", label: "Porcentaje" },
  { kind: "date", label: "Fecha" },
  { kind: "phone", label: "Teléfono" },
  { kind: "url", label: "Url" },
  // One of the options the appraiser writes (the state of conservation, the use…).
  { kind: "list", label: "Lista" },
];


const TYPE_LABELS: Record<ConceptType, string> = {
  text: "Texto",
  date: "Fecha",
  phone: "Teléfono",
  email: "Correo",
  number: "Número",
  currency: "Moneda",
  measurement: "Medida",
  longText: "Texto largo",
  url: "Vínculo / URL",
  paragraph: "Párrafo",
  list: "Lista",
};

/** «Fórmula» of «Agregar»: shown, never calculated; not a type a concept changes to. */
export const FORMULA_KIND_LABEL = "Fórmula";

export function conceptTypeLabel(type: ConceptType | undefined) {
  return TYPE_LABELS[type ?? "text"];
}

/** The type and format a concept is created with for a kind of "+ Concepto". */
export function conceptCreationPreset(kind?: ConceptCreationKind): Pick<Concept, "type" | "valueFormat" | "options" | "formulaDisplay"> {
  if (kind === "formula") return { type: "paragraph", formulaDisplay: DEFAULT_FORMULA_DISPLAY };
  if (kind === "percent") return { type: "number", valueFormat: "percent" };
  if (kind === "list") return { type: "list", options: [] };
  // «Moneda» is pesos as written legally, «$1,000.00 M.N.» (R2 of 6 Dec 2026).
  if (kind === "currency") return { type: "currency", valueFormat: "mxn-mn" };
  return { type: kind };
}

/** The kind "Tipo de dato" shows for the concept: a number in % reads as "Porcentaje". */
export function conceptDataTypeValue(concept: Pick<Concept, "type" | "valueFormat">): ConceptCreationKind {
  const type = concept.type ?? "text";
  if (type === "number" && concept.valueFormat === "percent") return "percent";
  // Older types with no option of their own read as the closest one offered.
  if (type === "measurement") return "number";
  if (type === "email") return "text";
  return type;
}

const isCreationKind = (value: string): value is ConceptCreationKind =>
  CONCEPT_CREATION_OPTIONS.some((option) => option.kind === value);

/**
 * The patch that changes a concept to another kind. The value stays as
 * written; a number keeps its unit unless it was the "%" of a percentage,
 * and a list starts with no options.
 */
export function conceptDataTypePatch(concept: Pick<Concept, "type" | "valueFormat" | "options">, kind: string): Partial<Concept> {
  if (!isCreationKind(kind)) return {};
  const preset = conceptCreationPreset(kind);
  const keepsUnit = (preset.type === "number" || preset.type === "currency") && concept.valueFormat !== "percent";
  return {
    type: preset.type,
    // An amount keeps its money mark (M.N. or MXN); anything else turned «Moneda» takes M.N.
    valueFormat: preset.type === "currency" && (concept.valueFormat === "mxn" || concept.valueFormat === "mxn-mn")
      ? concept.valueFormat
      : preset.valueFormat ?? (keepsUnit ? concept.valueFormat : undefined),
    options: preset.type === "list" ? concept.options ?? [] : undefined,
  };
}

/**
 * What the title field of a concept shows, gray, while it is empty: what
 * the concept is (video 9.8, 07:20: «todo lo que está así… debe ser nada más
 * indicativo»). It is never written in the concept nor printed.
 */
export function conceptTitlePlaceholder(concept: Pick<Concept, "type" | "valueFormat">): string {
  switch (concept.type) {
    case "date": return "Fecha";
    case "phone": return "Teléfono";
    case "email": return "Correo";
    default: return concept.valueFormat === "percent" ? "Porcentaje" : "Nuevo concepto";
  }
}
