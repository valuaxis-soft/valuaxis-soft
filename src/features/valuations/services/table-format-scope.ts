/**
 * "Aplicar a todas las tablas": the heights, the frame and the lines of one
 * table given to every table of its section or of the document (video 9.3,
 * 26:29: «que las personas lo determinen»). The tables the calculation writes
 * keep it in their layout, so the next calculation does not lose it.
 *
 * Pure: no React, no side effects.
 */
import { editGeneratedTable } from "../calculation/generated-table-layout";
import { isOwnTable } from "../calculation/generated-block-layout";
import type { AppSection, TableContent } from "../model";
import { ensureTableV2, lineFormatPatch, setTablePrintLayout, tableLineFormat, type TableLineFormat } from "./table";

export type TableFormatScope = "section" | "document";

const withLineFormat = (table: TableContent, format: TableLineFormat): TableContent => {
  const edit = (current: TableContent) => setTablePrintLayout(ensureTableV2(current), lineFormatPatch(format)) as unknown as TableContent;
  return isOwnTable(table) ? edit(table) : editGeneratedTable(table, edit);
};

const holds = (section: AppSection, tableId: string) =>
  section.blocks.some((block) => block.tables.some((table) => table.id === tableId) || block.apartados.some((apartado) => apartado.tables.some((table) => table.id === tableId)));

/** The document with the format in every table of the scope; the grids printed as written (the offer level) are left as they are. */
export function withTableLineFormat(sections: AppSection[], tableId: string, scope: TableFormatScope, format: TableLineFormat): AppSection[] {
  const change = (table: TableContent) => (ensureTableV2(table).schema?.plain ? table : withLineFormat(table, format));
  return sections.map((section) => (scope === "section" && !holds(section, tableId) ? section : {
    ...section,
    blocks: section.blocks.map((block) => ({
      ...block,
      tables: block.tables.map(change),
      apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map(change) })),
    })),
  }));
}

/** How many tables the scope has, as the control says before applying. */
export function countScopeTables(sections: readonly AppSection[], tableId: string, scope: TableFormatScope): number {
  return sections.filter((section) => scope === "document" || holds(section, tableId)).reduce((total, section) => total + section.blocks.reduce((sum, block) =>
    sum + [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)].filter((table) => !ensureTableV2(table).schema?.plain).length, 0), 0);
}

const sameLineFormat = (a: TableLineFormat, b: TableLineFormat) => JSON.stringify(a, Object.keys(a).sort()) === JSON.stringify(b, Object.keys(b).sort());

/**
 * The format every table of the appraiser's in the document shares, when
 * they all share one other than the default: what «Aplicar a todo el
 * documento» left. Null when there is none or they differ.
 */
export function documentTableLineFormat(sections: readonly AppSection[]): TableLineFormat | null {
  const tables = sections.flatMap((section) => section.blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]))
    .filter((table) => isOwnTable(table))
    .map((table) => ensureTableV2(table))
    .filter((table) => !table.schema?.plain && !table.schema?.boxesOnly);
  if (!tables.length) return null;
  const first = tableLineFormat(tables[0]);
  if (!Object.keys(first).length) return null;
  return tables.every((table) => sameLineFormat(tableLineFormat(table), first)) ? first : null;
}

/**
 * A new table with the format the document's tables share (video 9.12,
 * 10:02: «que las tablas se creen con el formato último que establecieron
 * para todo el documento»); as it comes when they share none.
 */
export function withDocumentTableFormat(table: TableContent, sections: readonly AppSection[]): TableContent {
  const format = documentTableLineFormat(sections);
  if (!format || ensureTableV2(table).schema?.boxesOnly) return table;
  return withLineFormat(table, format);
}
