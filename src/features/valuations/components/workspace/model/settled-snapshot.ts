import { withHeaderFieldsLinked, withLinkedHeaderFields } from "@/features/valuations/services/caratula-company-header";
import { withCellLinksFollowed } from "@/features/valuations/services/cell-links";
import { withArrangedPhotos } from "@/features/valuations/services/photo-layout";
import { applyValuationFormulas } from "@/features/valuations/services/valuation-formulas";
import type { EditorSnapshot } from "./editor-history";

/**
 * What a change of the document leaves once everything that follows it has
 * followed: the concepts linked to a field of the carátula, the formulas, the
 * cells linked to a datum (cell-links.ts), and the field linked to a concept.
 * A block of the subject's photographs new to the editor takes the rows it
 * prints (photo-layout.ts, `arrangedPhotoBlock`). Every change of the editor goes through it.
 */
export function settledSnapshot(current: EditorSnapshot, updated: EditorSnapshot): EditorSnapshot {
  const computed = updated.sections === current.sections && updated.caratula === current.caratula
    ? updated
    : { ...updated, sections: settledSections(current, updated) };
  return { ...computed, caratula: withLinkedHeaderFields(current, computed) };
}

function settledSections(current: EditorSnapshot, updated: EditorSnapshot) {
  const linked = withHeaderFieldsLinked(current, updated);
  const computed = linked === current.sections ? linked : applyValuationFormulas(linked);
  return withArrangedPhotos(withCellLinksFollowed(computed, updated.caratula.firmas ?? []));
}
