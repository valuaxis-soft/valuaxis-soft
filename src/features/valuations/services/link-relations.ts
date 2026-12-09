/**
 * One way to change what a concept is linked to, whatever it is linked to
 * (video 9.7, 09:21–11:01): another concept (the blue and green chains), a
 * signer of the carátula, the calculation, or a date of the page header.
 * The popover of every link offers the same «Relación» choices and
 * «Seleccionar conceptos» applies them to many concepts at once. A choice
 * that means nothing for a kind of link stays visible, disabled, saying why.
 *
 * Also the search the editor's lists of concepts share: it ignores accents
 * and capitals («cedula» finds «Cédula profesional»).
 *
 * Pure: no React, no side effects.
 */
import type { Concept } from "../model";
import { changeExistingConceptRelation, conceptLinkIndicator, type ExistingConceptRelationMode } from "../concept-links";
import { normalizeConceptTitle } from "./concept-title";
import { SIGNER_DATUM_LABELS, SIGNER_DATA, followsSigners, type SignerDatum } from "./document-signers";
import { HEADER_DATE_LABELS } from "./header-dates";

/** Text as a search compares it: without accents nor capitals, its spaces folded. */
export function searchableText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Whether `text` holds every word of `search`, accents and capitals aside; an empty search matches all. */
export function matchesSearch(text: string, search: string): boolean {
  const words = searchableText(search).split(" ").filter(Boolean);
  if (!words.length) return true;
  const haystack = searchableText(text);
  return words.every((word) => haystack.includes(word));
}

/**
 * The concepts a search of the editor lists (video 10.4, 05:20: «frente»
 * offered definitions that only say the word): those that hold every word of
 * `search` in their title, their datum or their place, the ones with all of
 * them in the title first, each group in document order. «Usar concepto
 * existente» and «Vincular con…» list this way; «Buscar valor» reads the
 * words the same way and groups what it finds by section.
 */
export function rankedBySearch<T>(items: readonly T[], search: string, text: (item: T) => { title: string; rest: string }): T[] {
  const ranked = items.flatMap((item, order) => {
    const { title, rest } = text(item);
    if (!matchesSearch(`${title} ${rest}`, search)) return [];
    return [{ item, order, rank: matchesSearch(title, search) ? 0 : 1 }];
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.order - b.order).map(({ item }) => item);
}

/** What a concept is linked to. «calculation» covers the signers' data, which the calculation layer writes. */
export type LinkKind = "concept" | "calculation" | "headerDate" | "none";

/** The choices of «Relación», in the order the popover shows them. */
export const RELATION_MODES = ["full", "value", "copyConcept", "copyValue", "unlink"] as const satisfies readonly ExistingConceptRelationMode[];
export type RelationMode = (typeof RELATION_MODES)[number];

export const RELATION_LABELS: Record<RelationMode, string> = {
  full: "Vincular concepto",
  value: "Vincular solo dato",
  copyConcept: "Copiar concepto",
  copyValue: "Copiar solo dato",
  unlink: "Desvincular",
};

type Calculated = (concept: Concept) => boolean;

/** What the concept is linked to now. A concept unlinked from the calculation is no longer linked. */
export function conceptLinkKind(concept: Concept, concepts: Concept[], isCalculated: Calculated = followsSigners): LinkKind {
  if (concept.type === "date" && concept.headerDate) return "headerDate";
  if (isCalculated(concept) && !concept.calculationUnlinked) return "calculation";
  return conceptLinkIndicator(concept, concepts) === "none" ? "none" : "concept";
}

/**
 * Why each choice cannot apply to this kind of link; a choice missing from
 * the result applies. The current one of a header date or a calculation is
 * «Vincular solo dato»: the datum follows it, the title is the concept's.
 */
export function unavailableRelations(kind: LinkKind): Partial<Record<RelationMode, string>> {
  switch (kind) {
    case "headerDate":
      return { full: "Una fecha vinculada sigue solo la fecha del encabezado; su título es suyo." };
    case "calculation":
      return { full: "Este dato sigue a la carátula o al cálculo; su título es suyo y no se vincula." };
    case "none":
      return Object.fromEntries(RELATION_MODES.map((mode) => [mode, "Este concepto no está vinculado."]));
    default:
      return {};
  }
}

function signerDatumOf(concept: Concept): SignerDatum | null {
  const datum = concept.calculationKey?.startsWith("signer:") ? concept.calculationKey.split(":")[2] : undefined;
  return SIGNER_DATA.includes(datum as SignerDatum) ? (datum as SignerDatum) : null;
}

/** One concept with the relation applied; `concepts` is the whole document, for the links between concepts. */
function withRelation(concepts: Concept[], concept: Concept, mode: RelationMode, isCalculated: Calculated): Concept[] {
  const kind = conceptLinkKind(concept, concepts, isCalculated);
  if (unavailableRelations(kind)[mode]) return concepts;
  const replace = (next: Concept) => concepts.map((item) => (item.id === concept.id ? next : item));
  if (kind === "concept") return changeExistingConceptRelation(concepts, concept.id, mode);
  if (mode === "value") return concepts;
  if (kind === "headerDate") {
    const { headerDate, ...rest } = concept;
    // «Copiar concepto» keeps the header's name for it, as copying another concept takes its title.
    return replace(mode === "copyConcept" && headerDate ? { ...rest, label: normalizeConceptTitle(capitalized(HEADER_DATE_LABELS[headerDate])) } : rest);
  }
  // Linked to a signer or to the calculation: it keeps its datum and stops following it.
  const datum = signerDatumOf(concept);
  return replace({
    ...concept,
    ...(mode === "copyConcept" && datum ? { label: SIGNER_DATUM_LABELS[datum] } : {}),
    calculationUnlinked: true,
  });
}

const capitalized = (text: string) => text.replace(/^(la |el )/i, "").replace(/^\p{L}/u, (letter) => letter.toUpperCase());

/**
 * The relation applied to every chosen concept that is linked, in one pass
 * («Seleccionar conceptos»). Those not linked, or whose link the choice does
 * not apply to, stay as they are.
 */
export function applyRelationToConcepts(concepts: Concept[], conceptIds: readonly string[], mode: RelationMode, isCalculated: Calculated = followsSigners): Concept[] {
  return conceptIds.reduce((current, id) => {
    const concept = current.find((item) => item.id === id);
    return concept ? withRelation(current, concept, mode, isCalculated) : current;
  }, concepts);
}

/** How many of the chosen concepts the relation would change: the bar says it and disables a choice that changes none. */
export function relationApplies(concepts: Concept[], conceptIds: readonly string[], mode: RelationMode, isCalculated: Calculated = followsSigners): number {
  return conceptIds.filter((id) => {
    const concept = concepts.find((item) => item.id === id);
    if (!concept) return false;
    const kind = conceptLinkKind(concept, concepts, isCalculated);
    if (unavailableRelations(kind)[mode]) return false;
    return !(kind !== "concept" && mode === "value");
  }).length;
}
