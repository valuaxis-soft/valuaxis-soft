/**
 * The lines of the appraiser's own of «Dictamen valuatorio», the first block
 * of the carátula (video 9.1): concepts printed centred under the location of
 * the property. They are kept with the carátula's company header block, each
 * marked as one (`coverLine`): what else that block holds, the firm's data of
 * this valuation or whatever one of before carries, is never printed there.
 *
 * Pure: no React, no side effects.
 */
import type { Block, Concept } from "../model";
import { COMPANY_HEADER_BLOCK_ID } from "./caratula-company-header";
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
