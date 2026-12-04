/**
 * «Formato de la tabla»: the height of the titles and of the rows, the frame
 * and the lines (videos 9.2, 19:44 and 9.3, 26:08), in every table, kept when
 * the calculation writes it again and given to the others at once.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { figureColumn, generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { editGeneratedTable, layoutOf, withTableLayouts } from "../src/features/valuations/calculation/generated-table-layout";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { DocumentThemeProvider } from "../src/features/valuations/components/document-theme";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { duplicateBlock } from "../src/features/valuations/services/structure-transfer";
import { ensureTableV2, printsTightRows, setTablePrintLayout, tableLineFormat, tablePrintLayout, type TablePrintLayoutPatch, type TableV2 } from "../src/features/valuations/services/table";
import { countScopeTables, withTableLineFormat } from "../src/features/valuations/services/table-format-scope";
import { decodeStoredTable, serializeTableForSave } from "../src/features/valuations/services/table-persistence";
import "./support/ssr-portal-shim";

const asContent = (table: TableV2) => table as unknown as TableContent;
const own = (id = "t"): TableV2 => ensureTableV2({
  id, title: "Tabla inventada", version: 2,
  columns: [{ id: "a", name: "Concepto" }, { id: "b", name: "Dato" }],
  rows: [1, 2, 3].map((row) => ({ id: `r${row}`, cells: { a: { kind: "value", value: `Fila ${row}` }, b: { kind: "value", value: "1" } } })),
});
const print = (node: ReactNode) => renderToStaticMarkup(<DocumentThemeProvider variant="standard">{node}</DocumentThemeProvider>);
const report = (table: TableV2 | TableContent) => print(<DocumentTable table={table as TableContent} variant="report" />);
const set = (table: TableV2, patch: TablePrintLayoutPatch) => setTablePrintLayout(table, patch);

test("without a choice a table prints exactly as always, and undoing one leaves nothing stored", () => {
  const plain = report(own());
  assert.match(plain, /<th class="[^"]*px-1\.5 py-1 [^"]*"/);
  // Print rule 5: a table with «Automático» takes the document's «Marco de las tablas», none unless one is chosen (video 9.9).
  assert.match(plain, /data-table-frame="none"/);
  assert.doesNotMatch(plain, /height:|border:(?!none)/);
  const back = set(set(own(), { headerHeight: "compact", rowHeight: 20, frame: "thick", rules: "medium" }), { headerHeight: null, rowHeight: null, frame: null, rules: null });
  assert.deepEqual(tablePrintLayout(back), {});
  assert.equal(report(back), plain);
});

test("compact, normal, wide or a value: titles and rows apart", () => {
  const compact = report(set(own(), { headerHeight: "compact", rowHeight: "compact" }));
  assert.match(compact, /py-px leading-\[1\.15\]/);
  assert.match(compact, /py-\[0\.5px\]/);
  const onlyTitles = report(set(own(), { headerHeight: "wide" }));
  assert.match(onlyTitles, /<th class="[^"]*py-2\.5/);
  assert.match(onlyTitles, /<td[^>]*class="[^"]*py-1/);
  const value = report(set(own(), { rowHeight: 34 }));
  assert.match(value, /<td[^>]*style="[^"]*height:34px/);
  assert.equal(tablePrintLayout(set(own(), { rowHeight: 4000 })).rowHeight, 80);
  assert.equal(tablePrintLayout({ schema: { zones: [], rowHeight: "enorme" as never, frame: "doble" as never } }).rowHeight, undefined);
});

test("the frame and the lines have the width chosen, and the last row ends with the frame", () => {
  const html = report(set(own(), { frame: "thick", rules: "medium" }));
  // The one chosen wins, where every table's goes: around its rows, not its headers (video 9.2, 20:50).
  assert.match(html, /<tbody[^>]*style="border:3px solid/);
  assert.doesNotMatch(html, /<table[^>]*border-\[1\.5px\]/);
  assert.equal((html.match(/border-bottom-width:2px/g) ?? []).length, 2);
  assert.match(report(set(own(), { frame: "none" })), /<tbody[^>]*style="border:none/);
});

const rate = () => {
  const table = ensureTableV2(generatedTable("motor-ingresos-tasa", "Tasa", [textColumn("Concepto"), figureColumn("Tasa")], [["Uno", "7%"], ["Dos", "8%"]]));
  return asContent({ ...table, schema: { ...(table.schema ?? { zones: [] }), compact: true } });
};

test("a table of the calculation takes it, keeps it when it is written again and can be made roomier", () => {
  assert.equal(printsTightRows(ensureTableV2(rate())), true);
  const edited = editGeneratedTable(rate(), (table) => asContent(set(ensureTableV2(table), { rowHeight: "wide", frame: "thin" })));
  assert.equal(layoutOf(edited).rowHeight, "wide");
  assert.equal(printsTightRows(ensureTableV2(edited)), false);
  const container = (tables: TableContent[]): Block => ({ id: "motor-ingresos", title: "X", sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables, images: [] });
  const [written] = withTableLayouts([container([rate()])], [container([edited])]);
  assert.deepEqual(tableLineFormat(ensureTableV2(written.tables[0])), { rowHeight: "wide", frame: "thin" });
  // Back to the calculation's.
  const back = editGeneratedTable(written.tables[0], (table) => asContent(set(ensureTableV2(table), { rowHeight: null, frame: null })));
  assert.deepEqual(tableLineFormat(ensureTableV2(back)), {});
  assert.equal(printsTightRows(ensureTableV2(back)), true);
});

test("it is saved, read back and goes with a copy", () => {
  const table = asContent(set(own(), { headerHeight: "compact", rowHeight: 18, frame: "medium", rules: "none" }));
  const saved = ensureTableV2(serializeTableForSave(table));
  const stored = decodeStoredTable({ id: "t", title: saved.title, enabled: true, columns: [], rows: [], schema: JSON.parse(JSON.stringify(saved.schema)) } as never);
  assert.deepEqual(tableLineFormat(stored as TableV2), { headerHeight: "compact", rowHeight: 18, frame: "medium", rules: "none" });
  const sections = duplicateBlock([section("s", [table])], "s", "b-s").sections;
  assert.equal(tableLineFormat(ensureTableV2(sections[0].blocks[1].tables[0])).rowHeight, 18);
});

const section = (id: string, tables: TableContent[], apartados: TableContent[] = []): AppSection => ({
  id, label: "", title: id, sourceFile: "", enabled: true, required: false,
  blocks: [{ id: `b-${id}`, title: "X", sectionLabel: "", enabled: true, required: false, concepts: [], tables, images: [], apartados: apartados.length ? [{ id: `a-${id}`, title: "Y", enabled: true, concepts: [], images: [], tables: apartados }] : [] }],
});

test("«Aplicar a la sección» and «a todo el documento» reach the tables of the calculation and of the subbloques too", () => {
  const sections = [section("uno", [asContent(own("t1"))], [asContent(own("t2"))]), section("dos", [rate()])];
  assert.equal(countScopeTables(sections, "t1", "section"), 2);
  assert.equal(countScopeTables(sections, "t1", "document"), 3);
  const here = withTableLineFormat(sections, "t1", "section", { rowHeight: "compact" });
  assert.equal(tableLineFormat(ensureTableV2(here[0].blocks[0].apartados[0].tables[0])).rowHeight, "compact");
  assert.equal(here[1], sections[1]);
  const everywhere = withTableLineFormat(sections, "t1", "document", { rowHeight: "compact", frame: "thin" });
  assert.deepEqual(layoutOf(everywhere[1].blocks[0].tables[0]).frame, "thin");
  // What the table does not choose goes back to the format's own.
  const cleared = withTableLineFormat(everywhere, "t1", "document", {});
  assert.deepEqual(tableLineFormat(ensureTableV2(cleared[1].blocks[0].tables[0])), {});
});
