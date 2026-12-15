/**
 * Audio of 15 Dec 2026: «Homologación de acuerdo a:», over the homologation
 * of a land market, took three lines (its title, «Lote Tipo» and «Lote
 * Sujeto») beside a box of two («que no queden tres renglones, sino que
 * queden en dos»). From print rule 9 its title prints on the line of its
 * first option; a dictamen concluded before keeps its three lines. Invented
 * data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { withBoxRowHidden, withBoxTitle, arrangeBoxes } from "../src/features/valuations/calculation/conclusion-boxes";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout } from "../src/features/valuations/calculation/generated-table-layout";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { TableContent } from "../src/features/valuations/model";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, type GeneratedTableLayout, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";

/** The boxes over the homologation of a land market, as market-document.ts writes them. */
const BOXES: TableSummaryBox[] = [
  {
    id: "base", position: "top", align: "start", caption: "Homologación de acuerdo a:",
    rows: [{ label: "Lote Tipo:", value: "—", mark: false }, { label: "Lote Sujeto:", value: "120.00 m²", mark: true }],
  },
  { id: "zona", position: "top", align: "end", rows: [{ id: "frente", label: "Frente del sujeto:", value: "8.00 m" }, { id: "fondo", label: "Fondo del sujeto:", value: "15.00 m" }] },
  { id: "valores", position: "bottom", align: "end", caption: "Valores", rows: [{ label: "Valor homologado a utilizar ($/m²):", value: "$ 3,000.00" }] },
];
const table = (layout: GeneratedTableLayout = {}) =>
  ensureTableV2(applyTableLayout(generatedTable("motor-prueba-homologacion", "Homologación", [textColumn("Ref"), moneyColumn("Valor")], [["1", "$ 10.00"]], { summaryBoxes: BOXES }), layout));
const print = (tableV2: TableV2, version = CURRENT_PRINT_VERSION) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: tableV2 as unknown as TableContent })));
/** The printed box `id`: its markup, and how many lines it takes (its title when on a line of its own, and its rows). */
const printedBox = (html: string, id: string) => {
  const markup = html.slice(html.indexOf(`data-conclusion-box="${id}"`)).split("</table>")[0];
  return { markup, lines: (/<p [^>]*data-conclusion-box-title/.test(markup) ? 1 : 0) + (markup.match(/<tr/g) ?? []).length };
};

test("«Homologación de acuerdo a:» prints on the line of its first option: two lines, as the box beside it", () => {
  assert.ok(CURRENT_PRINT_VERSION >= 9);
  const html = print(table());
  const base = printedBox(html, "base");
  assert.equal(base.lines, 2);
  assert.equal(printedBox(html, "zona").lines, 2);
  // The title in the first row, between its «x» and «Lote Tipo:»; the second row keeps the «x» and «Lote Sujeto:».
  const [first, second] = base.markup.split("<tr").slice(1);
  assert.match(first, /<td[^>]*data-conclusion-box-title=""[^>]*data-box-title-beside=""[^>]*>Homologación de acuerdo a:<\/td><th[^>]*>Lote Tipo:<\/th>/);
  assert.match(first, /font-bold[^"]*"[^>]*data-conclusion-box-title/, "bold, as every title");
  assert.match(second, />x<\/td><td><\/td><th[^>]*>Lote Sujeto:<\/th><td[^>]*>120\.00 m²<\/td>/);
  assert.equal(html.match(/Homologación de acuerdo a:/g)?.length, 1, "printed once");
});

test("a dictamen concluded before print rule 9 keeps the title on a line of its own", () => {
  const before = printedBox(print(table(), 8), "base");
  assert.equal(before.lines, 3);
  assert.match(before.markup, /<p [^>]*data-conclusion-box-title=""[^>]*>Homologación de acuerdo a:<\/p>/);
  assert.doesNotMatch(before.markup, /data-box-title-beside/);
});

test("only a box of options: any other titled box keeps its title over its rows", () => {
  const values = printedBox(print(table()), "valores");
  assert.match(values.markup, /<p [^>]*data-conclusion-box-title=""[^>]*>Valores<\/p>/);
  assert.doesNotMatch(values.markup, /data-box-title-beside/);
});

test("the title follows what the appraiser did with the box: renamed, without a title, or with an option hidden", () => {
  const base = (layout: GeneratedTableLayout) => printedBox(print(table(layout)), "base");
  const box = arrangeBoxes(table()).lines.flatMap((line) => line.boxes).find((item) => item.id === "base")!;
  assert.match(base(withBoxTitle<GeneratedTableLayout>({}, box, "Se homologa contra:")).markup, /data-box-title-beside=""[^>]*>Se homologa contra:<\/td>/);
  const untitled = base(withBoxTitle<GeneratedTableLayout>({}, box, ""));
  assert.equal(untitled.lines, 2);
  assert.doesNotMatch(untitled.markup, /data-conclusion-box-title/);
  // «Lote Tipo» out of the dictamen: the title beside the option left.
  const hidden = base(withBoxRowHidden<GeneratedTableLayout>({}, box.rows[0].key, true));
  assert.equal(hidden.lines, 1);
  assert.match(hidden.markup, />x<\/td><td[^>]*data-box-title-beside=""[^>]*>Homologación de acuerdo a:<\/td><th[^>]*>Lote Sujeto:/);
});
