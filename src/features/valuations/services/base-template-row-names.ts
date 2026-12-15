/**
 * The row names of a base template's tables (base-template-document.ts).
 *
 * A table of a format names its rows in its first column («Marca», «Modelo»,
 * «Al Norte:»…): that name is to the row what the title is to a concept, and
 * it stays with the structure. Every other cell goes, the filler of dots
 * included. A table whose first column names nothing keeps the single blank
 * row it had, and the tables of a method (its comparables, its settings) and
 * the ones the calculation writes are left as they come.
 *
 * Keeping the rows keeps their ids, so a formula that reads a row above it
 * («Vida útil remanente» = total − efectiva) still finds it.
 *
 * Only types are imported: the export script is copied with this file into a
 * container whose image does not have it yet (docs/OPERACION.md, section 26).
 */
import type { AppSection, TableContent } from "../model";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Dots, dashes and blanks: what a template is filled with to see its shape. */
const isFiller = (text: string) => /^[\s.·•…_\-–—]*$/.test(text);

const isName = (text: unknown): text is string => typeof text === "string" && !isFiller(text);

type Cell = { kind: string; value?: string; format?: unknown };
type Row = { id: string; cells: Record<string, Cell> };

const blankCell = (cell: Cell): Cell => ({ kind: "value", value: "", ...(cell.format ? { format: cell.format } : {}) });

/** `structure` (the table already emptied) with the rows `source` names, in its order. */
function tableWithRowNames(source: TableContent, structure: TableContent): TableContent {
  const schema = isRecord(source.schema) ? source.schema : {};
  if (schema.generated || (Array.isArray(schema.settingColumns) && schema.settingColumns.length)) return structure;
  if (source.version !== 2) {
    if (!source.rows.some((row) => isName(row[0]))) return structure;
    return { ...structure, rows: source.rows.map((row) => row.map((cell, index) => (index === 0 && isName(cell) ? cell : ""))) };
  }
  const first = (source.columns as unknown as Array<{ id: string }>)[0]?.id;
  const rows = source.rows as unknown as Row[];
  const nameOf = (row: Row) => {
    const cell = first ? row.cells?.[first] : undefined;
    return cell?.kind === "value" && isName(cell.value) ? cell : null;
  };
  if (!rows.some(nameOf)) return structure;
  const kept = new Map((structure.rows as unknown as Row[]).map((row) => [row.id, row]));
  const named = rows.map((row) => {
    const emptied = kept.get(row.id) ?? { id: row.id, cells: Object.fromEntries(Object.entries(row.cells ?? {}).map(([columnId, cell]) => [columnId, blankCell(cell)])) };
    const name = nameOf(row);
    if (!name || !first || emptied.cells[first]?.kind === "formula") return emptied;
    return { ...emptied, cells: { ...emptied.cells, [first]: { ...blankCell(name), value: name.value! } } };
  });
  return { ...structure, rows: named as unknown as TableContent["rows"] };
}

/**
 * `structure` (the sections of `source` already emptied, with the same ids)
 * with the row names of its tables back. Emptying it again changes nothing.
 */
export function withRowNames(source: AppSection[], structure: AppSection[]): AppSection[] {
  const tables = new Map<string, TableContent>();
  for (const section of source) {
    for (const block of section.blocks) {
      for (const container of [block, ...block.apartados]) {
        for (const table of container.tables) tables.set(`${section.id}/${container.id}/${table.id}`, table);
      }
    }
  }
  const named = <T extends { id: string; tables: TableContent[] }>(sectionId: string, container: T): T => ({
    ...container,
    tables: container.tables.map((table) => {
      const from = tables.get(`${sectionId}/${container.id}/${table.id}`);
      return from ? tableWithRowNames(from, table) : table;
    }),
  });
  return structure.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...named(section.id, block), apartados: block.apartados.map((apartado) => named(section.id, apartado)) })),
  }));
}
