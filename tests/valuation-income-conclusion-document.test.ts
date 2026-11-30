import assert from "node:assert/strict";
import { test } from "node:test";
import { CONCLUSION_KEYS, caratulaConclusionValues, conclusionValues, withConceptValues } from "../src/features/valuations/calculation/conclusion-document";
import { INCOME_CAPTURE, NO_CAPITALIZATION_RATE, NO_UNIT_RENT, incomeDocumentBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_ANNUITY, DEFAULT_DEDUCTIONS, DEFAULT_MARKET_RATE, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { concludeValue } from "../src/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeIncomeApproach } from "../src/features/valuations/engine/income";
import type { AppSection, Block } from "../src/features/valuations/model";
import { formatConceptValueForDocument } from "../src/features/valuations/services/concept-value-format";

const tch: IncomeCalculationDto = {
  method: "tabla",
  annuity: DEFAULT_ANNUITY,
  marketRate: DEFAULT_MARKET_RATE,
  rentableUnits: [{ description: "Casa habitación", area: 250, unitRent: null }],
  deductions: DEFAULT_DEDUCTIONS,
  ratingColumns: [1, 3, 1, 2, 2, 0, 4],
  appliedRate: 0.0886,
  rateFromMarket: null,
  weightedRate: null,
  rounding: null,
  rentMarket: { adoptedUnitRent: 30, subjectArea: 250, comparables: [], homologation: null },
  configured: true,
  locked: false,
};

const SUBBLOQUES = [
  "motor-ingresos-enfoque-rentas", "motor-ingresos-enfoque-deducciones", "motor-ingresos-enfoque-tasa",
  "motor-ingresos-enfoque-tasa-utilizar", "motor-ingresos-enfoque-resultado",
];
type Rows = { rows: Array<{ id: string; cells: Record<string, { value: string }> }>; schema?: { summaryBoxes?: Array<{ rows: Array<{ value: string }> }> } };
const tableOf = (blocks: Block[], id: string) => blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables)).find((table) => table.id === id) as unknown as Rows;
const cell = (table: Rows, row: string) => table.rows.find((item) => item.id === row)!.cells["col-2"].value;

test("the income approach is one block, «ENFOQUE DE INGRESOS», with its subbloques as the books number them (video 8.14, 08:25)", () => {
  const input = toIncomeEngineInput(tch);
  assert.ok(input.ok);
  const blocks = incomeDocumentBlocks(tch, computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG));
  assert.deepEqual(blocks.map((block) => [block.id, block.title]), [["motor-ingresos-enfoque", "ENFOQUE DE INGRESOS"]]);
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.id), SUBBLOQUES);
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.title), [
    "CÁLCULO DE LA RENTA MENSUAL BRUTA", "IMPORTE DE DEDUCCIONES", "CÁLCULO DE TASA", "TASA A UTILIZAR", "DETERMINACIÓN DEL VALOR POR CAPITALIZACIÓN DE RENTAS",
  ]);
  // No concepts without a format: every datum in a table (video 8.14, 13:35).
  assert.ok(blocks.every((block) => !block.concepts.length && block.apartados.every((apartado) => !apartado.concepts.length)));
  // The results of the ratings in a table of their own under the criteria (video 8.10, 24:30).
  assert.deepEqual(blocks[0].apartados[2].tables.map((table) => table.title), ["Cálculo de tasa", "Resultado del cálculo de tasa"]);
  // The capitalized value with the legal tender mark (FAL-45), in the bar of the concluded value.
  assert.equal(tableOf(blocks, "motor-ingresos-tabla-resultado").schema!.summaryBoxes![0].rows[0].value, "$700,902.93 M.N.");
  // «Total de deducciones» in the table of the deductions (video 8.14, 21:20).
  assert.deepEqual(tableOf(blocks, "motor-ingresos-tabla-deducciones").schema!.summaryBoxes![0].rows.map((row) => row.value), ["31.00 %", "$2,325.00"]);
});

test("the income approach waits for the rate: the whole table or a captured rate", () => {
  const withoutRate = { ...tch, appliedRate: null, ratingColumns: [1, 3, null, 2, 2, 0, 4] };
  assert.deepEqual(toIncomeEngineInput(withoutRate), { ok: false, reason: "Califica los siete criterios de la tabla de tasa, o captura la tasa." });
});

test("without the rate the blocks print what was captured and «Sin tasa de capitalización», not a dash everywhere", () => {
  // The audit's case (2 Nov 2026): 100 m² at $100 captured, no rate.
  const partial: IncomeCalculationDto = {
    ...tch, appliedRate: null, ratingColumns: [null, null, null, null, null, null, null],
    rentableUnits: [{ description: "Local", area: 100, unitRent: 100 }],
    rentMarket: { adoptedUnitRent: null, subjectArea: null, comparables: [], homologation: null },
  };
  const input = toIncomeEngineInput(partial);
  assert.equal(input.ok, false);
  const blocks = incomeDocumentBlocks(partial, null, input.ok ? "" : input.reason);
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.id), SUBBLOQUES);
  const rents = tableOf(blocks, "motor-ingresos-tabla-rentas");
  assert.deepEqual(Object.values(rents.rows[0].cells).map((item) => item.value), ["Local", "100.00 m²", "$100.00 /m²/mes", "$10,000.00"]);
  const result = tableOf(blocks, "motor-ingresos-tabla-resultado");
  assert.equal(cell(result, INCOME_CAPTURE.result.row("bruta")), "$10,000.00");
  assert.equal(cell(result, INCOME_CAPTURE.result.row("deducciones")), "31.00 %");
  assert.equal(cell(result, INCOME_CAPTURE.result.row("neta-mensual")), "$6,900.00");
  assert.equal(cell(result, INCOME_CAPTURE.result.row("neta-anual")), "$82,800.00");
  assert.equal(result.schema!.summaryBoxes![0].rows[0].value, "Califica los siete criterios de la tabla de tasa, o captura la tasa.");
  // The rate table prints with nothing rated yet: «Tasa a utilizar» says the rate is missing.
  const toUse = tableOf(blocks, INCOME_CAPTURE.rateToUse.table);
  assert.equal(toUse.rows[0].cells["col-2"].value, "—");
  assert.ok(!NO_CAPITALIZATION_RATE.includes("—"));
  // Without any rent the rents say so; without anything captured the pages still print, with dashes, instead of the template's.
  const noRent = incomeDocumentBlocks({ ...partial, rentableUnits: [{ description: "Local", area: 100, unitRent: null }] }, null, "Captura la renta unitaria, o el mercado de rentas.");
  assert.equal(cell(tableOf(noRent, "motor-ingresos-tabla-resultado"), INCOME_CAPTURE.result.row("bruta")), "$0.00", "at zero, not hidden (video 8.16, 07:21); the bar says why");
  assert.ok(tableOf(noRent, "motor-ingresos-tabla-resultado").schema!.summaryBoxes![0].rows[0].value.startsWith(NO_UNIT_RENT));
  const nothing = incomeDocumentBlocks({ ...partial, rentableUnits: [{ description: "", area: null, unitRent: null }] }, null, "Captura la superficie rentable.");
  assert.deepEqual(nothing[0].apartados.map((apartado) => apartado.id), SUBBLOQUES);
  assert.deepEqual(incomeDocumentBlocks(partial, null), [], "without the reason nothing partial prints, as before");
});

test("the concluded value fills the conclusion and carátula concepts and leaves the appraiser's text", () => {
  const result = concludeValue({ values: { costos: 8580000, mercado: 1528000, ingresos: null }, method: { kind: "single", approach: "costos" } }, DEFAULT_ENGINE_CONFIG);
  const calculation = {
    values: { costos: 8580000, mercado: 1528000, ingresos: null },
    marketSource: "TERRENO_VENTA" as const, method: { kind: "single" as const, approach: "costos" as const },
    justification: null, configured: true, locked: false,
  };
  const concept = (id: string, label: string, value = "") => ({ id, label, value, enabled: true });
  const section: AppSection = {
    id: "conclusiones", label: "XI", title: "CONCLUSIÓN", sourceFile: "", enabled: true, required: false,
    blocks: [{
      id: "conclusiones-block-1", title: "CONCLUSIÓN DEL VALOR", sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
      concepts: [
        concept("c1", "Valor por enfoque de costos"), concept("c2", "Valor por enfoque de mercado"), concept("c3", "Valor por enfoque de ingresos"),
        concept("c4", "Valor concluido"), concept("c5", "Valor concluido con letra"), concept("c6", "Observaciones finales", "Texto del perito"),
      ],
    }],
  };
  const filled = withConceptValues(section, conclusionValues(calculation, result));
  assert.deepEqual(filled.blocks[0].concepts.map((item) => item.value), [
    // The market value as its approach rounded it: one figure per value (FAL-14).
    "8580000.00", "1528000.00", "NO APLICA", "8580000.00", "(OCHO MILLONES QUINIENTOS OCHENTA MIL PESOS 00/100 M.N.)", "Texto del perito",
  ]);
  // The amounts print with their format: the approaches as money, the concluded value with "M.N.".
  assert.deepEqual(filled.blocks[0].concepts.slice(0, 4).map((item) => formatConceptValueForDocument(item)), [
    "$8,580,000.00", "$1,528,000.00", "NO APLICA", "$8,580,000.00 M.N.",
  ]);
  assert.deepEqual(filled.blocks[0].concepts.slice(0, 4).map((item) => [item.type, item.valueFormat]), [
    ["currency", "mxn"], ["currency", "mxn"], [undefined, undefined], ["currency", "mxn-mn"],
  ]);
  assert.equal(withConceptValues(filled, conclusionValues(calculation, result)), filled, "sin cambios devuelve la misma sección");
  // A format the appraiser chose stays: only the number changes.
  const chosen = { ...filled, blocks: [{ ...filled.blocks[0], concepts: filled.blocks[0].concepts.map((item) => (item.id === "c4" ? { ...item, valueFormat: "mxn" as const } : item)) }] };
  assert.equal(withConceptValues(chosen, conclusionValues(calculation, result)).blocks[0].concepts[3].valueFormat, "mxn");
  assert.deepEqual(caratulaConclusionValues(result)[CONCLUSION_KEYS.caratulaValue], { amount: 8580000, valueFormat: "mxn-mn" });
});
