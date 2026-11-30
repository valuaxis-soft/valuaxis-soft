/**
 * The sections the system has ready, with their structure and their
 * calculation, as «+ Sección» offers them (video 8.16, 26:46: «si yo elimino,
 * ¿cómo la vuelvo a recuperar?»). A valuation has one of each: one already in
 * it is said to be there, one the appraiser deleted or hid comes back as he
 * left it, and one the document does not have takes its template.
 *
 * Pure: no React, no requests.
 */
import type { AppSection } from "../model";
import { getInitialSectionTemplate } from "../sections";
import { findSectionDefinition, getCanonicalSectionKey, getOrderedValuationSections, type ValuationSectionKey } from "../sections/section-registry";
import { restoreSection } from "./section-edit-operations";

/** Whether a ready section is in the valuation: shown, hidden («Ocultar»), deleted, or not there at all. */
export type PrebuiltSectionState = "present" | "hidden" | "removed" | "missing";

export type PrebuiltSection = {
  key: ValuationSectionKey;
  /** Its name in this valuation, or the system's. */
  title: string;
  state: PrebuiltSectionState;
  /** Null when the document does not have it. */
  sectionId: string | null;
};

const sectionOf = (sections: readonly AppSection[], key: ValuationSectionKey) =>
  sections.find((section) => !section.custom && getCanonicalSectionKey(section.id) === key);

/** Every ready section, in the order of the document's registry, and whether the valuation has it. */
export function prebuiltSections(sections: readonly AppSection[]): PrebuiltSection[] {
  return getOrderedValuationSections().map(({ key, label }) => {
    const section = sectionOf(sections, key);
    return {
      key,
      title: section?.title || label,
      state: !section ? "missing" : section.removed ? "removed" : section.enabled === false ? "hidden" : "present",
      sectionId: section?.id ?? null,
    };
  });
}

/** What «+ Sección» says of a ready section. */
export const PREBUILT_SECTION_NOTES: Record<PrebuiltSectionState, string> = {
  present: "Ya está en el avalúo. Clic para ir a ella.",
  hidden: "Está en el avalúo, oculta. Clic para mostrarla.",
  removed: "La eliminaste: vuelve con su estructura y los datos de su cálculo.",
  missing: "Se agrega con su estructura y su cálculo.",
};

/** A section brought back with nothing inside (its blocks were deleted too) takes the structure of its template. */
function withTemplateBlocks(section: AppSection, kind?: string | null, essence?: string | null): AppSection {
  if (section.blocks.length) return section;
  const template = getInitialSectionTemplate(section.id, kind, essence);
  return template ? { ...section, blocks: template.blocks } : section;
}

/**
 * The document with the ready section in it, shown; and its id, to open it.
 * The array is the same reference when it was already there.
 */
export function withPrebuiltSection(
  sections: AppSection[],
  key: ValuationSectionKey,
  kind?: string | null,
  essence?: string | null,
): { sections: AppSection[]; sectionId: string | null } {
  const existing = sectionOf(sections, key);
  if (existing) {
    if (!existing.removed && existing.enabled !== false) return { sections, sectionId: existing.id };
    const shown = existing.removed ? restoreSection(sections, existing.id) : sections.map((item) => (item === existing ? { ...item, enabled: true } : item));
    return {
      sections: shown.map((section) => (section.id === existing.id ? withTemplateBlocks(section, kind, essence) : section)),
      sectionId: existing.id,
    };
  }
  const template = getInitialSectionTemplate(key, kind, essence);
  if (!template) return { sections, sectionId: null };
  // At its place among the ready ones: before the first that goes after it.
  const order = findSectionDefinition(key)?.order ?? Number.MAX_SAFE_INTEGER;
  const before = sections.findIndex((section) => !section.custom && (findSectionDefinition(section.id)?.order ?? -1) > order);
  const at = before === -1 ? sections.length : before;
  return { sections: [...sections.slice(0, at), template, ...sections.slice(at)], sectionId: template.id };
}
