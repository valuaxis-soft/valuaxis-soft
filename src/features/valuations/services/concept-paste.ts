/**
 * Several concepts pasted at once (video 9.8, 08:24: «si seleccionas muchos,
 * como de un Excel, detecte por los enter, y ya se metan los siguientes…
 * igualmente sus definiciones»), as the tables already take them. What is
 * pasted fills the concept and the ones under it in its column, as a
 * spreadsheet fills down; those missing are added, each on a row of its own,
 * after the last one filled.
 *
 * Pure: no React.
 */
import type { Concept, ContentLayout, ContentLayoutRowV2 } from "../model";
import { pastedConceptValue } from "./concept-value-format";
import { foldPastedSymbols } from "./pasted-symbols";

/** The rows of a pasted text: one per line, its cells split by tabs. Null when it is one line (an ordinary paste). */
export function pastedRows(text: string): string[][] | null {
  const lines = foldPastedSymbols(text).replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (lines.length < 2) return null;
  return lines.map((line) => line.split("\t").map((cell) => cell.trim()));
}

/** A pasted HTML holds a table of several rows (Excel, Sheets): only then does a value field spread it. */
export function pastedHtmlHasRows(html: string): boolean {
  return /<table[\s>]/i.test(html) && (html.match(/<tr[\s>]/gi)?.length ?? 0) > 1;
}

type Container = { concepts: Concept[]; contentLayout?: ContentLayout };

/**
 * The container with `rows` pasted from the concept `conceptId` down its
 * column: in the title, each row's first cell is the title and the next
 * cell with text, if any, the value; in the value, the first cell is the
 * value. A paste never empties the other side (video 10.4, 01:05: titles
 * pasted again erased the values): a title of merged cells of Excel comes
 * with empty cells after it ("Frente:\t\t"), and those leave the value as
 * it is. A value brings its unit, as `pastedConceptValue` reads it.
 * `create` makes each concept added.
 */
export function pasteConceptRows<T extends Container>(
  container: T,
  layout: ContentLayout,
  conceptId: string,
  field: "label" | "value",
  rows: string[][],
  create: () => Concept,
): T {
  const rowIndex = layout.rows.findIndex((row) => row.columns.some((column) => column.items.some((item) => item.type === "concept" && item.id === conceptId)));
  if (rowIndex < 0 || !rows.length) return container;
  const columnIndex = layout.rows[rowIndex].columns.findIndex((column) => column.items.some((item) => item.type === "concept" && item.id === conceptId));
  const width = layout.rows[rowIndex].columns.length;

  // The concepts under it in its column: rows of as many columns, one after another.
  const targets: string[] = [conceptId];
  let lastRow = rowIndex;
  for (let index = rowIndex + 1; index < layout.rows.length && targets.length < rows.length; index += 1) {
    const row = layout.rows[index];
    const item = row.columns.length === width ? row.columns[columnIndex]?.items.find((entry) => entry.type === "concept") : undefined;
    if (!item) break;
    targets.push(item.id);
    lastRow = index;
  }

  const written = new Map<string, Partial<Concept>>();
  const added: Concept[] = [];
  const byId = new Map(container.concepts.map((concept) => [concept.id, concept]));
  const patchOf = (concept: Concept, cells: string[]): Partial<Concept> => {
    if (field === "value") return pastedConceptValue(concept, cells[0] ?? "");
    const valueCell = cells.slice(1).find((cell) => cell.trim() !== "");
    const value = valueCell === undefined ? {} : pastedConceptValue(concept, valueCell);
    return { label: cells[0] ?? "", ...value };
  };
  rows.forEach((cells, index) => {
    const target = targets[index];
    const existing = target ? byId.get(target) : undefined;
    if (target && existing) written.set(target, patchOf(existing, cells));
    else if (!target) {
      const made = create();
      added.push({ ...made, ...patchOf(made, cells) });
    }
  });

  const concepts = [
    ...container.concepts.map((concept) => (written.has(concept.id) ? { ...concept, ...written.get(concept.id) } : concept)),
    ...added,
  ];
  const newRows: ContentLayoutRowV2[] = added.map((concept) => ({ id: `row-${concept.id}`, columns: [{ id: `col-${concept.id}`, items: [{ type: "concept", id: concept.id }] }] }));
  const rowsAfter = [...layout.rows.slice(0, lastRow + 1), ...newRows, ...layout.rows.slice(lastRow + 1)];
  return { ...container, concepts, contentLayout: { ...layout, rows: rowsAfter } };
}
