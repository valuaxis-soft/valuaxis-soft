import type { AppSection, Block } from "@/features/valuations/model";
import { ensureTerrenoSections } from "@/features/valuations/sections/terreno";
import { blockPrintsNothing, isEmptyAnnex } from "@/features/valuations/services/hidden-content";
import { annexLabel, sectionDocumentRole } from "@/features/valuations/services/document-structure";
import { titlePrints } from "@/features/valuations/services/block-title";
import { isComparableFichasBlock } from "@/features/valuations/services/photo-layout";
import {
  blockLeftOutOfReport,
  excludedReportApproaches,
  sectionLeftOutOfReport,
} from "@/features/valuations/services/report-approaches";

export function normalizeEditorSections(sections: AppSection[]) {
  return ensureTerrenoSections(
    resequenceSections(sections),
  );
}

/**
 * Name shown in tabs, the sections menu and headings. Hidden sections have no
 * number (numbering skips them) and their stored label is only the section
 * key. A chapter whose blocks print several numerals shows them all, first to
 * last («VII–VIII. ENF. COSTOS»), as the dictamen prints them: with only the
 * first, the menu read VII and then IX, as if VIII were missing (video 9.2).
 */
export function sectionDisplayName(section: Pick<AppSection, "enabled" | "label" | "title"> & { blocks?: ReadonlyArray<Pick<Block, "annex" | "sectionLabel">> }) {
  if (section.enabled === false) return `${section.title} · oculta`;
  if (!section.label) return section.title;
  return `${chapterNumerals(section.label, section.blocks ?? [])}. ${section.title}`;
}

/**
 * The order of the editor's section tabs (video 10.2, 14:47): the shown
 * chapters and annexes as the document has them, and the hidden sections
 * after them all, so they do not get in the way in the middle. Only the tabs:
 * the document, its numbering and the sections menu keep their order, and a
 * section shown again goes back to its place.
 */
export function sectionsInTabOrder<S extends Pick<AppSection, "enabled">>(sections: readonly S[]): S[] {
  return [...sections.filter((section) => section.enabled !== false), ...sections.filter((section) => section.enabled === false)];
}

/** The numerals a chapter prints, first to last; an annex prints only its label. */
function chapterNumerals(label: string, blocks: ReadonlyArray<Pick<Block, "annex" | "sectionLabel">>) {
  const last = blocks.findLast((block) => !block.annex && block.sectionLabel)?.sectionLabel;
  return last && last !== label ? `${label}–${last}` : label;
}

/** The block without the annex mark: it belongs to a chapter. */
function asChapterBlock(block: Block): Block {
  if (block.annex === undefined) return block;
  const { annex: _annex, ...rest } = block;
  return rest;
}

/**
 * Numbers the document. The blocks of the chapters take roman numerals, one
 * count across the document, and that numeral is what the dictamen prints on
 * each block's title; a chapter's own label (its tab, the "Secciones" index,
 * the memoria) is the numeral of its first printed block, so the editor and
 * the dictamen always read the same number. The carátula has no numeral. The
 * sections after the conclusion (or the ones the appraiser made annexes)
 * print "ANEXO 1", "ANEXO 2"… on the title of their first block and number
 * nothing inside. A section or a page left out of the dictamen takes no number,
 * nor a block whose title does not print. The fichas of each market's
 * comparables («FOTOGRAFÍAS DE COMPARABLES: …», written by the calculation in
 * «Croquis y fotografías de comparables») print their titles without a
 * numeral, as in the appraiser's template: they belong to that chapter and
 * do not push the chapters after it (video 8.14). Only when nothing else of
 * the chapter takes a number does the first of them carry the chapter's.
 * An annex with nothing in it but titles takes no number either (print rule
 * 14, `isEmptyAnnex`): the next one takes its number; `emptyAnnexesOut`
 * false numbers it, as a dictamen concluded before printed it.
 */
export function resequenceSections(sections: AppSection[], options: { emptyAnnexesOut?: boolean } = {}) {
  const emptyAnnexesOut = options.emptyAnnexesOut ?? true;
  const excluded = excludedReportApproaches(sections);
  let annexIndex = 0;
  let globalBlockIndex = 0;
  return sections.map((section) => {
    if (section.enabled === false) return section;
    // A section deleted from the tab strip never prints nor numbers, even if something turned it on again (FAL-18).
    if (section.removed) return { ...section, label: "", blocks: section.blocks.map((block) => ({ ...asChapterBlock(block), sectionLabel: "" })) };
    // A blank number is not printed: the section is not in the dictamen.
    if (sectionLeftOutOfReport(section)) {
      return { ...section, label: "", blocks: section.blocks.map((block) => ({ ...asChapterBlock(block), sectionLabel: "" })) };
    }
    // The same rule the dictamen prints by (document-block-renderer.tsx): hidden or empty, no number.
    const prints = (block: Block) => block.enabled && !blockPrintsNothing(block) && !blockLeftOutOfReport(block, excluded);

    if (emptyAnnexesOut && isEmptyAnnex(section, sections)) {
      const annex = sectionDocumentRole(section, sections) === "annex";
      return { ...section, label: "", blocks: section.blocks.map((block) => (annex ? { ...block, annex: true, sectionLabel: "" } : { ...asChapterBlock(block), sectionLabel: "" })) };
    }
    if (sectionDocumentRole(section, sections) === "annex") {
      annexIndex += 1;
      const label = section.annexTitle?.trim() || annexLabel(annexIndex);
      let labeled = false;
      return {
        ...section,
        label,
        blocks: section.blocks.map((block) => {
          // The annex's label goes on the title of its first printed block; the rest print their titles only.
          const takesLabel = !labeled && prints(block) && titlePrints(block);
          if (takesLabel) labeled = true;
          return { ...block, annex: true, sectionLabel: takesLabel ? label : "" };
        }),
      };
    }

    // The carátula prints its blocks without numerals.
    if (section.id === "caratula") {
      return { ...section, label: "", blocks: section.blocks.map((block) => ({ ...asChapterBlock(block), sectionLabel: "" })) };
    }
    // Sections the appraiser adds may push the count past the registry's: the numerals keep going.
    const numbered = (block: Block) => prints(block) && titlePrints(block);
    const chapterHasOwnNumber = section.blocks.some((block) => numbered(block) && !isComparableFichasBlock(block));
    let fichasNumbered = false;
    const blocks = section.blocks.map((original) => {
      const block = asChapterBlock(original);
      // A block that prints nothing (hidden, all its content hidden, or left out of the dictamen) takes no number,
      // nor one whose title does not print (empty, or «Imprimir título» off): the number goes on the title.
      if (!numbered(block)) return { ...block, sectionLabel: "" };
      if (isComparableFichasBlock(block)) {
        if (chapterHasOwnNumber || fichasNumbered) return { ...block, sectionLabel: "" };
        fichasNumbered = true;
      }
      globalBlockIndex += 1;
      return { ...block, sectionLabel: toRomanNumeral(globalBlockIndex) };
    });
    return { ...section, label: chapterLabel(blocks), blocks };
  });
}

/** The numeral a chapter shows: that of its first printed block; none while nothing of it prints. */
export function chapterLabel(blocks: ReadonlyArray<Pick<Block, "sectionLabel">>) {
  return blocks.find((block) => block.sectionLabel)?.sectionLabel ?? "";
}

function toRomanNumeral(position: number) {
  const digits: Array<[number, string]> = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let remainder = position;
  let result = "";
  for (const [value, digit] of digits) {
    while (remainder >= value) {
      result += digit;
      remainder -= value;
    }
  }
  return result;
}
