/**
 * QA of the videos 9.2 and 9.3 (1 dic 2026): the formulas and the tables of
 * the calculations as Excel. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { costBoxFormula, marketBoxFormula, rateResultFormula } from "../src/features/valuations/calculation/box-formulas";
import { NEW_VALUATION_PRECISION, withPrecision } from "../src/features/valuations/calculation/calculation-precision";
import { boxFrameOf, withBoxFrame } from "../src/features/valuations/calculation/conclusion-boxes";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout, layoutFromTable } from "../src/features/valuations/calculation/generated-table-layout";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { TableContent } from "../src/features/valuations/model";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, setTablePrintLayout, tableLineFormat, tablePrintLayout, type GeneratedTableLayout, type TableV2 } from "../src/features/valuations/services/table";
import { FormulaInput, roundedResultText } from "../src/features/valuations/components/calculation/formula-input";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeCostApproach } from "../src/features/valuations/engine/costs";
import { computeMarketApproach } from "../src/features/valuations/engine/market";
import { Trace } from "../src/features/valuations/engine/trace";

const valueOf = (html: string) => /value="([^"]*)"/.exec(html)?.[1];

test("A7: a formula of the appraiser in a factor shows the number the calculation takes, with the factors' decimals", () => {
  // FRe = Cons. × Edad × Otro = 0.95 × 0.93 × 1 = 0.8835: the system's FRe shows 0.88, and with the precision shown it multiplies 0.88.
  const typed = renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={2} value="=0.95*0.93*1" onChange={() => {}} />);
  assert.equal(valueOf(typed), "0.88");
  assert.match(typed, /data-result="0.8835"/, "the result itself is kept for the tooltip and the menu");
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={4} value="=0.95*0.93*1" onChange={() => {}} />)), "0.8835");
  // Half away from zero, as the calculation rounds (Excel's REDONDEAR).
  assert.equal(roundedResultText(0.885, 2), "0.89");
  assert.equal(roundedResultText(1, 2), "1.00");
  // A number typed is shown as typed; a field without decimals shows the whole result.
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={2} value="0.8835" onChange={() => {}} />)), "0.8835");
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="Cant." value="=0.95*0.93*1" onChange={() => {}} />)), "0.8835");
});

/* ------------------------------------------------------------------ */
/*  A4: the figures of the boxes say how they are calculated            */
/* ------------------------------------------------------------------ */

// Two installations as the appraiser's book (invented): Cisterna 1 pza × $40,000 with FRe 0.95 × 0.93 = 0.88, and a barda of
// 30 m × $1,200 with FRe 0.95 × 0.95 = 0.90 (the precision shown: two decimals). By hand: V.R.N. 40,000 + 36,000 = $76,000;
// V.N.R. 35,200 + 32,400 = $67,600; the land 200 m² × $1,500 = $300,000.
const costTrace = () => {
  const trace = new Trace();
  const installation = (ref: string, quantity: number, age: number, usefulLife: number, unitReplacementCost: number) => ({
    ref, share: "P" as const, quantity, age, usefulLife, conservation: 0.95, otherFactor: 1, completion: 1, undivided: 1, unitReplacementCost,
  });
  computeCostApproach({
    land: { kind: "urban", subjectArea: 200, referenceArea: 200, marketUnitValue: 1500, surfacePower: 3, factors: [] },
    specialInstallations: [installation("1", 1, 6, 40, 40_000), installation("2", 30, 6, 50, 1_200)],
  }, withPrecision(DEFAULT_ENGINE_CONFIG, NEW_VALUATION_PRECISION), trace);
  return trace;
};

test("A4: the figures of the boxes of Costos tell their formula with the numbers of the book", () => {
  const trace = costTrace();
  assert.equal(costBoxFormula("installations", "sumas.2", trace), "= Valor Neto de Reposición (V.N.R.) = Suma Privativa (P) + Suma Común (C) = $ 67,600.00");
  assert.equal(costBoxFormula("installations", "sumas.0", trace), "= Suma Privativa (P) = Σ Valor Parcial VNR de las partidas P = $ 67,600.00");
  assert.match(costBoxFormula("installations", "vrn.total", trace)!, /^= Valor de Reposición Nuevo \(V\.R\.N\.\) = Σ Valor Parcial VRN/);
  assert.equal(costBoxFormula("land", "valor.0", trace), "= A) Valor del Terreno = Valor Parcial = Superficie de Sujeto × Valor Unitario Neto = $ 300,000.00, redondeado a centenas", "the rounding of the land, the default");
  // The physical value, whichever table it closes: its parts and their sum.
  // C) is V.N.R. rounded to thousands, and the physical value to tens of thousands (the defaults of the book).
  assert.equal(costBoxFormula("installations", "valor.0", trace), "= C) Valor de Instalaciones Especiales = V.N.R. = $ 68,000.00, redondeado a miles");
  assert.match(costBoxFormula("installations", "valor-fisico.total", trace)!, /^= VALOR FÍSICO DE REPOSICIÓN \(V\.F\.R\.\) = .* = \$ 300,000\.00 \+ \$ 68,000\.00, redondeado a decenas de miles$/);
  assert.match(costBoxFormula("land", "valor-fisico.C", trace)!, /^= C\) Valor de Instalaciones Especiales: .* = \$ 68,000\.00$/);
  assert.match(costBoxFormula("land", "valor-fisico.extra-a1", trace)!, /valor agregado/);
  // A row of the appraiser's own is not the calculation's: no formula.
  assert.equal(costBoxFormula("installations", "propio-1.0", trace), null);
});

test("A4: the figures of the boxes of a market tell their formula", () => {
  const trace = new Trace();
  // Three homologated unit values: 30,000, 25,000 and 35,000 $/m² (no factors); 100 m² of the subject.
  computeMarketApproach({
    subjectArea: 100,
    comparables: [
      { id: "1", area: 100, price: 3_000_000, factors: [] },
      { id: "2", area: 100, price: 2_500_000, factors: [] },
      { id: "3", area: 100, price: 3_500_000, factors: [] },
    ],
  } as unknown as Parameters<typeof computeMarketApproach>[0], DEFAULT_ENGINE_CONFIG, trace);
  const labels = { adopted: "Valor homologado a utilizar", value: "VALOR COMPARATIVO DE MERCADO (INMUEBLES EN VENTA)" };
  assert.equal(marketBoxFormula("dispersion.dispersion", trace, labels), "= Máximo homologado / Mínimo homologado = $ 35,000.00 / $ 25,000.00");
  assert.equal(marketBoxFormula("valores.mean", trace, labels), "= PROMEDIO de los valores unitarios homologados (V.U. Homologado)");
  assert.equal(marketBoxFormula("valores.adoptado", trace, labels), "= Valor homologado a utilizar: PROMEDIO de los valores unitarios homologados (sugerido), mientras no escribas otro = $ 30,000.00");
  assert.equal(marketBoxFormula("valor.subtotal", trace, labels), "= Subtotal = Superficie del sujeto × Valor homologado a utilizar = 100 m² × $ 30,000.00");
  assert.match(marketBoxFormula("valor.valor", trace, labels)!, /^= VALOR COMPARATIVO DE MERCADO \(INMUEBLES EN VENTA\) = Subtotal \+ Monto adicional = \$ 3,000,000\.00/);
  assert.equal(marketBoxFormula("valores.moda", trace, { ...labels, extra: (key) => (key === "moda" ? "Moda" : null) }), "= Moda, de los valores unitarios homologados");
});

test("A4: the cells of «Resultado del cálculo de tasa» tell how they come out, as Bravo Armejo's table", () => {
  // Seven criteria: three rated at 8 % (column 2), four at 9 % (column 3). 8 % / 7 × 100 = 1.1429; 9 % / 7 × 100 = 1.2857.
  const ratings = [1, 1, 1, 2, 2, 2, 2];
  assert.equal(rateResultFormula("suma", 2, ratings), "= Criterios calificados con 1 en la columna de 8 % (renglones «calificación» de la tabla) = 3");
  assert.equal(rateResultFormula("capitalizacion", 2, ratings), "= Tasa de la columna / número de criterios × 100 = 8 % / 7 × 100 = 1.1429");
  assert.equal(rateResultFormula("parciales", 3, ratings), "= SUMA CALIFICACIONES × CAPITALIZACIÓN = 4 × 1.2857 = 5.1429");
  // (3 × 8 + 4 × 9) / 7 = 8.5714 %
  assert.match(rateResultFormula("resultante", 6, ratings)!, /= 8\.5714 %$/);
  assert.match(rateResultFormula("resultante", 6, [1, null])!, /falta calificar/);
  assert.equal(rateResultFormula("suma", 0, ratings), null, "the concept's column is a text");
});

/* ------------------------------------------------------------------ */
/*  A9: the frame of a table closes its titles; the boxes' frame        */
/* ------------------------------------------------------------------ */

const framedTable = (layout: GeneratedTableLayout = {}) => ensureTableV2(applyTableLayout(
  generatedTable("motor-qa-tabla", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"], ["b", "$ 32.00"]], {
    summaryBoxes: [{ id: "valor", position: "bottom", align: "end", rows: [{ label: "Valor:", value: "$ 42.00", emphasis: "total" }] }],
  }),
  layout,
));
const printed = (table: TableV2, version = CURRENT_PRINT_VERSION) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: table as unknown as TableContent })));

test("A9: «Marco grueso» may close the titles of the columns too, and prints so; without it, only the rows as always", () => {
  const thick = setTablePrintLayout(framedTable(), { frame: "thick" });
  const rowsOnly = printed(thick);
  assert.match(rowsOnly, /<tbody[^>]*style="border:3px solid/, "the frame around the rows");
  assert.doesNotMatch(rowsOnly, /data-table-frame-header/);
  const whole = setTablePrintLayout(thick, { frameHeader: true });
  assert.deepEqual(tablePrintLayout(whole), { frame: "thick", frameHeader: true });
  const html = printed(whole);
  assert.match(html, /<table[^>]*style="border:3px solid[^"]*"[^>]*data-table-frame-header=""/, "the frame around the titles and the rows");
  assert.doesNotMatch(html, /<tbody[^>]*style="border/, "not twice");
  // It is given to the other tables with the rest of the lines, and taken off as chosen.
  assert.deepEqual(tableLineFormat(whole), { frame: "thick", frameHeader: true });
  assert.equal(tablePrintLayout(setTablePrintLayout(whole, { frameHeader: null })).frameHeader, undefined);
  // A dictamen concluded before the frames (print rules < 3) prints as it did.
  assert.doesNotMatch(printed(whole, 2), /data-table-frame-header/);
});

test("A9: the boxes of a table take the thickness of frame chosen; without it, the 1.5 px of always", () => {
  const plain = framedTable();
  assert.equal(boxFrameOf(plain), null);
  assert.doesNotMatch(printed(plain), /data-box-frame=/);
  const thick = framedTable(withBoxFrame({}, "thick"));
  assert.equal(boxFrameOf(thick), "thick");
  assert.match(printed(thick), /<div class="border-\[1\.5px\][^"]*"[^>]*style="border-width:3px"[^>]*data-conclusion-box="valor" data-box-frame="3"/);
  assert.deepEqual(withBoxFrame({ boxFrame: "thick" }, null), {});
  // Kept when the calculation writes the table again.
  assert.equal(layoutFromTable(plain, plain, { boxFrame: "medium" }).boxFrame, "medium");
  // A version concluded before the boxes (print rules < 3) prints its boxes of before.
  assert.doesNotMatch(printed(thick, 2), /data-box-frame=/);
});
