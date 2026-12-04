/**
 * QA of 4 Dec 2026 of the week 9 corrections (videos 9.5–9.15), calculation
 * and machinery: what the QA found still broken or partial. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { factorJustificationBlocks } from "../src/features/valuations/calculation/factor-justification-document";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { goodsMarketReason } from "../src/features/valuations/calculation/goods-wording";
import { machineryCostBlocks, machineryMarketBlocks, machineryMarketTableId } from "../src/features/valuations/calculation/machinery-document";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { DEFAULT_MACHINERY_COST, EMPTY_MACHINERY_ITEM, QUOTATION_KINDS, marketSubjectOf } from "../src/features/valuations/calculation/machinery-types";
import { marketDocumentBlocks } from "../src/features/valuations/calculation/market-document";
import { marketSettingsSchema } from "../src/features/valuations/calculation/market-schemas";
import { defaultMarketSettings, factorKey, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { getInitialSectionTemplate } from "../src/features/valuations/sections";
import { documentPagePresentation, type PagePresentation } from "../src/features/valuations/services/page-presentation";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, type TableSummaryBox } from "../src/features/valuations/services/table";
import { workbookCost, workbookMarket } from "./machinery-workbook.fixture";

const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]).map(ensureTableV2);
const cellText = (cell: unknown) => (typeof cell === "object" && cell !== null && "value" in cell ? String((cell as { value: unknown }).value) : String(cell ?? ""));

/* ── 9.11.1 and 9.9.18: the subject of the machinery market ─────────── */

const characteristicsOf = (blocks: Block[]) => {
  const table = tablesOf(blocks).find((item) => item.id === machineryMarketTableId("caracteristicas"))!;
  const subject = table.columns[1].id;
  return Object.fromEntries(table.rows.map((row) => [cellText(row.cells[table.columns[0].id]), cellText(row.cells[subject])]));
};

test("9.11.1: without a cost capture, the subject's age and lives typed in the market print, and V.U.R. follows", () => {
  const market = { ...workbookMarket, subject: { brand: "Caterpillar", age: 4, usefulLife: 30 } };
  const rows = characteristicsOf(machineryMarketBlocks(market, EMPTY_MACHINERY_ITEM, null, { structure: true }));
  assert.equal(rows["Edad"], "4");
  assert.equal(rows["V.U.T."], "30");
  assert.equal(rows["V.U.R."], "26");
  assert.equal(rows["Marca"], "Caterpillar");
  // Without them, «—» as before: the cells of the editor are blank to capture them.
  const empty = characteristicsOf(machineryMarketBlocks(workbookMarket, EMPTY_MACHINERY_ITEM, null, { structure: true }));
  assert.equal(empty["Edad"], "—");
});

test("9.11.1: what is typed in the market goes before the cost capture's; empty, the cost capture's", () => {
  const cost = { ...EMPTY_MACHINERY_ITEM, brand: "Komatsu", age: 7, usefulLife: 25 };
  assert.deepEqual(
    (({ brand, age, usefulLife }) => ({ brand, age, usefulLife }))(marketSubjectOf(cost, { age: 4, brand: " " })),
    { brand: "Komatsu", age: 4, usefulLife: 25 },
  );
  assert.equal(marketSubjectOf(cost, null), cost);
  assert.equal(machineryInputSchema.safeParse({ market: { ...workbookMarket, subject: { age: 4, usefulLife: 30, year: "2019" } } }).success, true);
  assert.equal(machineryInputSchema.safeParse({ market: { ...workbookMarket, subject: { age: -1 } } }).success, false);
});

/* ── 9.9.7: the quotation prints the name of each option ────────────── */

test("9.9.7: the quotation prints each option with its name and the chosen one marked", () => {
  const cost = { ...DEFAULT_MACHINERY_COST, item: { ...workbookCost.item, quotationKind: QUOTATION_KINDS[1] } };
  const printed = tablesOf(machineryCostBlocks(cost, null, { structure: true })).find((table) => table.title === "Cotización")!;
  const cells = Object.values(printed.rows[0].cells).map(cellText);
  assert.deepEqual(cells, QUOTATION_KINDS.map((kind, index) => `${kind} ${index === 1 ? "( X )" : "(   )"}`));
  // Being captured the columns carry the names and the cells are only the marks to click.
  const captured = tablesOf(machineryCostBlocks(cost, null, { capture: true })).find((table) => table.title === "Cotización")!;
  assert.equal(cellText(Object.values(captured.rows[0].cells)[1]), "( X )");
});

/* ── 9.11.12: the rent market of a machine ─────────────────────────── */

const rentComparable: ComparableDto = {
  id: "c-1", reference: 1, location: "Zapopan", area: 1, price: 18000,
  landUse: "H4", shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
  sourceName: null, contactName: null, contactPhone: null, url: null, offerDate: null, photos: [], factors: [],
};
const rentMarket = (): MarketCalculationDto => ({ settings: defaultMarketSettings("INMUEBLE_RENTA"), comparables: [rentComparable], locked: false });

test("9.11.12: a machine's rent market has no land use column, nor asks for a surface", () => {
  const columns = (goods?: "maquinaria") => tablesOf(marketDocumentBlocks(rentMarket(), null, { goods }))
    .find((table) => table.id.endsWith("-tabla-caracteristicas"))!.columns;
  assert.ok(columns().some((column) => column.name === "USO DE SUELO"), "real estate keeps it");
  const machine = columns("maquinaria");
  assert.ok(!machine.some((column) => column.name === "USO DE SUELO"));
  assert.equal(machine.find((column) => column.name === "CARACTERÍSTICAS")?.id, "col-4", "the others keep their ids");
  assert.equal(goodsMarketReason("Captura la superficie del sujeto.", "INMUEBLE_RENTA", "maquinaria"), "Captura las unidades rentables del sujeto.");
  assert.equal(goodsMarketReason("Captura la superficie del sujeto.", "INMUEBLE_RENTA"), "Captura la superficie del sujeto.");
});

/* ── QA finding 4: a machine's conclusion speaks of a «bien» ────────── */

test("the conclusion of a machinery valuation concludes of the «bien», a house of the «inmueble»", () => {
  const reasoning = (kind: string | null) => JSON.stringify(getInitialSectionTemplate("conclusiones", kind) as AppSection);
  assert.match(reasoning("MAQUINARIA_EQUIPO"), /del bien valuado/);
  assert.doesNotMatch(reasoning("MAQUINARIA_EQUIPO"), /del inmueble valuado/);
  assert.match(reasoning("CASA_HABITACION"), /del inmueble valuado/);
});

/* ── 9.5.5: the justification by factor ────────────────────────────── */

test("9.5.5: the justification written by factor prints under each factor's name, in the market and in the annex", () => {
  const market = rentMarket();
  const [negotiation, zone] = market.settings.factorSlots;
  const byFactor: MarketCalculationDto = {
    ...market,
    comparables: [{ ...rentComparable, factorJustification: "Texto por comparable." }],
    settings: { ...market.settings, justificationBy: "factor", factorJustifications: { [factorKey(negotiation)]: "Oferta de contado.", [factorKey(zone)]: "Misma zona." } },
  };
  const printed = JSON.stringify(marketDocumentBlocks(byFactor, null));
  assert.match(printed, /"label":"Negociación:","text":"Oferta de contado\."/);
  assert.doesNotMatch(printed, /Texto por comparable/, "by factor, the comparables' texts do not print");
  const annex = JSON.stringify(factorJustificationBlocks([byFactor]));
  assert.match(annex, /Oferta de contado\./);
  // By comparable, as before.
  assert.match(JSON.stringify(marketDocumentBlocks({ ...byFactor, settings: { ...byFactor.settings, justificationBy: null } }, null)), /Texto por comparable/);
  assert.equal(marketSettingsSchema.shape.justificationBy.safeParse("factor").success, true);
  assert.equal(marketSettingsSchema.shape.justificationBy.safeParse("comparable").success, false);
});

/* ── 9.11.4 and 9.10.3: the boxes ──────────────────────────────────── */

const print = (table: TableContent, presentation: PagePresentation = documentPagePresentation([]), version = CURRENT_PRINT_VERSION) =>
  renderToStaticMarkup(createElement(PagePresentationProvider, { presentation }, createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table }))));
const words = "(NOVECIENTOS OCHENTA MIL PESOS 00/100 M.N.)";
const boxes: TableSummaryBox[] = [{
  id: "valor", position: "bottom", align: "end",
  rows: [{ id: "valor", label: "VALOR COMPARATIVO DE MERCADO:", value: "$980,000.00", emphasis: "total" }, { id: "letras", label: "Cifra en letras:", value: words }],
}];
const boxed = () => generatedTable("motor-maq", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"]], { summaryBoxes: boxes }) as TableContent;

test("9.11.4: a box with the amount in words sizes its column by it, not by the 1px of the short figures", () => {
  const html = print(boxed());
  const box = html.slice(html.indexOf('data-conclusion-box="valor"'));
  assert.doesNotMatch(box, /class="[^"]*w-px[^"]*"[^>]*>\$980,000\.00/, "the short figure does not fix the column's width");
  assert.doesNotMatch(box, /w-1\/2/, "nor the long one takes half");
  // A dictamen concluded before rule 5 prints as it did.
  assert.match(print(boxed(), documentPagePresentation([]), 4), /w-px/);
});

test("9.10.3: «Marco automático» of the boxes takes the document's «Marco de las tablas»", () => {
  const caratula = { id: "caratula", label: "", title: "", sourceFile: "", enabled: true, required: false, blocks: [], tableFrame: "thick" } as AppSection;
  assert.match(print(boxed(), documentPagePresentation([caratula])), /data-box-frame="3"/);
  assert.doesNotMatch(print(boxed()), /data-box-frame=/, "without a document frame, the one of always");
  assert.doesNotMatch(print(boxed(), documentPagePresentation([caratula]), 4), /data-box-frame=/, "concluded before, as it did");
});
