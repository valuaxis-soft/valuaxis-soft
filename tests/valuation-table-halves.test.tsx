/**
 * Long, narrow tables in two halves side by side (video 8.16, 18:55–20:30):
 * in the alternative methods of the dictamen and in the calculation memory.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CalculationMemoryDocument } from "../src/features/valuations/components/memory/calculation-memory-document";
import { IssuedCalculationMemoryDocument } from "../src/features/valuations/components/memory/issued-calculation-memory-document";
import { splitMeasuredDocumentFlowItems } from "../src/features/valuations/components/document-preview-page";
import type { CalculationMemory, MemoryDataTable } from "../src/features/valuations/memory/calculation-memory";
import type { CaratulaFormData, Letterhead } from "../src/features/valuations/model";
import { MIN_ROWS_FOR_HALVES, halvesLineCount, halvesRows, memoryHalvesFont, memoryPages, memoryStepGroups, planTableHalves } from "../src/features/valuations/services/table-halves";
import type { MeasuredTable } from "../src/features/valuations/services/table-pagination";

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

test("the rows split evenly: 60 go 30 and 30, 50 go 25 and 25, 20 go 10 and 10; the left half takes the odd one", () => {
  for (const count of [60, 50, 20]) {
    const { left, right } = halvesRows(numbers(count));
    assert.deepEqual([left.length, right.length], [count / 2, count / 2]);
    assert.deepEqual([...left, ...right], numbers(count), "down the left half, then down the right one");
  }
  const { left, right } = halvesRows(numbers(31));
  assert.deepEqual([left.length, right.length], [16, 15]);
});

test("on every page the rows of its lines split in two halves, and none is lost", () => {
  const rows = numbers(61);
  const pages = [[0, 20], [20, halvesLineCount(61)]].map(([from, to]) => halvesRows(rows, from, to));
  assert.deepEqual(pages.map((page) => [page.left[0], page.left.length, page.right[0], page.right.length]), [[1, 20, 21, 20], [41, 11, 52, 10]]);
  assert.deepEqual(pages.flatMap((page) => [...page.left, ...page.right]), rows);
});

const column = (header: string, value: string) => ({ header, cells: [value], noWrap: true });
const narrow = [column("REF", "30"), column("Y (PRECIO $)", "3,952,000"), column("Y ESTIMADO", "3,371,979.51"), column("RESIDUO", "-247,148.67")];

test("decided by width: a narrow table prints in halves, a wide or a short one stays as it is", () => {
  const halves = planTableHalves(narrow, 30, 752);
  assert.ok(halves);
  assert.ok(halves.widths.reduce((sum, width) => sum + width, 0) <= (752 - 24) / 2);
  assert.equal(planTableHalves(narrow, MIN_ROWS_FOR_HALVES - 1, 752), null);
  const sums = ["N", "X", "Y", "Z", "X²", "Z²", "XY", "XZ", "YZ"].map((name) => column(name, "26,030,760,000"));
  assert.equal(planTableHalves(sums, 30, 752), null);
});

test("a table in halves breaks across pages by lines", () => {
  const table: MeasuredTable = { leadHeight: 40, headerHeight: 30, rowHeights: numbers(30).map(() => 20), tailHeight: 10, halves: true, fitStep: 2, columnWidths: [] };
  const item = { id: "t", node: null, renderTableFragment: () => null };
  const pages = splitMeasuredDocumentFlowItems([{ item, height: 650, table }], 440);
  assert.deepEqual(pages.map((page) => page.map((placed) => [placed.fragment?.from, placed.fragment?.to, placed.fragment?.halves])), [[[0, 20, true]], [[20, 30, true]]]);
});

const caratula = { folio: "INV-0001", fechaAvaluo: "2026-11-22", mesesVigencia: 6, fechaVigencia: "", camposEncabezado: [], firmas: [] } as unknown as CaratulaFormData;
const letterhead: Letterhead = { name: "Despacho Inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };

/* ── The calculation memory ───────────────────────────────────────── */

const dataTable = (rows: number): MemoryDataTable => ({
  title: "Desviaciones",
  columns: ["REF", "ESTIMADO $"],
  rows: numbers(rows).map((row) => [String(row), `$ ${row},000.00`]),
  notes: [],
});

function memoryHtml(tables: MemoryDataTable[], inputs = 30, steps = 1, Document = CalculationMemoryDocument) {
  const memory = {
    folio: "V-1", valuationDate: "2026-11-30", firmName: "Despacho", concluded: true, engineVersion: "motor", generatedAt: "2026-11-30T00:00:00Z",
    document: [], sectionHeadings: [],
    approaches: [{
      key: "MOTOR", title: "Métodos alternativos", sectionKey: "METODOS_ALTERNATIVOS", location: ["XII. MÉTODOS", "Métodos"], captured: [],
      steps: numbers(steps).map((step) => ({ key: `suma.${step}`, label: `Suma, comparable ${step}`, formula: "Σ Y", inputs: numbers(inputs).map((n) => ({ name: String(n), value: `${n},000` })), value: "465,000" })),
      tables,
    }],
  } as unknown as CalculationMemory;
  return renderToStaticMarkup(
    <Document caratula={caratula} headerImage={null} letterhead={letterhead} memory={memory} propertyKind="casa" />,
  );
}

test("the memory prints a long, narrow table in two halves with the header over each", () => {
  const html = memoryHtml([dataTable(60)]);
  const table = html.slice(html.indexOf("data-memory-halves"));
  assert.equal(table.split("ESTIMADO $").length - 1, 2);
  assert.ok(table.indexOf("$ 30,000.00") < table.lastIndexOf("ESTIMADO $") && table.lastIndexOf("ESTIMADO $") < table.indexOf("$ 31,000.00"), "30 and 30");
  assert.ok(!memoryHtml([dataTable(8)]).includes("data-memory-halves"), "a short one stays in one column");
  assert.equal(memoryHalvesFont(narrow.concat(narrow), 60), null, "a wide one too");
});

test("a table of the memory longer than a page goes on in two halves again", () => {
  assert.deepEqual(memoryPages(halvesLineCount(60)), [{ from: 0, to: 30 }]);
  const parts = memoryPages(halvesLineCount(200));
  assert.deepEqual(parts, [{ from: 0, to: 40 }, { from: 40, to: 80 }, { from: 80, to: 100 }]);
  assert.deepEqual(parts.flatMap(({ from, to }) => { const { left, right } = halvesRows(numbers(200), from, to); return [...left, ...right]; }), numbers(200));
});

test("the memory carries no <style> of its own: the CSP of production drops it and its page margins with it", () => {
  assert.ok(!memoryHtml([]).includes("<style"));
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /@page memory \{\s*size: letter;\s*margin: 8mm 4mm 12mm;/);
  assert.match(css, /body:has\(\[data-memory-layout="columns"\]\) \{\s*page: memory;/, "on the body, or a blank page follows the memory");
});

test("the data of a step go in two columns, down and then across; every value prints", () => {
  const html = memoryHtml([]);
  assert.match(html, /grid-template-rows:repeat\(15, auto\)/);
  for (const n of numbers(30)) assert.ok(html.includes(`>${n},000<`));
});

test("FAL-29: each entry of the memory's index is a link to its chapter", () => {
  const html = memoryHtml([]);
  const href = /data-memory-index[\s\S]*?href="#([^"]+)"/.exec(html)?.[1];
  assert.ok(href);
  assert.ok(html.includes(`id="${href}"`));
});

test("every list of steps goes in two columns: thirty residuals and sixty deviations each in their own, never over sixty", () => {
  const labels = [
    ...["Número de comparables (N)", "Suma de X", "Suma de Y", "Suma de Z", "Suma de XY", "Constante A", "Constante B", "Precio estimado"],
    ...numbers(30).map((n) => `Residuo, comparable ${n}`),
    ...["R²", "R² ajustado", "Error típico", "F", "Valor crítico de F", "t crítico al 95 % (dos colas)", "Probabilidad de A", "Inferior 95 % de A"],
    ...numbers(30).flatMap((n) => [`Desviación p (por debajo del precio), comparable ${n}`, `Desviación n (por encima del precio), comparable ${n}`]),
    "Suma de desviaciones",
  ];
  const groups = memoryStepGroups(labels);
  assert.deepEqual(groups.map(({ from, to }) => to - from), [8, 30, 8, 60, 1]);
  assert.deepEqual(groups.flatMap(({ from, to }) => labels.slice(from, to)), labels, "every step once, in its order");
  assert.deepEqual(memoryStepGroups(numbers(130).map((n) => `Factor de edad ${n}`)).map(({ from, to }) => to - from), [60, 60, 10]);
});

test("the steps print in two columns with their number, and none breaks", () => {
  const html = memoryHtml([], 2, 30);
  assert.match(html, /columns-2[^"]*" data-memory-steps="30"/);
  const rows = html.match(/<tr class="([^"]*)" data-step=/g) ?? [];
  assert.equal(rows.length, 30);
  assert.ok(rows.every((row) => row.includes("break-inside-avoid")));
  for (const n of numbers(30)) assert.ok(html.includes(`>P${n}<`));
});

test("the memory of a valuation concluded before print rules 2 keeps the layout it was issued with", () => {
  const html = memoryHtml([dataTable(60)], 30, 30, IssuedCalculationMemoryDocument);
  assert.match(html, /data-memory-layout="issued"/);
  assert.doesNotMatch(html, /columns-2|data-memory-halves|data-memory-steps|data-step-inputs/);
  assert.equal(html.split("ESTIMADO $").length - 1, 1, "its long table in one column");
  assert.ok(html.includes("Resultado"), "the result in a column of its own");
  assert.match(memoryHtml([dataTable(60)]), /data-memory-layout="columns"/);
});
