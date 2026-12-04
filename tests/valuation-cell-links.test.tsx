/**
 * Video 9.12 (3 Dec 2026): a datum brought to a cell with «Buscar texto»
 * stays linked (obs. 12), and the dot written only to keep the spaces of a
 * shaded label does not print (obs. 9). Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { AppSection, Block, CaratulaFormData, Concept, TableContent } from "../src/features/valuations/model";
import { DocumentParagraph } from "../src/features/valuations/components/document-paragraph";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { settledSnapshot } from "../src/features/valuations/components/workspace/model/settled-snapshot";
import { conceptCellLink, linkedConcept, withCellLinksFollowed, withoutCellLink } from "../src/features/valuations/services/cell-links";
import { withoutSpacerMark } from "../src/features/valuations/services/paragraph-spacer";
import { decodeTableCell, encodeTableCell } from "../src/features/valuations/services/table-persistence";
import { copyBlock, duplicateBlock } from "../src/features/valuations/services/structure-transfer";
import { duplicateTableRow, type TableCellV2, type TableV2 } from "../src/features/valuations/services/table";

const solicitante: Concept = { id: "solicitante", label: "Solicitante", value: "Pedro Ejemplo Ruiz", enabled: true, labelKey: "sol-label", valueKey: "sol-value" };

function table(cells: Record<string, TableCellV2>): TableContent {
  const v2: TableV2 = {
    id: "datos-generales",
    title: "DATOS GENERALES",
    version: 2,
    columns: [{ id: "concepto", name: "Concepto" }, { id: "dato", name: "Dato" }],
    rows: [{ id: "r1", cells: { concepto: { kind: "value", value: "Solicitante" }, ...cells } }],
  };
  return v2 as unknown as TableContent;
}

const block = (id: string, extra: Partial<Block>): Block => ({ id, title: id.toUpperCase(), sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra });

function sections(value: string, cell: TableCellV2): AppSection[] {
  return [
    { id: "caratula", label: "CARÁTULA", title: "CARÁTULA", sourceFile: "", enabled: true, required: true, blocks: [block("bien", { concepts: [{ ...solicitante, value }] })] },
    { id: "datos", label: "DATOS", title: "I-III. DATOS", sourceFile: "", enabled: true, required: true, blocks: [block("tablas", { tables: [table({ dato: cell })] })] },
  ];
}

const cellOf = (all: AppSection[]) => (all[1].blocks[0].tables[0] as unknown as TableV2).rows[0].cells.dato;
const linked: TableCellV2 = { kind: "value", value: "Pedro Ejemplo Ruiz", link: conceptCellLink(solicitante) };

test("a cell linked to the carátula's solicitante shows it as it is now", () => {
  const next = withCellLinksFollowed(sections("Pedro Ejemplo", linked), []);
  assert.deepEqual(cellOf(next), { kind: "value", value: "Pedro Ejemplo", link: "value:sol-value" });
  // Nothing to follow: the same array, so it runs on every edit.
  const settled = sections("Pedro Ejemplo", { ...linked, value: "Pedro Ejemplo" });
  assert.equal(withCellLinksFollowed(settled, []), settled);
  assert.equal(linkedConcept(next, "value:sol-value")?.sectionTitle, "CARÁTULA");
});

test("a cell linked to a signer's datum follows the signatures", () => {
  const cell: TableCellV2 = { kind: "value", value: "Ing. Antes", link: "signer:f1:name" };
  const next = withCellLinksFollowed(sections("x", cell), [{ name: "Ing. Laura Inventada", cedula: "123", role: "" }]);
  assert.equal((cellOf(next) as { value: string }).value, "Ing. Laura Inventada");
});

test("a datum no longer in the valuation leaves the last text; a copied cell (no link) never changes", () => {
  const gone: TableCellV2 = { kind: "value", value: "Último texto", link: "value:ya-no-existe" };
  assert.equal((cellOf(withCellLinksFollowed(sections("x", gone), [])) as { value: string }).value, "Último texto");
  const copied: TableCellV2 = { kind: "value", value: "Pedro Ejemplo Ruiz" };
  const all = sections("Otro", copied);
  assert.equal(withCellLinksFollowed(all, []), all);
});

test("«Desvincular» keeps the text and follows nothing after", () => {
  const unlinked = withoutCellLink(linked);
  assert.deepEqual(unlinked, { kind: "value", value: "Pedro Ejemplo Ruiz" });
  const all = sections("Cambiado", unlinked);
  assert.equal(withCellLinksFollowed(all, []), all);
});

test("every edit of the editor follows the link: writing the carátula's datum changes the cell", () => {
  const caratula = { firmas: [] } as unknown as CaratulaFormData;
  const meta = {} as never;
  const before = { caratula, meta, sections: sections("Pedro Ejemplo Ruiz", linked) };
  const after = settledSnapshot(before, { ...before, sections: sections("Pedro Ejemplo", linked) });
  assert.equal((cellOf(after.sections) as { value: string }).value, "Pedro Ejemplo");
});

test("the link goes with the table when it is copied or duplicated, and with a duplicated row", () => {
  const all = sections("Pedro Ejemplo Ruiz", linked);
  const copy = copyBlock(all[1].blocks[0], all);
  assert.equal(((copy.tables[0] as unknown as TableV2).rows[0].cells.dato as { link?: string }).link, "value:sol-value");
  const duplicated = duplicateBlock(all, "datos", "tablas");
  assert.ok("sections" in duplicated && duplicated.sections);
  const blocks = duplicated.sections[1].blocks;
  assert.equal(blocks.length, 2);
  for (const item of blocks) assert.equal(((item.tables[0] as unknown as TableV2).rows[0].cells.dato as { link?: string }).link, "value:sol-value");
  const rows = duplicateTableRow(all[1].blocks[0].tables[0] as unknown as TableV2, 0).rows;
  assert.equal((rows[1].cells.dato as { link?: string }).link, "value:sol-value");
  // A copy without the data comes blank and linked to nothing.
  const empty = copyBlock(all[1].blocks[0], all, { includeData: false });
  assert.equal(((empty.tables[0] as unknown as TableV2).rows[0].cells.dato as { link?: string }).link, undefined);
});

test("the link is saved and read back, with or without a format of its own", () => {
  for (const cell of [linked, { ...linked, format: { type: "text" as const } }, { kind: "value" as const, value: "", link: "signer:f1:name" }]) {
    const stored = encodeTableCell(cell);
    assert.equal(stored.text, null);
    assert.deepEqual(decodeTableCell({ text: stored.text, numeric: null, boolean: null, date: null, complex: stored.complex, calculated: stored.calculated }), cell);
  }
  // A plain value is stored as before.
  assert.deepEqual(encodeTableCell({ kind: "value", value: "Hola" }), { text: "Hola", complex: null, calculated: false });
});

test("a dot written only to keep the spaces of a label prints blank; any other text as written", () => {
  assert.equal(withoutSpacerMark(".          MOTOR Y SISTEMA"), "\u200B          MOTOR Y SISTEMA");
  assert.equal(withoutSpacerMark(". Nota"), ". Nota");
  assert.equal(withoutSpacerMark("...   espera"), "...   espera");
  assert.equal(withoutSpacerMark("Texto."), "Texto.");
  const concept: Concept = { id: "p", label: "", value: ".        VIDA ÚTIL DEL BIEN", type: "paragraph", enabled: true };
  const html = renderToStaticMarkup(<PrintVersionProvider version={5}><DocumentParagraph concept={concept} tagStyle="shaded" /></PrintVersionProvider>);
  assert.ok(!html.includes(">."), html);
  assert.ok(html.includes("VIDA ÚTIL DEL BIEN"));
  // A dictamen concluded before rule 5 prints as it did.
  const before = renderToStaticMarkup(<PrintVersionProvider version={4}><DocumentParagraph concept={concept} tagStyle="shaded" /></PrintVersionProvider>);
  assert.ok(before.includes(".        VIDA"), before);
});
