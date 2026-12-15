/**
 * The widths of a table's columns in the editor (video obs1, 14 Dec 2026):
 * the long texts of a comparable cut, «Autoajustar», the width given by hand
 * that stays, and the dictamen printed as before. Invented addresses.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { EDITOR_ADDRESS_PX, EDITOR_LONG_TEXT_PX, figureColumn, generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout, editGeneratedTable, layoutOf, sourceOf } from "../src/features/valuations/calculation/generated-table-layout";
import { machineryMarketBlocks, machineryMarketTableId } from "../src/features/valuations/calculation/machinery-document";
import { EMPTY_MACHINERY_ITEM } from "../src/features/valuations/calculation/machinery-types";
import { marketDocumentBlocks } from "../src/features/valuations/calculation/market-document";
import { COMPARABLE_TYPES, defaultMarketSettings, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { DocumentThemeProvider } from "../src/features/valuations/components/document-theme";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import type { TableContent } from "../src/features/valuations/model";
import { DEFAULT_PAGE_PRESENTATION } from "../src/features/valuations/services/page-presentation";
import { clearColumnWidths, columnWidthOf, editorMaxWidthOf, ensureTableV2, setColumnWidth, type TableV2 } from "../src/features/valuations/services/table";
import { tableContextMenu, tableFormatGroup, withTableFormatGroup } from "../src/features/valuations/services/table-context-menu";
import { baseTemplateSections } from "../src/features/valuations/services/base-template-document";
import { COLUMN_WIDTH_MAX, COLUMN_WIDTH_MIN, EDITOR_SHRUNK_COLUMN_PX, EDITOR_WRITING_COLUMN_PX, editorColumnBase, editorColumnWidths, hasBlankCell, parseColumnWidth } from "../src/features/valuations/services/table-editor-widths";
import { workbookMarket } from "./machinery-workbook.fixture";
import "./support/ssr-portal-shim";

const sum = (widths: number[]) => widths.reduce((total, width) => total + width, 0);

/* ------------------------------------------------------------------ */
/*  The widths                                                         */
/* ------------------------------------------------------------------ */

// The table of the video: REF., UBICACIÓN, USO DE SUELO and the line of characteristics that took 2,377 px.
const OBS1 = [{ content: 59 }, { content: 610, cap: EDITOR_ADDRESS_PX }, { content: 157 }, { content: 2377, cap: EDITOR_LONG_TEXT_PX }];

test("a column follows its content up to its cap; a width given by hand and the capture's fields win", () => {
  assert.equal(editorColumnBase({ content: 2377, cap: 250 }), 250, "the long line is cut");
  assert.equal(editorColumnBase({ content: 140, cap: 250 }), 140, "a short one is not widened to the cap");
  assert.equal(editorColumnBase({ content: 2377 }), 2377, "a column without a cap shows its whole text, as before (video 10.2)");
  assert.equal(editorColumnBase({ content: 2377, cap: 250, fixed: 100 }), 100, "the width given by hand, under the cap");
  assert.equal(editorColumnBase({ content: 2377, cap: 250, fixed: 900 }), 900, "and over it");
  assert.equal(editorColumnBase({ content: 40, least: 96 }), 96, "a field of the capture always has its room");
  assert.equal(editorColumnBase({ content: 100, extra: 24 }), 124, "and the arrow of a list beside it");
  assert.deepEqual(editorColumnWidths(OBS1), [59, 560, 157, 250], "before the screen is measured");
});

test("obs1: on a 1366 px screen the long texts give way and the table does not scroll; nothing else narrows", () => {
  // 1,132 px of table less the row's number, handle and actions.
  const widths = editorColumnWidths(OBS1, { available: 776, stretch: true });
  assert.ok(sum(widths) <= 776, `fits: ${widths.join(", ")}`);
  assert.equal(widths[0], 59);
  assert.equal(widths[2], 157);
  assert.ok(widths[1] < 560 && widths[1] >= EDITOR_SHRUNK_COLUMN_PX);
  assert.ok(widths[3] < 250 && widths[3] >= EDITOR_SHRUNK_COLUMN_PX);
});

test("a table that cannot fit narrows its capped columns to their least and scrolls for the rest", () => {
  const widths = editorColumnWidths(OBS1, { available: 300 });
  assert.deepEqual(widths, [59, EDITOR_SHRUNK_COLUMN_PX, 157, EDITOR_SHRUNK_COLUMN_PX]);
  // A cap under the least is its own floor; a width given by hand never narrows; a table without caps is as before.
  assert.deepEqual(editorColumnWidths([{ content: 500, cap: 120 }, { content: 900, cap: 250, fixed: 400 }], { available: 100 }), [120, 400]);
  assert.deepEqual(editorColumnWidths([{ content: 500 }, { content: 900 }], { available: 100 }), [500, 900]);
  assert.deepEqual(editorColumnWidths([{ content: 900, cap: 250, least: 200 }], { available: 100 }), [200], "never under what its fields need");
});

test("with room to spare, a table at the width of the page fills it and one fitted to its content does not", () => {
  const page = editorColumnWidths(OBS1, { available: 1170, stretch: true });
  assert.ok(sum(page) <= 1170 && sum(page) >= 1166, `fills the page: ${page.join(", ")}`);
  assert.ok(page[3] <= 300, "the characteristics stay about their 250 px");
  assert.deepEqual(editorColumnWidths(OBS1, { available: 1170, stretch: false }), [59, 560, 157, 250], "«Ajustar al contenido»: no room of more");
});

test("a width given by hand is exactly that width, whatever the room (it used to grow with the table: 100 px showed as 210)", () => {
  const widths = editorColumnWidths([{ content: 59 }, { content: 610, cap: 560, fixed: 100 }, { content: 157 }, { content: 2377, cap: 250, fixed: 250 }], { available: 1000, stretch: true });
  assert.equal(widths[1], 100);
  assert.equal(widths[3], 250);
  assert.ok(sum(widths) <= 1000 && sum(widths) >= 998, "the others take the room");
  // Every column with its width: they all grow, as the page prints them.
  assert.deepEqual(editorColumnWidths([{ content: 10, fixed: 100 }, { content: 10, fixed: 300 }], { available: 800, stretch: true }), [200, 600]);
  assert.deepEqual(editorColumnWidths([{ content: 10, fixed: 100 }, { content: 10, fixed: 300 }], { available: 800 }), [100, 300]);
});

/* ------------------------------------------------------------------ */
/*  Room to write in «Ajustar al contenido»                            */
/* ------------------------------------------------------------------ */

// «Datos Generales» of the base template «Equipo y maquinaria» at 1512 px: «Concepto» 157 px, «Dato» 60 px, 531 px of room.
const DATOS = [{ content: 157 }, { content: 60, writing: true }];

test("a column with cells to fill keeps room to write in «Ajustar al contenido»; filled, it follows what it holds as before", () => {
  assert.deepEqual(editorColumnWidths([{ content: 157 }, { content: 60 }], { available: 531 }), [157, 60], "what it measured: «Dato» as wide as its header");
  assert.deepEqual(editorColumnWidths(DATOS, { available: 531 }), [157, EDITOR_WRITING_COLUMN_PX]);
  assert.deepEqual(editorColumnWidths(DATOS), [157, EDITOR_WRITING_COLUMN_PX], "before the screen is measured too");
  assert.ok(EDITOR_WRITING_COLUMN_PX >= 150, "a name fits: about twenty characters");
  // Wider content is followed as always; a width given by hand and a cap win.
  assert.equal(editorColumnBase({ content: 420, writing: true }), 420);
  assert.equal(editorColumnBase({ content: 60, writing: true, fixed: 48 }), 48);
  assert.equal(editorColumnBase({ content: 60, writing: true, cap: 120 }), 120);
  assert.equal(editorColumnBase({ content: 60, writing: true, extra: 24 }), EDITOR_WRITING_COLUMN_PX + 24);
});

test("the room to write never makes a table scroll: it gives way before the columns leave the screen", () => {
  const columns = Array.from({ length: 6 }, () => ({ content: 60, writing: true }));
  assert.deepEqual(editorColumnWidths(columns, { available: 2000 }), columns.map(() => EDITOR_WRITING_COLUMN_PX));
  const tight = editorColumnWidths(columns, { available: 531 });
  assert.ok(sum(tight) <= 531 && tight.every((width) => width >= 60), `fits: ${tight.join(", ")}`);
  assert.deepEqual(editorColumnWidths(columns, { available: 300 }), columns.map(() => 60), "and never under what it holds");
  // A column that is full keeps its width while the ones to fill give way.
  assert.deepEqual(editorColumnWidths([{ content: 300 }, { content: 60, writing: true }], { available: 400 }), [300, 100]);
});

test("the base template «Equipo y maquinaria»: «Dato» of «Datos Generales» has every cell to fill, «Concepto» none", () => {
  const found: Array<{ title: string; schema?: { widthMode?: string }; columns: Array<{ id: string; name: string }>; rows: Array<{ cells: Record<string, { value?: unknown }> }> }> = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if ((record.schema as { widthMode?: string } | undefined)?.widthMode === "content" && Array.isArray(record.columns) && Array.isArray(record.rows)) found.push(record as never);
    Object.values(record).forEach(walk);
  };
  walk(baseTemplateSections("EQUIPO_MAQUINARIA"));
  const table = found.find((candidate) => candidate.title === "Datos Generales");
  assert.ok(table, "the table fitted to its content");
  const cellsOf = (name: string) => {
    const column = table.columns.find((candidate) => candidate.name === name)!;
    return table.rows.map((row) => String(row.cells[column.id]?.value ?? ""));
  };
  assert.equal(hasBlankCell(cellsOf("Dato")), true);
  assert.equal(hasBlankCell(cellsOf("Concepto")), false, "the names of its rows: as wide as they are");
  assert.equal(hasBlankCell(["Persona Inventada", " "]), true, "one cell to fill is enough");
  assert.equal(hasBlankCell([]), false, "a table without rows has nothing to write in");
});

/* ------------------------------------------------------------------ */
/*  «Ancho de columna…» and «Autoajustar»                              */
/* ------------------------------------------------------------------ */

test("«Ancho de columna…»: a number of pixels; an empty field is refused instead of dropping the width", () => {
  assert.deepEqual(parseColumnWidth("250"), { width: 250 });
  assert.deepEqual(parseColumnWidth(" 120.6 px "), { width: 121 });
  assert.ok("error" in parseColumnWidth(""), "the browser's prompt took an emptied field for «según su contenido»: «ya ha vuelto a su tamaño original»");
  assert.ok("error" in parseColumnWidth("   "));
  assert.ok("error" in parseColumnWidth("ancho"));
  assert.ok("error" in parseColumnWidth(String(COLUMN_WIDTH_MIN - 1)));
  assert.ok("error" in parseColumnWidth(String(COLUMN_WIDTH_MAX + 1)));
  assert.ok("error" in parseColumnWidth("-40"));
});

test("every table offers «Autoajustar ancho de columna» on its headers and «Autoajustar todas las columnas» in every menu", () => {
  for (const kind of ["editable", "capture", "generated"] as const) {
    const column = tableContextMenu(kind, { kind: "column", canInsertBeside: true, canRename: true, canMoveLeft: true, canMoveRight: true, canDelete: true, hidden: false, canHide: true });
    const labels = column.flat().map((item) => item.label);
    assert.ok(labels.indexOf("Autoajustar ancho de columna") === labels.indexOf("Ancho de columna…") + 1, kind);
  }
  assert.ok(tableFormatGroup({ captionShown: true }).some((item) => item.action === "autofit-columns" && item.label === "Autoajustar todas las columnas"));
  // The table's own group closes the menus of a cell, a header and a row's number.
  const targets = [
    { kind: "cell", editable: true, hasFormula: false, canPaste: false, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true },
    { kind: "column", canInsertBeside: true, canRename: true, canMoveLeft: true, canMoveRight: true, canDelete: true, hidden: false, canHide: true },
    { kind: "row", canInsert: true, canMoveUp: true, canMoveDown: true, hidden: false, canHide: true, canDelete: true },
  ] as const;
  for (const target of targets) {
    assert.ok(withTableFormatGroup(tableContextMenu("editable", target), { captionShown: true }).at(-1)!.some((item) => item.action === "autofit-columns"), target.kind);
  }
});

const plain = (): TableV2 => ensureTableV2(generatedTable("tabla-propia", "Propia", [figureColumn("Ref."), textColumn("Ubicación"), textColumn("Notas")], [["1", "Calle Inventada 10", "Sin notas"]]));

test("«Autoajustar todas las columnas» drops every width given by hand in one change and keeps the rest of the format", () => {
  const [ref, place, notes] = plain().columns.map((column) => column.id);
  const sized = setColumnWidth(setColumnWidth(plain(), place, 100), notes, 250);
  assert.deepEqual([columnWidthOf(sized, ref), columnWidthOf(sized, place), columnWidthOf(sized, notes)], [undefined, 100, 250]);
  const fitted = clearColumnWidths(sized);
  assert.deepEqual([place, notes].map((id) => columnWidthOf(fitted, id)), [undefined, undefined]);
  assert.equal(fitted.schema?.columnPresentation?.[ref]?.align, "center", "the alignment of «Ref.» stays");
  assert.equal(clearColumnWidths(plain()).schema?.columnPresentation?.[ref]?.align, "center", "nothing to drop: as it was");
  // One column: «Autoajustar ancho de columna».
  assert.deepEqual([place, notes].map((id) => columnWidthOf(setColumnWidth(sized, place, null), id)), [undefined, 250]);
});

/* ------------------------------------------------------------------ */
/*  The comparables of every market                                    */
/* ------------------------------------------------------------------ */

const LONG_NOTES = "El predio contiene rocas y suelo vegetal encima que habría que retirar. Vista panorámica de la ciudad.";
const comparable = (reference: number): ComparableDto => ({
  id: `c-${reference}`, reference, location: `Avenida Inventada Poniente ${reference}, col. Jardines del Ejemplo, Villa Inventada, Jalisco`, area: 360 + reference, price: 3_700_000,
  landUse: "AU-I/H-2 (AU/H2-U)", shape: "Regular", zone: "Calle Superior", frontage: 12, depth: 30, topography: "Plano (<6%)", services: "Completos", notes: LONG_NOTES,
  sourceName: "Portal Ejemplo", contactName: null, contactPhone: null, url: null, offerDate: null, photos: [], factors: [],
});
const marketOf = (type: (typeof COMPARABLE_TYPES)[number]): MarketCalculationDto => ({
  settings: { ...defaultMarketSettings(type), subjectArea: 360, adoptedUnitValue: 9000 },
  comparables: [1, 2, 3, 4, 5].map(comparable),
  locked: false,
});
const comparablesTable = (calculation: MarketCalculationDto, options: Parameters<typeof marketDocumentBlocks>[2] = {}) =>
  marketDocumentBlocks(calculation, null, options).flatMap((block) => block.apartados).find((apartado) => apartado.id.endsWith("-datos"))!.tables[0];
const idOf = (table: TableContent | TableV2, name: string) => ensureTableV2(table as TableContent).columns.find((column) => column.name === name)!.id;

test("obs1: in every market the comparables' «CARACTERÍSTICAS» is cut at 250 px in the editor, and «UBICACIÓN» at an address", () => {
  const cases: Array<[string, TableContent]> = [
    ...COMPARABLE_TYPES.flatMap((type): Array<[string, TableContent]> => [[type, comparablesTable(marketOf(type))], [`${type} (captura)`, comparablesTable(marketOf(type), { capture: true })]]),
    ["maquinaria", comparablesTable(marketOf("INMUEBLE_VENTA"), { capture: true, goods: "maquinaria" })],
    ["vehículo", comparablesTable(marketOf("INMUEBLE_VENTA"), { capture: true, goods: "vehiculo" })],
  ];
  for (const [name, table] of cases) {
    const v2 = ensureTableV2(table);
    assert.equal(editorMaxWidthOf(v2, idOf(v2, "CARACTERÍSTICAS")), 250, name);
    assert.equal(editorMaxWidthOf(v2, idOf(v2, "UBICACIÓN")), EDITOR_ADDRESS_PX, name);
    assert.equal(editorMaxWidthOf(v2, idOf(v2, "REF.")), undefined, name);
    // No width of its own: only what the appraiser gives one is a width.
    for (const column of v2.columns) assert.equal(columnWidthOf(v2, column.id), undefined, `${name}: ${column.name}`);
  }
});

test("obs1: the machinery book's summary of comparables cuts its description and its attachments the same way", () => {
  const summary = ensureTableV2(machineryMarketBlocks(workbookMarket, EMPTY_MACHINERY_ITEM, null, { capture: true })
    .flatMap((block) => block.apartados).flatMap((apartado) => apartado.tables).find((table) => table.id === machineryMarketTableId("resumen"))!);
  assert.deepEqual(["col-1", "col-2", "col-7"].map((id) => editorMaxWidthOf(summary, id)), [undefined, EDITOR_LONG_TEXT_PX, EDITOR_LONG_TEXT_PX]);
});

const printedHtml = (table: TableContent | TableV2) => renderToStaticMarkup(
  <PagePresentationProvider presentation={DEFAULT_PAGE_PRESENTATION}>
    <DocumentThemeProvider variant="standard"><DocumentTable table={table as TableContent} variant="report" /></DocumentThemeProvider>
  </PagePresentationProvider>,
);

test("the dictamen prints the comparables as before: the editor's cap is not a width of the document", () => {
  const table = ensureTableV2(comparablesTable(marketOf("TERRENO_VENTA")));
  const uncapped: TableV2 = {
    ...table,
    schema: { ...table.schema!, columnPresentation: Object.fromEntries(Object.entries(table.schema!.columnPresentation ?? {}).map(([id, { editorMaxWidth: _editor, ...rest }]) => [id, rest])) },
  };
  assert.notDeepEqual(uncapped.schema, table.schema, "the caps were there");
  assert.equal(printedHtml(table), printedHtml(uncapped));
  assert.match(printedHtml(table), /Vista panorámica de la ciudad\./, "the whole line of characteristics prints");
});

test("a width given by hand to a column of the calculation survives the next calculation, and «Autoajustar» takes it back to the cap", () => {
  const written = comparablesTable(marketOf("TERRENO_VENTA"), { capture: true });
  const place = idOf(written, "UBICACIÓN");
  const line = idOf(written, "CARACTERÍSTICAS");
  const sized = editGeneratedTable(written, (table) => setColumnWidth(setColumnWidth(ensureTableV2(table), place, 100), line, 180) as unknown as TableContent);
  assert.deepEqual(layoutOf(sized).widths, { [place]: 100, [line]: 180 });

  // The calculation writes the table again (a comparable less): the widths are the appraiser's.
  const fewer = marketOf("TERRENO_VENTA");
  fewer.comparables = fewer.comparables.slice(0, 4);
  const again = ensureTableV2(applyTableLayout(comparablesTable(fewer, { capture: true }), layoutOf(sized)));
  assert.equal(again.rows.length, 4);
  assert.deepEqual([columnWidthOf(again, place), columnWidthOf(again, line)], [100, 180]);
  assert.equal(editorMaxWidthOf(again, line), 250, "and its cap waits under it");

  // «Autoajustar todas las columnas»: no width in the layout, so the column is cut at its cap again.
  const fitted = editGeneratedTable(sized, (table) => clearColumnWidths(ensureTableV2(table)) as unknown as TableContent);
  assert.equal(layoutOf(fitted).widths, undefined);
  assert.equal(columnWidthOf(ensureTableV2(fitted), line), undefined);
  assert.equal(editorMaxWidthOf(sourceOf(fitted), line), 250);
});
