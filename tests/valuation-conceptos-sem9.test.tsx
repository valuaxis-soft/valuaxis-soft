/**
 * Week 9 of the appraiser's videos, concepts (9.6–9.9) and tables (9.12):
 * «Quitar huecos por columna», «Formato de celda» and «Alineación» per
 * concept, MXN, a paste of several rows, the place a link keeps, the blank
 * title, and «Duplicar», «Mover a…», «Insertar tabla debajo» and the
 * document's format for tables. Every datum is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { DocumentThemeProvider } from "../src/features/valuations/components/document-theme";
import { createConcept, createTable } from "../src/features/valuations/components/workspace/model/content-factories";
import { linkConceptFully, linkConceptValueOnly } from "../src/features/valuations/concept-links";
import { conceptMetadataFromContent, hydrateConceptMetadata, readConceptCell } from "../src/features/valuations/metadata";
import type { Apartado, AppSection, Block, Concept, ContentLayout, TableContent } from "../src/features/valuations/model";
import { mergeFlowingRows, FLOW_GROUP_MAX_ROWS } from "../src/features/valuations/services/column-flow";
import { applyConceptCellFormat, effectiveCellStyle } from "../src/features/valuations/services/concept-cell-format";
import { pasteConceptRows, pastedHtmlHasRows, pastedRows } from "../src/features/valuations/services/concept-paste";
import { flowingColumns, withColumnGaps, withLabelGuide } from "../src/features/valuations/services/concept-presentation";
import { conceptTitlePlaceholder } from "../src/features/valuations/services/concept-types";
import { conceptValueFormatOptions, withPrintedCurrency } from "../src/features/valuations/services/concept-value-format";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import {
  contentItemLockReason,
  duplicateContentItem,
  insertTableAfter,
  moveContentItemTo,
  transferPositions,
} from "../src/features/valuations/services/structure-transfer";
import { documentTableLineFormat, tableDocumentFormat, withDocumentTableFormat, withTableLineFormat } from "../src/features/valuations/services/table-format-scope";
import { ensureTableV2, tableLineFormat } from "../src/features/valuations/services/table";
import { resolveContentLayout } from "../src/features/valuations/services/content-layout";
import "./support/ssr-portal-shim";

const concept = (id: string, label: string, value: string, extra: Partial<Concept> = {}): Concept => ({ id, label, value, enabled: true, ...extra });

const twoColumns = (...pairs: Array<[string, string]>): ContentLayout => ({
  version: 2,
  rows: pairs.map(([left, right], index) => ({
    id: `r${index}`,
    columns: [{ id: `l${index}`, items: [{ type: "concept", id: left }] }, { id: `d${index}`, items: [{ type: "concept", id: right }] }],
  })),
});

const apartado = (id: string, extra: Partial<Apartado> = {}): Apartado => ({
  id, title: `Subbloque ${id}`, enabled: true, concepts: [], images: [], tables: [], ...extra,
} as Apartado);

const block = (extra: Partial<Block>): Block => ({
  id: "bloque", title: "DATOS GENERALES", sectionLabel: "I", enabled: true, required: false,
  concepts: [], apartados: [], tables: [], images: [], ...extra,
} as Block);

const section = (id: string, blocks: Block[]): AppSection => ({ id, title: id.toUpperCase(), label: id, enabled: true, blocks } as unknown as AppSection);

const printed = (target: Block, version = CURRENT_PRINT_VERSION) => renderToStaticMarkup(
  <PrintVersionProvider version={version}>
    <DocumentThemeProvider variant="standard">
      {documentBlockFlowItems(target, { printVersion: version }).map((item) => <div key={item.id}>{item.node}</div>)}
    </DocumentThemeProvider>
  </PrintVersionProvider>,
);

/* ------------------------------------------------------------------ */
/*  9.7.20, 9.8.2–3, 9.8.13: «Quitar huecos por columna»               */
/* ------------------------------------------------------------------ */

const VEHICLE = [
  concept("marca", "Marca", "Suzuki"),
  concept("color", "Color", "Gris oxford metálico con franjas laterales en negro mate y detalles cromados"),
  concept("modelo", "Modelo", "Jimny"),
  concept("vin", "VIN", "JS3TX0000R0000000", { spacingBefore: 15 }),
  concept("anio", "Año", "2024"),
  concept("motor", "Motor", "1.5 L"),
];

test("with «Quitar huecos por columna» the rows of two columns print as one group whose columns run on their own", () => {
  const layout = twoColumns(["marca", "color"], ["modelo", "vin"], ["anio", "motor"]);
  assert.deepEqual(mergeFlowingRows(layout.rows, undefined, () => true), layout.rows, "off: as before");
  const [group] = mergeFlowingRows(layout.rows, "all", () => true);
  assert.equal(group.flowRows?.length, 3);
  assert.deepEqual(group.columns[0].items.map((item) => item.id), ["marca", "modelo", "anio"]);
  assert.deepEqual(group.columns[1].items.map((item) => item.id), ["color", "vin", "motor"]);
  assert.deepEqual(group.flowing, [true, true]);
  assert.deepEqual(flowingColumns("left", 2), [true, false]);
  assert.deepEqual(flowingColumns("center", 3), [false, true, false]);

  // A row with an image, or of another width, closes the group; a long list breaks into groups.
  const mixed = mergeFlowingRows(layout.rows, "all", (row) => row.id !== "r1");
  assert.equal(mixed.length, 3);
  const long = Array.from({ length: FLOW_GROUP_MAX_ROWS + 2 }, (_, index) => [`a${index}`, `b${index}`] as [string, string]);
  assert.equal(mergeFlowingRows(twoColumns(...long).rows, "all", () => true).length, 2);

  const html = printed(block({ concepts: VEHICLE, contentLayout: layout, conceptPresentation: { columnGaps: "all" } }));
  assert.match(html, /data-column-flow=""/);
  for (const value of ["Suzuki", "JS3TX0000R0000000", "1.5 L"]) assert.ok(html.includes(value), value);
  assert.doesNotMatch(printed(block({ concepts: VEHICLE, contentLayout: layout }), 4), /data-column-flow/, "off, concluded with rules 4: the rows print as before");
});

test("QA 4 dic (9.8.2): with «Quitar huecos» off, «Espacio antes» moves only its column; rows without room keep their height together", () => {
  const layout = twoColumns(["marca", "color"], ["modelo", "vin"], ["anio", "motor"]);
  // The VIN (right column, second row) carries 1 line before: from its row on, only the right column flows.
  const html = printed(block({ concepts: VEHICLE, contentLayout: layout }));
  assert.match(html, /data-flowing-column="1"/);
  assert.doesNotMatch(html, /data-flowing-column="0"/, "the left column keeps its rows");
  // The first row, before any room, prints as before: Marca and Color side by side in a plain row.
  assert.equal(html.split("data-column-flow").length - 1, 1);
  assert.ok(html.indexOf("Marca:") < html.indexOf("data-column-flow"));
  // Without any spacing nothing groups (video 9.7, 06:20: every row at the same height).
  const plain = VEHICLE.map((item) => ({ ...item, spacingBefore: 0, spacingAfter: 0 }));
  assert.doesNotMatch(printed(block({ concepts: plain, contentLayout: layout })), /data-column-flow/);
});

test("the sangría and «Quitar huecos» are kept apart, and both survive a save", () => {
  const both = withColumnGaps({ mode: "custom", labelGuideOffsetPx: 140 }, "right");
  assert.deepEqual(withLabelGuide(both, undefined), { columnGaps: "right" });
  assert.equal(withColumnGaps(both, undefined)?.columnGaps, undefined);
  const saved = hydrateConceptMetadata({ payload: { cellStyle: "shaded", cellFit: "content", align: "center" } });
  assert.deepEqual([saved.cellStyle, saved.cellFit, saved.align], ["shaded", "content", "center"]);
  assert.deepEqual(readConceptCell({ cellStyle: "neon", align: "up" }), {});
  const metadata = conceptMetadataFromContent({ ...concept("a", "A", "1"), cellStyle: "boxed", align: "right" } as never);
  assert.equal(metadata.cellStyle, "boxed");
  assert.equal(metadata.align, "right");
});

/* ------------------------------------------------------------------ */
/*  9.7.10–12, 9.8.4–5: «Formato de celda» and «Alineación» per concept */
/* ------------------------------------------------------------------ */

test("a concept's own cell format shades it alone; a row styled before keeps printing so for the others", () => {
  const container = { concepts: [concept("a", "Uso", "Particular"), concept("b", "Placas", "ABC-123-D")], contentLayout: undefined as ContentLayout | undefined };
  const layout: ContentLayout = { version: 2, rows: [{ id: "r", tagStyle: "shaded", columns: [{ id: "c1", items: [{ type: "concept", id: "a" }] }, { id: "c2", items: [{ type: "concept", id: "b" }] }] }] };
  assert.equal(effectiveCellStyle({}, layout.rows[0]), "shaded-boxed");
  const next = applyConceptCellFormat(container, layout, ["a"], { cellStyle: "color", cellFit: "content", align: "center" });
  const [a, b] = next.concepts;
  assert.deepEqual([a.cellStyle, a.cellFit, a.align], ["color", "content", "center"]);
  assert.equal(b.cellStyle, "shaded-boxed", "the neighbour keeps what its row gave it");
  assert.equal(next.contentLayout?.rows[0].tagStyle, undefined);
  const cleared = applyConceptCellFormat(next, next.contentLayout!, ["a"], { cellStyle: undefined });
  assert.equal(cleared.concepts[0].cellFit, undefined, "a width only goes with a background or a frame");

  const html = printed(block({ concepts: next.concepts, contentLayout: next.contentLayout }));
  assert.match(html, /data-cell-style="color"/);
  assert.match(html, /data-cell-style="shaded-boxed"/);
  assert.match(html, /data-cell-fit="content"/);
  assert.match(html, /data-concept-align="center"/);
});

test("QA 4 dic (9.8.10): an aligned concept prints its value at the size of the others, and a paragraph takes its alignment too", () => {
  const html = printed(block({ concepts: [concept("a", "Año", "2021", { align: "center" }), concept("b", "Marca", "Suzuki")] }));
  const aligned = /<div[^>]*data-concept-align="center"[^>]*>/.exec(html)?.[0] ?? "";
  // The line itself carries the value's size: nothing inherits the page's 16 px.
  assert.match(aligned, /text-\[11px\]/);
  assert.doesNotMatch(html, /text-\[length:inherit\]/);
  // A paragraph keeps the justified text of every paragraph unless it is aligned.
  const paragraph = (align?: "center" | "right") => printed(block({ concepts: [concept("p", "", "Texto inventado del párrafo.", { type: "paragraph", ...(align ? { align } : {}) })] }));
  assert.match(paragraph("center"), /text-align:center[^]*<p class="[^"]*text-justify[^"]*" style="text-align:inherit"/);
  assert.doesNotMatch(paragraph(), /text-align:inherit/);
});

/* ------------------------------------------------------------------ */
/*  9.6.32: MXN                                                          */
/* ------------------------------------------------------------------ */

test("an amount prints with its currency from print version 5: MXN, and «M.N.» from print version 6 (R2 of 6 Dec 2026)", () => {
  const amount = concept("valor", "Valor comercial", "4660990", { type: "currency" });
  assert.equal(withPrintedCurrency(amount, "$4,660,990.00"), "$4,660,990.00 MXN");
  assert.equal(withPrintedCurrency(concept("m", "Frente", "7.5", { type: "number", valueFormat: "m" }), "7.50 m"), "7.50 m");
  // R2 turns 9.8's choice around: «M.N.» is offered, «MXN» only stays where it was chosen.
  assert.ok(conceptValueFormatOptions().some((option) => option.value === "mxn-mn"));
  assert.ok(!conceptValueFormatOptions().some((option) => option.value === "mxn"));
  assert.ok(conceptValueFormatOptions("mxn").some((option) => option.value === "mxn"));
  const target = block({ concepts: [amount] });
  assert.ok(printed(target).includes("$4,660,990.00 M.N."));
  assert.ok(printed(target, 5).includes("$4,660,990.00 MXN"), "a dictamen concluded with print rules 5 keeps MXN");
  assert.ok(!printed(target, 4).includes("MXN"), "a dictamen concluded before prints as it did");
});

/* ------------------------------------------------------------------ */
/*  9.8.1: a link takes the datum, not the place                        */
/* ------------------------------------------------------------------ */

test("linking keeps the concept's own spacing, width and cell format", () => {
  const source = concept("src", "Solicitante", "Ana Pruebas Ficticia", { spacingBefore: 30, cellStyle: "shaded" });
  const own = concept("own", "Solicitante", "", { spacingBefore: 0 });
  for (const link of [linkConceptFully, linkConceptValueOnly]) {
    const linked = link(source, "own", own);
    assert.equal(linked.value, "Ana Pruebas Ficticia");
    assert.equal(linked.spacingBefore, 0);
    assert.equal(linked.cellStyle, undefined);
  }
});

/* ------------------------------------------------------------------ */
/*  9.8.8: several rows pasted at once                                   */
/* ------------------------------------------------------------------ */

test("rows pasted from Excel fill the concept and the ones under it, and add the missing ones", () => {
  assert.equal(pastedRows("una línea"), null);
  assert.deepEqual(pastedRows("Marca\tSuzuki\r\nModelo\tJimny\n"), [["Marca", "Suzuki"], ["Modelo", "Jimny"]]);
  assert.ok(pastedHtmlHasRows("<table><tr><td>a</td></tr><tr><td>b</td></tr></table>"));
  assert.ok(!pastedHtmlHasRows("<p>a</p>"));
  const container: { concepts: Concept[]; contentLayout?: ContentLayout } = { concepts: [concept("a", "", ""), concept("b", "", ""), concept("x", "Otro", "fijo")] };
  const layout = twoColumns(["a", "x"]);
  layout.rows.push({ id: "r9", columns: [{ id: "l9", items: [{ type: "concept", id: "b" }] }, { id: "d9", items: [{ type: "concept", id: "z" }] }] });
  let made = 0;
  const next = pasteConceptRows(container, layout, "a", "label", [["Marca", "Suzuki"], ["Modelo", "Jimny"], ["Año", "2024"]], () => concept(`n${++made}`, "", ""));
  assert.deepEqual(next.concepts.map((item) => [item.label, item.value]), [["Marca", "Suzuki"], ["Modelo", "Jimny"], ["Otro", "fijo"], ["Año", "2024"]]);
  assert.equal(next.contentLayout?.rows.length, 3);
});

/* ------------------------------------------------------------------ */
/*  9.8.10: a new concept comes without «Nuevo concepto»                 */
/* ------------------------------------------------------------------ */

test("a new concept's title is blank, with its kind as the placeholder", () => {
  const text = createConcept();
  assert.equal(text.label, "");
  assert.equal(conceptTitlePlaceholder(text), "Nuevo concepto");
  assert.equal(conceptTitlePlaceholder(createConcept(undefined, "date")), "Fecha");
});

/* ------------------------------------------------------------------ */
/*  9.12.10, 11, 13: tables and images                                  */
/* ------------------------------------------------------------------ */

const ownTable = (id: string, title: string): TableContent => ({ ...createTable(), id, title } as TableContent);

function documentWithTables(): AppSection[] {
  const sub = apartado("sub", {
    concepts: [concept("c1", "Marca", "Suzuki"), concept("c2", "Modelo", "Jimny"), concept("c3", "Año", "2024")],
    tables: [ownTable("tbl-a", "VIDA ÚTIL")],
    images: [{ id: "img-1", title: "Frente", src: "https://example.test/frente.jpg", enabled: true } as never],
  });
  sub.contentLayout = {
    version: 2,
    rows: [
      ...["c1", "c2", "c3"].map((id) => ({ id: `row-${id}`, columns: [{ id: `col-${id}`, items: [{ type: "concept" as const, id }] }] })),
      { id: "row-t", columns: [{ id: "col-t", items: [{ type: "table" as const, id: "tbl-a" }] }] },
      { id: "row-i", columns: [{ id: "col-i", items: [{ type: "image" as const, id: "img-1" }] }] },
    ],
  };
  return [
    section("maquinaria", [block({ id: "b1", apartados: [sub] }), block({ id: "b2", title: "VIDA ÚTIL" })]),
    section("conclusion", [block({ id: "b3", title: "CONCLUSIÓN" })]),
  ];
}
const SUB = { sectionId: "maquinaria", blockId: "b1", apartadoId: "sub" };
const subOf = (sections: AppSection[]) => sections[0].blocks[0].apartados[0];
const orderOf = (container: Apartado | Block) => resolveContentLayout(container).rows.map((row) => row.columns.map((column) => column.items[0]?.id).join("+"));

test("«Duplicar» puts a copy of a table or an image right after it", () => {
  const sections = documentWithTables();
  const tables = duplicateContentItem(sections, SUB, { type: "table", id: "tbl-a" });
  assert.ok(tables.changed);
  const sub = subOf(tables.sections);
  assert.equal(sub.tables.length, 2);
  const copy = sub.tables[1];
  assert.notEqual(copy.id, "tbl-a");
  assert.equal(copy.title, "VIDA ÚTIL");
  assert.deepEqual(orderOf(sub), ["c1", "c2", "c3", "tbl-a", copy.id, "img-1"]);

  const images = duplicateContentItem(sections, SUB, { type: "image", id: "img-1" });
  assert.equal(subOf(images.sections).images.length, 2);
  assert.equal(orderOf(subOf(images.sections)).length, 6, "the copy in a row of its own, once");

  // What the calculation writes is not copied.
  assert.match(contentItemLockReason([{ ...sections[0], blocks: [block({ id: "b1", tables: [ownTable("motor-x", "Calc")] })] }], { sectionId: "maquinaria", blockId: "b1" }, { type: "table", id: "motor-x" }) ?? "", /cálculo/);
  // QA 4 dic (9.12.10): a photo of Datos generales duplicates from its «…» as from «Seleccionar conceptos»; the copy keeps the file.
  const datos = [{ ...sections[0], id: "datos" }];
  const datosAddress = { ...SUB, sectionId: "datos" };
  assert.equal(contentItemLockReason(datos, datosAddress, { type: "image", id: "img-1" }), null);
  const copied = duplicateContentItem(datos, datosAddress, { type: "image", id: "img-1" });
  assert.ok(copied.changed);
  assert.equal(subOf(copied.sections).images.length, 2);
});

test("«Mover a…» takes a table to another section or to another place of its own, with its id", () => {
  const sections = documentWithTables();
  const moved = moveContentItemTo(sections, SUB, { type: "table", id: "tbl-a" }, { sectionId: "conclusion", blockId: "b3" });
  assert.ok(moved.changed);
  assert.equal(subOf(moved.sections).tables.length, 0);
  assert.deepEqual(orderOf(subOf(moved.sections)), ["c1", "c2", "c3", "img-1"]);
  const destination = moved.sections[1].blocks[0];
  assert.deepEqual(destination.tables.map((table) => table.id), ["tbl-a"]);
  assert.ok(resolveContentLayout(destination).rows.some((row) => row.columns.some((column) => column.items[0]?.id === "tbl-a")));

  const options = transferPositions(sections, SUB, { item: { type: "table", id: "tbl-a" } });
  assert.ok(!options.some((option) => option.label.includes("VIDA ÚTIL")), "the table is not a place for itself");
  const up = moveContentItemTo(sections, SUB, { type: "table", id: "tbl-a" }, SUB, options.find((option) => option.label.includes("Modelo"))!.position);
  assert.deepEqual(orderOf(subOf(up.sections)), ["c1", "tbl-a", "c2", "c3", "img-1"]);
  assert.ok(!moveContentItemTo(sections, SUB, { type: "table", id: "tbl-a" }, SUB).changed, "without a place, not into where it is");
});

test("«Insertar tabla debajo» puts the new table under the concept, not at the end", () => {
  const sections = documentWithTables();
  const table = ownTable("tbl-new", "Tabla");
  const result = insertTableAfter(sections, SUB, { type: "concept", id: "c1" }, table);
  assert.deepEqual(orderOf(subOf(result.sections)), ["c1", "tbl-new", "c2", "c3", "tbl-a", "img-1"]);
  assert.ok(!insertTableAfter([section("caratula", [block({ id: "b1" })])], { sectionId: "caratula", blockId: "b1" }, { type: "concept", id: "x" }, table).changed);
});

test("a new table takes the format «Aplicar a todo el documento» gave the others", () => {
  const sections = documentWithTables();
  assert.equal(documentTableLineFormat(sections), null, "the factory format: nothing to inherit");
  assert.equal(withDocumentTableFormat(ownTable("tbl-n", "Nueva"), sections).id, "tbl-n");
  const formatted = withTableLineFormat(sections, "tbl-a", "document", { frame: "thick", rules: "none", rowHeight: "compact" } as never);
  const shared = documentTableLineFormat(formatted);
  assert.ok(shared && Object.keys(shared).length > 0);
  const fresh = ensureTableV2(withDocumentTableFormat(ownTable("tbl-n", "Nueva"), formatted));
  assert.deepEqual(tableLineFormat(fresh), shared);

  // Tables that differ: the new one takes what «Aplicar a todo el documento» left (QA 4 dic, 9.12.13); never applied, as it comes.
  const mixed = duplicateContentItem(formatted, SUB, { type: "table", id: "tbl-a" });
  const sub = subOf(mixed.sections);
  const differing = mixed.sections.map((item, index) => index ? item : { ...item, blocks: [{ ...item.blocks[0], apartados: [{ ...sub, tables: [sub.tables[0], ownTable(sub.tables[1].id, "otra")] }] }, item.blocks[1]] });
  assert.deepEqual(documentTableLineFormat(differing), shared);
  const unapplied = differing.map((item) => ({ ...item, blocks: item.blocks.map((entry) => ({ ...entry, apartados: entry.apartados.map((apartado) => ({ ...apartado,
    tables: apartado.tables.map((table) => { const v2 = ensureTableV2(table); const { documentFormat: _stamp, ...schema } = v2.schema ?? { zones: [] }; return { ...v2, schema } as never; }) })) })) }));
  assert.equal(documentTableLineFormat(unapplied), null);
});

test("QA 4 dic (9.12.13): a new table takes the width too, and the last format of the document though one table was changed apart", () => {
  const sections = documentWithTables();
  const source = ensureTableV2(subOf(sections).tables[0]);
  const format = tableDocumentFormat({ schema: { ...source.schema!, widthMode: "content", frame: "thick", rowHeight: "compact" } as never });
  assert.equal(format.widthMode, "content");
  const formatted = withTableLineFormat(sections, "tbl-a", "document", format);
  assert.equal(ensureTableV2(subOf(formatted).tables[0]).schema?.widthMode, "content", "«Aplicar» gives the width as well");
  const fresh = ensureTableV2(withDocumentTableFormat(ownTable("tbl-n", "Nueva"), formatted));
  assert.equal(fresh.schema?.widthMode, "content");
  assert.equal(tableLineFormat(fresh).frame, "thick");

  // One of them changed apart: the next new table still takes what was applied to the document.
  const apart = formatted.map((item, index) => index ? item : { ...item, blocks: [{ ...item.blocks[0], apartados: [{ ...subOf(formatted), tables: [ownTable("tbl-otra", "Otra"), ...subOf(formatted).tables] }] }, ...item.blocks.slice(1)] });
  const later = ensureTableV2(withDocumentTableFormat(ownTable("tbl-m", "Más"), apart));
  assert.equal(later.schema?.widthMode, "content");
  assert.equal(tableLineFormat(later).frame, "thick");
});

test("QA 4 dic: the editor says which concept carries «Espacio antes» or «después», as it says its cell format", async () => {
  const { conceptFormatNote } = await import("../src/features/valuations/services/concept-cell-format");
  assert.equal(conceptFormatNote(concept("a", "VIN", "X")), null);
  assert.equal(conceptFormatNote(concept("a", "VIN", "X", { spacingBefore: 45 })), "Espacio antes 45 pt");
  assert.equal(conceptFormatNote(concept("a", "VIN", "X", { align: "center", spacingBefore: 15, spacingAfter: 5 })), "Formato de celda: alineación: centro · Espacio antes 15 pt, después 5 pt");
});
