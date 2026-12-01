/**
 * «Textos que se lleva la plantilla» (30 Nov 2026): the appraiser chooses, in
 * «Guardar como plantilla» and in the template's editor, which of his long
 * texts and paragraphs outside Consideraciones start the valuations made with
 * the template. One that mentions the applicant, the owner, the client, the
 * address, the folio or an amount of its valuation is marked «parece del
 * cliente» and is not chosen for him; the rest are (his declarations and
 * observations, as since 2 Nov).
 *
 * A template saved before that choice does not say whose its texts are: they
 * still travel, and the valuation made with it lists them until they are
 * reviewed (`inheritedTexts` of its carátula section).
 *
 * Pure: no React, no side effects.
 */
import type { AppSection } from "../model";
import { clientReason, type ClientFacts } from "./client-facts";
import { blockDisplayName } from "./cover-lines";
import { writtenTexts } from "./document-template";
import { stripTextMarks } from "./text-marks";

export type TemplateText = {
  /** «section/concept», as DocumentTemplateContent.valuationTexts names it. */
  key: string;
  sectionId: string;
  conceptId: string;
  /** «XV. Conclusión › Consideraciones del valuador». */
  place: string;
  text: string;
  /** Why it seems the client's; null when it does not. */
  client: string | null;
};

/** The texts to choose from, in the order of the document; those of a section taken out are not offered and do not travel. */
export function templateTexts(sections: readonly AppSection[], facts: ClientFacts): TemplateText[] {
  const places = new Map<string, string>();
  for (const section of sections) {
    const name = section.title || section.label || section.id;
    for (const block of section.blocks) {
      for (const concept of block.concepts) places.set(`${section.id}/${concept.id}`, `${name} › ${blockDisplayName(section, block, concept) || "Bloque"}`);
      for (const apartado of block.apartados) for (const concept of apartado.concepts) places.set(`${section.id}/${concept.id}`, `${name} › ${apartado.title || block.title || "Subbloque"}`);
    }
  }
  return writtenTexts(sections.filter((section) => !section.removed)).map(({ key, value, sectionId, conceptId }) => {
    const text = stripTextMarks(value).replace(/\s+/g, " ").trim();
    return { key, sectionId, conceptId, place: places.get(key) ?? sectionId, text, client: clientReason(value, facts) };
  });
}

/** The ones chosen to begin with: all but those that seem the client's. */
export const proposedTexts = (texts: readonly TemplateText[]) => texts.filter((text) => text.client === null).map((text) => text.key);

/* ------------------------------------------------------------------ */
/*  Valuations made with a template of before                          */
/* ------------------------------------------------------------------ */

/** A short mark of a text (FNV-1a): whether it is still as it arrived. */
function textMark(text: string): string {
  let hash = 0x811c9dc5;
  for (const letter of text.replace(/\s+/g, " ").trim()) hash = Math.imul(hash ^ letter.codePointAt(0)!, 0x01000193);
  return (hash >>> 0).toString(36);
}

/** The texts a new valuation takes from a template that does not say whose they are, with their marks; undefined when there are none. */
export function inheritedTextsOf(sections: readonly AppSection[]): Record<string, string> | undefined {
  const texts = writtenTexts(sections);
  return texts.length ? Object.fromEntries(texts.map((text) => [text.key, textMark(text.value)])) : undefined;
}

/** The inherited texts still to review: the ones nobody rewrote or deleted since. */
export function textsToReview(sections: readonly AppSection[]): TemplateText[] {
  const inherited = sections.find((section) => section.id === "caratula")?.inheritedTexts;
  if (!inherited) return [];
  const unchanged = new Set(writtenTexts(sections).filter((text) => inherited[text.key] === textMark(text.value)).map((text) => text.key));
  return templateTexts(sections, { names: [], places: [], folios: [] }).filter((text) => unchanged.has(text.key));
}

/** The document with these texts reviewed; without `keys`, the notice dismissed. */
export function withTextsReviewed(sections: AppSection[], keys?: readonly string[]): AppSection[] {
  return sections.map((section) => {
    if (section.id !== "caratula" || !section.inheritedTexts) return section;
    const left = keys ? Object.fromEntries(Object.entries(section.inheritedTexts).filter(([key]) => !keys.includes(key))) : {};
    const { inheritedTexts: _reviewed, ...rest } = section;
    return Object.keys(left).length ? { ...rest, inheritedTexts: left } : rest;
  });
}
