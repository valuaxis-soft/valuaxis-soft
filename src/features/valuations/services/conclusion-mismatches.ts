/**
 * Figures of the document that do not say what the calculation says (video
 * 8.16, 08:55–09:30: the cost approach was 8,510,000 and the conclusion
 * printed 8,530,000, with a value and its words that did not match). They are
 * listed where the valuer sees them and before concluding or previewing:
 * the system warns, it never changes nor blocks what he wrote.
 *
 * Pure: no React, no side effects.
 */
import {
  CONCLUSION_KEYS,
  caratulaConclusionValues,
  conceptAmount,
  conceptCalculationKey,
  conclusionExpectedOf,
  conclusionValues,
  withWordsOfPrintedValue,
  type ConclusionConceptValue,
} from "../calculation/conclusion-document";
import { canConclude, conclusionEngineConfig, conclusionInput, type ConclusionCalculationDto } from "../calculation/conclusion-types";
import { resolveEffectiveConcept } from "../concept-links";
import { amountInWords } from "../engine/amount-in-words";
import { concludeValue } from "../engine/conclusion";
import type { AppSection, CaratulaFormData, Concept } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { formatConceptValueForDocument, formatMoneyForDocument } from "./concept-value-format";
import { isJointSignature, isSignatureConcept, signatureSignerOf } from "./document-signers";
import { withSignatureIds } from "./valuation-signatures";

const sameWords = (left: string, right: string) => {
  const letters = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return letters(left) === letters(right);
};

/** What the calculation gives, as it prints. */
export function expectedText(expected: ConclusionConceptValue): string {
  return typeof expected === "string" ? expected : formatMoneyForDocument(expected.amount, { legalTender: expected.valueFormat === "mxn-mn" });
}

/** Whether the concept says what the calculation gives: the same figure, or the same words. */
export function sameAsExpected(concept: Pick<Concept, "value">, expected: ConclusionConceptValue): boolean {
  if (typeof expected === "string") return sameWords(concept.value, expected);
  const figure = conceptAmount(concept.value);
  return figure !== null && Math.abs(figure - expected.amount) < 0.005;
}

export type ConclusionMismatch = {
  sectionId: string;
  /** The concept to link again; null where there is none (the carátula's value, a signature that is missing). */
  conceptId: string | null;
  text: string;
};

/** What the calculation gives each concept of the conclusion now, by key (the rows of the resumen by their id); empty when it cannot conclude. */
export function conclusionExpectedValues(sections: readonly AppSection[], calculation: ConclusionCalculationDto | null): Record<string, ConclusionConceptValue> {
  if (!calculation || !canConclude(calculation)) return {};
  const result = concludeValue(conclusionInput(calculation), conclusionEngineConfig(calculation));
  const values = conclusionValues(calculation, result);
  const conclusion = sections.find((section) => !section.removed && getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  return { ...(conclusion ? withWordsOfPrintedValue(conclusion, values) : values), ...caratulaConclusionValues(result) };
}

/** «$8,260,000.00 M.N.» already ends its sentence. */
const sentence = (text: string) => (text.endsWith(".") ? text : `${text}.`);

const named = (label: string) => `«${label.trim().replace(/:$/, "") || "Sin título"}»`;

/** The contradictions of the document with the calculation of its conclusion; none while nothing is contradictory. */
export function conclusionMismatches(
  sections: readonly AppSection[],
  caratula: Pick<CaratulaFormData, "valorTotal" | "valorConLetra" | "firmas">,
  calculation: ConclusionCalculationDto | null,
): ConclusionMismatch[] {
  const conclusion = sections.find((section) => section.enabled !== false && !section.removed && getCanonicalSectionKey(section.id) === "CONCLUSIONES");
  if (!conclusion) return [];
  const everyConcept = sections.flatMap((section) => section.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]));
  const printed = conclusion.blocks.filter((block) => block.enabled !== false)
    .flatMap((block) => [block, ...block.apartados.filter((apartado) => apartado.enabled !== false)])
    .flatMap((container) => container.concepts)
    .filter((concept) => concept.enabled !== false)
    .map((concept) => resolveEffectiveConcept(concept, everyConcept));
  const expected = conclusionExpectedValues(sections, calculation);
  const mismatches: ConclusionMismatch[] = [];

  for (const concept of printed) {
    if (!concept.calculationUnlinked) continue;
    const value = conclusionExpectedOf(concept, expected);
    if (value === null || sameAsExpected(concept, value)) continue;
    const says = formatConceptValueForDocument(concept) || concept.value.trim() || "nada";
    mismatches.push({
      sectionId: conclusion.id,
      conceptId: concept.id,
      text: conceptCalculationKey(concept) === CONCLUSION_KEYS.words
        ? `${named(concept.label)} dice ${says}; el valor concluido, con letra, es ${sentence(expectedText(value))}`
        : `${named(concept.label)} dice ${says}; el cálculo da ${sentence(expectedText(value))}`,
    });
  }

  // The carátula prints its value and its words from the calculation; both must be the conclusion's.
  const concluded = printed.find((concept) => conceptCalculationKey(concept) === CONCLUSION_KEYS.value);
  const total = conceptAmount(caratula.valorTotal);
  const figure = concluded ? conceptAmount(concluded.value) : null;
  const caratulaId = sections.find((section) => getCanonicalSectionKey(section.id) === "CARATULA")?.id ?? conclusion.id;
  if (total !== null && figure !== null && Math.abs(total - figure) >= 0.005) {
    mismatches.push({ sectionId: caratulaId, conceptId: null, text: `La carátula imprime ${formatMoneyForDocument(total)} y la conclusión ${formatMoneyForDocument(figure)}.` });
  }
  if (total !== null && total >= 0 && caratula.valorConLetra.trim() && !sameWords(caratula.valorConLetra, amountInWords(total))) {
    mismatches.push({ sectionId: caratulaId, conceptId: null, text: `La cifra con letra de la carátula no corresponde a ${formatMoneyForDocument(total)}.` });
  }

  // Signatures of their own: whoever signs the carátula and has none in the conclusion.
  const signatures = printed.filter(isSignatureConcept);
  if (signatures.length && !signatures.some(isJointSignature)) {
    const placed = new Set(signatures.map(signatureSignerOf));
    for (const signature of withSignatureIds(caratula.firmas)) {
      if (placed.has(signature.id) || !signature.name.trim()) continue;
      mismatches.push({ sectionId: conclusion.id, conceptId: null, text: `${signature.name.trim()} firma en la carátula y no en la conclusión («Agregar → Firma»).` });
    }
  }
  return mismatches;
}
