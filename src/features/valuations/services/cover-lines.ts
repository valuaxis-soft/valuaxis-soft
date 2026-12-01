/**
 * The lines of the appraiser's own of «Dictamen valuatorio», the first block
 * of the carátula (video 9.1): concepts printed centred under the location of
 * the property. They are kept with the carátula's company header block, each
 * marked as one (`coverLine`): what else that block holds, the firm's data of
 * this valuation or whatever one of before carries, is never printed there.
 *
 * Pure: no React, no side effects.
 */
import type { AppSection, Block, Concept } from "../model";
import { COMPANY_HEADER_BLOCK_ID, PROPERTY_TITLE_CONCEPT_ID } from "./caratula-company-header";
import { resolveContentLayout } from "./content-layout";
import { conceptPrints } from "./hidden-content";

/** A concept on its way into a block: in the company header block, a line of the cover. */
export function asCoverLine(blockId: string, concept: Concept): Concept {
  return blockId === COMPANY_HEADER_BLOCK_ID ? { ...concept, coverLine: true } : concept;
}

/** The header block with its lines of the cover alone, in the rows they are arranged in: what the editor shows of it. */
export function coverLinesBlock(header: Block): Block {
  const concepts = header.concepts.filter((concept) => concept.coverLine);
  const ids = new Set(concepts.map((concept) => concept.id));
  const rows = resolveContentLayout(header).rows.flatMap((row) => {
    const columns = row.columns.filter((column) => column.items.some((item) => item.type === "concept" && ids.has(item.id)));
    return columns.length ? [{ ...row, columns }] : [];
  });
  return { ...header, concepts, images: [], tables: [], apartados: [], contentLayout: { version: 2, rows }, blockFlow: undefined };
}

/** The lines of the cover that print, row by row: written and not hidden. */
export function printedCoverLines(header: Block | undefined): Concept[][] {
  if (!header?.concepts.some((concept) => concept.coverLine)) return [];
  const block = coverLinesBlock(header);
  const layout = resolveContentLayout(block);
  return layout.rows
    .map((row) => row.columns.flatMap((column) => column.items.flatMap((item) => {
      const concept = block.concepts.find((candidate) => candidate.id === item.id);
      return concept && conceptPrints(concept) ? [concept] : [];
    })))
    .filter((row) => row.length > 0);
}

/** The block of the document's name while the appraiser has not written one. */
const COVER_BLOCK_NAME = "Dictamen valuatorio";

/**
 * The name of a block as the appraiser sees it, where concepts are chosen or
 * searched. The company header block has no card of its own: its lines and
 * the title of the property are in the one with the document's name, the rest
 * in «Encabezado del documento».
 */
export function blockDisplayName(section: Pick<AppSection, "documentTitle">, block: Pick<Block, "id" | "title">, concept?: Pick<Concept, "id" | "coverLine">): string {
  if (block.id !== COMPANY_HEADER_BLOCK_ID) return block.title;
  return concept?.coverLine || concept?.id === PROPERTY_TITLE_CONCEPT_ID ? section.documentTitle?.trim() || COVER_BLOCK_NAME : "Encabezado del documento";
}

/** The stored file of the principal image the appraiser took out of the carátula, if any. */
export function removedCoverImage(sections: ReadonlyArray<Pick<AppSection, "id" | "blocks">>): string | undefined {
  return sections.find((section) => section.id === "caratula")?.blocks.find((block) => block.id === COMPANY_HEADER_BLOCK_ID)?.coverImageRemoved;
}

/**
 * The principal image the carátula shows: the stored one, unless the
 * appraiser took it out. Its file stays with the valuation, so «Deshacer»
 * brings it back, and versions, copies and templates keep it; another file
 * shows by itself.
 */
export function shownCoverImage<T extends { id: string }>(image: T | null, removed: string | undefined): T | null {
  return image && image.id === removed ? null : image;
}
