import { withHeaderFieldsLinked, withLinkedHeaderFields } from "@/features/valuations/services/caratula-company-header";
import { applyValuationFormulas } from "@/features/valuations/services/valuation-formulas";
import type { EditorSnapshot } from "./editor-history";

/**
 * What a change of the document leaves once everything that follows it has
 * followed: the concepts linked to a field of the carátula, the formulas, and
 * the field linked to a concept. Every change of the editor goes through it.
 */
export function settledSnapshot(current: EditorSnapshot, updated: EditorSnapshot): EditorSnapshot {
  const computed = updated.sections === current.sections && updated.caratula === current.caratula
    ? updated
    : { ...updated, sections: settledSections(current, updated) };
  return { ...computed, caratula: withLinkedHeaderFields(current, computed) };
}

function settledSections(current: EditorSnapshot, updated: EditorSnapshot) {
  const linked = withHeaderFieldsLinked(current, updated);
  return linked === current.sections ? linked : applyValuationFormulas(linked);
}
