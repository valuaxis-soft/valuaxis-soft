/**
 * A cell of a table that follows a datum of the valuation (video 9.12, 08:27:
 * «que sí queden vinculados también algún dato de tabla, su icono»): brought
 * with «Buscar texto», its text is written again whenever the datum changes,
 * as a concept linked by its value is.
 *
 * The cell keeps the text it shows, and the key of what it follows in `link`:
 *
 *   value:<valueKey>   the value of the concepts that share that key (a field
 *                      of the carátula is one: «Solicitante»)
 *   signer:f1:name     a datum of who signs (document-signers.ts)
 *
 * The text stays stored, so the dictamen prints what the cell shows; only an
 * edit of the document writes it again, never a concluded valuation. A datum
 * that is no longer there leaves the last text. Typing in the cell, or
 * «Desvincular», takes the link off and the text stays.
 *
 * Pure: no React, no side effects.
 */
import type { AppSection, Concept, TableContent } from "../model";
import { formatConceptValueForDocument } from "./concept-value-format";
import { signerKeyText } from "./document-signers";
import type { TableCellV2, TableRow } from "./table";
import type { ValuationSignature } from "./valuation-signatures";

const VALUE_LINK = "value:";
const SIGNER_LINK = "signer:";

/** The key a concept's value is shared by, as `concept-links.ts` gives one to a concept without it. */
const valueKeyOf = (concept: Pick<Concept, "id" | "valueKey">) => concept.valueKey ?? `${concept.id}-value`;

/** What a cell that follows the value of this concept keeps. */
export const conceptCellLink = (concept: Pick<Concept, "id" | "valueKey">) => `${VALUE_LINK}${valueKeyOf(concept)}`;

/** Whether a key of «Buscar texto» can be followed by a cell: a concept's value or a signer's datum. */
export const isCellLink = (link: string) => link.startsWith(VALUE_LINK) || link.startsWith(SIGNER_LINK);

/** The text a concept prints, as «Buscar texto» copies it. */
export const conceptLinkText = (concept: Concept) => formatConceptValueForDocument(concept) || concept.value;

type Linked = Extract<TableCellV2, { kind: "value" }> & { link: string };

const isLinked = (cell: TableCellV2 | undefined): cell is Linked => cell?.kind === "value" && typeof cell.link === "string" && cell.link !== "";

type Content = { concepts: Concept[]; tables: TableContent[] };

function eachContent(sections: AppSection[], visit: (content: Content) => void) {
  for (const section of sections) {
    for (const block of section.blocks) {
      visit(block);
      block.apartados.forEach(visit);
    }
  }
}

const rowsOf = (table: TableContent): TableRow[] | null =>
  table.version === 2 && Array.isArray(table.rows) ? (table.rows as unknown as TableRow[]) : null;

/** The concept a `value:` link follows (the first of those that share the key) and the section it is in; null when none is left. */
export function linkedConcept(sections: AppSection[], link: string): { concept: Concept; sectionTitle: string } | null {
  if (!link.startsWith(VALUE_LINK)) return null;
  const key = link.slice(VALUE_LINK.length);
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const content of [block, ...block.apartados]) {
        const concept = content.concepts.find((item) => valueKeyOf(item) === key);
        if (concept) return { concept, sectionTitle: section.title || section.label };
      }
    }
  }
  return null;
}

/**
 * The sections with each linked cell showing its datum as it is now; the
 * same objects where nothing changed, and the same array when nothing did, so
 * it runs on every edit.
 */
export function withCellLinksFollowed(sections: AppSection[], signatures: readonly ValuationSignature[]): AppSection[] {
  let any = false;
  eachContent(sections, (content) => {
    if (!any) any = content.tables.some((table) => rowsOf(table)?.some((row) => Object.values(row.cells ?? {}).some(isLinked)) ?? false);
  });
  if (!any) return sections;

  const values = new Map<string, string>();
  eachContent(sections, (content) => {
    for (const concept of content.concepts) {
      const key = `${VALUE_LINK}${valueKeyOf(concept)}`;
      if (!values.has(key)) values.set(key, conceptLinkText(concept));
    }
  });
  const textOf = (link: string) => (link.startsWith(SIGNER_LINK) ? signerKeyText(link, signatures) : values.get(link) ?? null);

  const followedRow = (row: TableRow): TableRow => {
    let changed = false;
    const cells = Object.fromEntries(Object.entries(row.cells ?? {}).map(([columnId, cell]) => {
      if (!isLinked(cell)) return [columnId, cell];
      const text = textOf(cell.link);
      if (text === null || text === cell.value) return [columnId, cell];
      changed = true;
      return [columnId, { ...cell, value: text }];
    }));
    return changed ? { ...row, cells } : row;
  };
  const followedTable = (table: TableContent): TableContent => {
    const rows = rowsOf(table);
    if (!rows) return table;
    const next = rows.map(followedRow);
    return next.every((row, index) => row === rows[index]) ? table : ({ ...table, rows: next } as unknown as TableContent);
  };
  const followed = <T extends Content>(content: T): T => {
    const tables = content.tables.map(followedTable);
    return tables.every((table, index) => table === content.tables[index]) ? content : { ...content, tables };
  };
  const next = sections.map((section) => {
    const blocks = section.blocks.map((block) => {
      const own = followed(block);
      const apartados = block.apartados.map(followed);
      return apartados.every((apartado, index) => apartado === block.apartados[index]) ? own : { ...own, apartados };
    });
    return blocks.every((block, index) => block === section.blocks[index]) ? section : { ...section, blocks };
  });
  return next.every((section, index) => section === sections[index]) ? sections : next;
}

/** The cell without its link: the text it shows stays. */
export function withoutCellLink(cell: TableCellV2): TableCellV2 {
  if (cell.kind !== "value" || cell.link === undefined) return cell;
  const { link: _link, ...rest } = cell;
  return rest;
}
