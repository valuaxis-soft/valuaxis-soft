/**
 * What a base template keeps written besides its titles
 * (base-template-document.ts; docs/VALUATION_SECTIONS.md, «Plantillas base
 * del Proveedor»). Everything else a concept or a cell holds is emptied.
 *
 * - The **name of a row**: a table of a format names its rows in its first
 *   column («Marca», «Modelo», «Al Norte:»…). That name is to the row what
 *   the title is to a concept.
 * - The **filler** of dots the client fills his templates with, in a concept
 *   and in a cell (15 Dec 2026: «Yo les puse puntitos a los conceptos para
 *   que aparezca la estructura»). A filler is not information: it is the
 *   place to write in. It is not kept where a formula reads it (it would give
 *   #VALOR!), nor in a column the cost approach captures from its table
 *   (construction types, special installations), nor in the header block of
 *   the carátula (the document's title and the firm's address, phone and
 *   email): those are data of each valuation, checked when it is saved
 *   («Correo: Ingresa un correo válido»), and a dot there would be a datum.
 * - A **short paragraph without figures**: a legend of the format («Fuentes
 *   de información y consulta»), as editable and removable as any concept.
 * - What **classifies a row**: an abbreviation («E.A.», «O.C.») in a column
 *   titled «Tipo» and a unit («Pieza», «Lote», «m²») in one titled «Unidad».
 * - Only by a decision of the operator, written in the export file
 *   (`valoresDeMuestra`): the **marks** «X» of a table and the **notes**
 *   printed with it. They are sample values the client asked to keep.
 *
 * Whatever is in doubt is emptied. The tables of a method (its comparables,
 * its settings) and the ones the calculation writes are left as they come.
 * Keeping a row keeps its id, so a formula that reads a row above it («Vida
 * útil remanente» = total − efectiva) still finds it.
 */
import { captureDataColumnIds } from "../calculation/construction-capture";
import type { AppSection, Concept, TableContent } from "../model";
import { COMPANY_HEADER_BLOCK_ID } from "./caratula-company-header";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Dots, dashes and blanks: what a template is filled with to see its shape. */
const FILLER = /^[\s.·•…_\-–—]*$/;

/** A text that is only filler, and not blank. */
export const isFiller = (text: unknown): boolean => typeof text === "string" && text.trim() !== "" && FILLER.test(text);

/** The sample values a base template keeps only when the operator decides it (`valoresDeMuestra` of its export file). */
export type SampleValues = { marks: boolean; notes: boolean };

export const NO_SAMPLE_VALUES: SampleValues = { marks: false, notes: false };
/** For a structure already emptied by its own rule: what it kept is kept. */
export const EVERY_SAMPLE_VALUE: SampleValues = { marks: true, notes: true };

/** The decision an export file records; none in a file that does not say. */
export function sampleValuesOf(file: unknown): SampleValues {
  const stored = isRecord(file) && isRecord(file.valoresDeMuestra) ? file.valoresDeMuestra : {};
  return { marks: stored.marcas === true, notes: stored.notas === true };
}

export type KeptKind = "name" | "filler" | "paragraph" | "type" | "unit" | "mark";

const PARAGRAPH_LENGTH = 120;
const plain = (html: string) => html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim();

/** The concepts whose value is read as a datum: the ones a formula reads and the ones of the carátula's header block. */
function readConcepts(sections: AppSection[], reads: FormulaReads): ReadonlySet<string> {
  const header = sections.flatMap((section) => section.blocks.filter((block) => block.id === COMPANY_HEADER_BLOCK_ID)
    .flatMap((block) => [block, ...block.apartados].flatMap((container) => container.concepts.map((concept) => concept.id))));
  return new Set([...reads.concepts, ...header]);
}

/** Why a concept keeps its value; null when it is emptied. `read`: the concepts whose value is read as a datum. */
function keptConcept(concept: Concept, read: ReadonlySet<string>): Extract<KeptKind, "filler" | "paragraph"> | null {
  if (concept.formula || concept.formulaDisplay || concept.calculationKey) return null;
  if (isFiller(concept.value)) return (concept.type ?? "text") === "text" || concept.type === "longText" || concept.type === "paragraph" ? (read.has(concept.id) ? null : "filler") : null;
  if (concept.type !== "paragraph") return null;
  const text = plain(concept.value);
  return text !== "" && text.length <= PARAGRAPH_LENGTH && !/\d/.test(text) ? "paragraph" : null;
}

const headerName = (name: string) =>
  name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const TYPE_HEADERS: ReadonlySet<string> = new Set(["tipo", "clave"]);
const UNIT_HEADERS: ReadonlySet<string> = new Set(["unidad", "unid", "u", "unidad de medida"]);
/** Capital letters, each with its period: «E.A.», «O.C.», «I.E.». */
const ABBREVIATION = /^(\p{Lu}\.){2,4}$/u;
/** A word or a symbol of a unit, without a figure: «Pieza», «Lote», «m²», «kg/m³». */
const UNIT = /^[\p{L}²³./ ]{1,12}$/u;
const MARK = /^[xX]$/;

/**
 * Why a cell outside the first column keeps its text; null when it is
 * emptied. `header`: its column's. `figures`: the cost approach captures the
 * column, or a formula reads the cell.
 */
function keptCell(text: string, header: string, figures: boolean, sample: SampleValues): KeptKind | null {
  const written = text.trim();
  if (!written || figures) return null;
  if (isFiller(written)) return "filler";
  if (MARK.test(written)) return sample.marks ? "mark" : null;
  const column = headerName(header);
  if (TYPE_HEADERS.has(column) && ABBREVIATION.test(written)) return "type";
  if (UNIT_HEADERS.has(column) && UNIT.test(written)) return "unit";
  return null;
}

type Cell = { kind: string; value?: string; format?: unknown };
type Row = { id: string; cells: Record<string, Cell> };

const blankCell = (cell: Cell): Cell => ({ kind: "value", value: "", ...(cell.format ? { format: cell.format } : {}) });

/** What the formulas of a document read: concepts, cells («row:column»), whole rows and columns, and the tables read by a span. */
type FormulaReads = { concepts: Set<string>; cells: Set<string>; rows: Set<string>; columns: Set<string>; tables: Set<string> };

function collectReads(value: unknown, tableId: string | null, reads: FormulaReads): void {
  if (Array.isArray(value)) return value.forEach((item) => collectReads(item, tableId, reads));
  if (!isRecord(value)) return;
  if (typeof value.conceptId === "string") reads.concepts.add(value.conceptId);
  const [row, column] = [typeof value.rowId === "string" ? value.rowId : null, typeof value.columnId === "string" ? value.columnId : null];
  if (row && column) reads.cells.add(`${row}:${column}`);
  else if (row) reads.rows.add(row);
  else if (column) reads.columns.add(column);
  // A span reads every cell between its ends: no filler stays in its table.
  if (value.type === "span") {
    const read = typeof value.tableId === "string" ? value.tableId : tableId;
    if (read) reads.tables.add(read);
  }
  Object.values(value).forEach((item) => collectReads(item, tableId, reads));
}

function formulaReads(sections: AppSection[]): FormulaReads {
  const reads: FormulaReads = { concepts: new Set(), cells: new Set(), rows: new Set(), columns: new Set(), tables: new Set() };
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const container of [block, ...block.apartados]) {
        for (const concept of container.concepts) if (concept.formula) collectReads(concept.formula, null, reads);
        for (const table of container.tables) {
          for (const row of table.rows as unknown[]) {
            if (!isRecord(row) || !isRecord(row.cells)) continue;
            for (const cell of Object.values(row.cells)) if (isRecord(cell) && cell.kind === "formula") collectReads(cell.formula, table.id, reads);
          }
        }
      }
    }
  }
  return reads;
}

export type KeptCell = { row: number; column: number; header: string; text: string; kind: KeptKind };

/** The table is one of a method or of the calculation: it is left as it comes. */
function leftAsItComes(table: TableContent): boolean {
  const schema = isRecord(table.schema) ? table.schema : {};
  return Boolean(schema.generated) || (Array.isArray(schema.settingColumns) && schema.settingColumns.length > 0);
}

/** The cells of `source` a base template keeps written, by row and column. */
function keptCellsOf(source: TableContent, reads: FormulaReads, sample: SampleValues): KeptCell[] {
  if (leftAsItComes(source)) return [];
  if (source.version !== 2) {
    return source.rows.flatMap((row, rowIndex) => row.flatMap((cell, column): KeptCell[] => {
      const text = String(cell ?? "");
      const kind = column === 0 && text.trim() && !FILLER.test(text) ? "name" : keptCell(text, String(source.columns[column] ?? ""), false, sample);
      return kind ? [{ row: rowIndex, column, header: String(source.columns[column] ?? ""), text, kind }] : [];
    }));
  }
  const columns = source.columns as unknown as Array<{ id: string; name?: string }>;
  const figures = new Set(captureDataColumnIds(source));
  const wide = reads.tables.has(source.id);
  return (source.rows as unknown as Row[]).flatMap((row, rowIndex) => columns.flatMap((column, index): KeptCell[] => {
    const cell = row.cells?.[column.id];
    if (cell?.kind !== "value" || typeof cell.value !== "string") return [];
    const header = column.name ?? "";
    const read = wide || reads.cells.has(`${row.id}:${column.id}`) || reads.rows.has(row.id) || reads.columns.has(column.id);
    const kind = index === 0 && cell.value.trim() && !FILLER.test(cell.value) ? "name" : keptCell(cell.value, header, read || figures.has(column.id), sample);
    return kind ? [{ row: rowIndex, column: index, header, text: cell.value, kind }] : [];
  }));
}

/** `structure` (the table already emptied) with the cells `source` keeps, in its rows and their order. */
function tableWithKeptTexts(source: TableContent, structure: TableContent, reads: FormulaReads, sample: SampleValues): TableContent {
  if (leftAsItComes(source)) return structure;
  const notes = isRecord(source.schema) && Array.isArray(source.schema.notes) && source.schema.notes.length ? source.schema.notes : null;
  const noted = sample.notes && notes ? { ...structure, schema: { ...(isRecord(structure.schema) ? structure.schema : {}), notes } } : structure;
  const kept = keptCellsOf(source, reads, sample);
  if (!kept.length) return noted;
  const at = new Map(kept.map((cell) => [`${cell.row}:${cell.column}`, cell.text]));
  if (source.version !== 2) {
    return { ...noted, rows: source.rows.map((row, rowIndex) => row.map((_cell, column) => at.get(`${rowIndex}:${column}`) ?? "")) };
  }
  const columns = source.columns as unknown as Array<{ id: string }>;
  const emptiedRows = new Map((structure.rows as unknown as Row[]).map((row) => [row.id, row]));
  const rows = (source.rows as unknown as Row[]).map((row, rowIndex) => {
    const emptied = emptiedRows.get(row.id) ?? { id: row.id, cells: Object.fromEntries(Object.entries(row.cells ?? {}).map(([columnId, cell]) => [columnId, blankCell(cell)])) };
    const cells = { ...emptied.cells };
    columns.forEach((column, index) => {
      const text = at.get(`${rowIndex}:${index}`);
      if (text === undefined || cells[column.id]?.kind === "formula") return;
      cells[column.id] = { ...blankCell(row.cells[column.id]), value: text };
    });
    return { ...emptied, cells };
  });
  return { ...noted, rows: rows as unknown as TableContent["rows"] };
}

type Container = { id: string; concepts: Concept[]; tables: TableContent[] };

/**
 * `structure` (the sections of `source` already emptied, with the same ids)
 * with what a base template keeps written back in its place. Emptying it
 * again changes nothing.
 */
export function withKeptTexts(source: AppSection[], structure: AppSection[], sample: SampleValues): AppSection[] {
  const reads = formulaReads(source);
  const read = readConcepts(source, reads);
  const from = new Map<string, Container>();
  for (const section of source) {
    for (const block of section.blocks) for (const container of [block, ...block.apartados]) from.set(`${section.id}/${container.id}`, container);
  }
  const kept = <T extends Container>(sectionId: string, container: T): T => {
    const original = from.get(`${sectionId}/${container.id}`);
    if (!original) return container;
    const concepts = new Map(original.concepts.map((concept) => [concept.id, concept]));
    const tables = new Map(original.tables.map((table) => [table.id, table]));
    return {
      ...container,
      concepts: container.concepts.map((concept) => {
        const written = concepts.get(concept.id);
        return written && keptConcept(written, read) ? { ...concept, value: written.value } : concept;
      }),
      tables: container.tables.map((table) => {
        const written = tables.get(table.id);
        return written ? tableWithKeptTexts(written, table, reads, sample) : table;
      }),
    };
  };
  return structure.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({ ...kept(section.id, block), apartados: block.apartados.map((apartado) => kept(section.id, apartado)) })),
  }));
}

export type KeptText = { kind: KeptKind | "note"; text: string; cell?: Pick<KeptCell, "row" | "column" | "header"> };

/** What `withKeptTexts` keeps of a container of `source`, one by one, for the export's report. */
export function keptTextsOf(source: AppSection[], sample: SampleValues) {
  const reads = formulaReads(source);
  const read = readConcepts(source, reads);
  return {
    concept: (concept: Concept) => keptConcept(concept, read),
    table: (table: TableContent): KeptText[] => {
      if (leftAsItComes(table)) return [];
      const notes = sample.notes && isRecord(table.schema) && Array.isArray(table.schema.notes) ? table.schema.notes : [];
      return [
        ...keptCellsOf(table, reads, sample).map(({ kind, text, ...cell }) => ({ kind, text, cell })),
        ...notes.map((note): KeptText => ({ kind: "note", text: isRecord(note) && typeof note.text === "string" ? note.text : JSON.stringify(note) })),
      ];
    },
  };
}
