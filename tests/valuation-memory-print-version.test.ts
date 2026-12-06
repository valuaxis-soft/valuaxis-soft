import assert from "node:assert/strict";
import { test } from "node:test";
import type { MachineryCalculationDto } from "../src/features/valuations/calculation/machinery-types";
import { buildCalculationMemory } from "../src/features/valuations/memory/calculation-memory";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { workbookCost, workbookMarket } from "./machinery-workbook.fixture";

const machinery: MachineryCalculationDto = {
  cost: workbookCost, market: workbookMarket, configured: { cost: true, market: true }, applies: true, locked: true,
};

const costSteps = (printVersion?: number) => buildCalculationMemory({
  sections: [], calculations: { markets: [], cost: null, income: null, machinery, conclusion: null },
  stored: [], folio: "V-1", valuationDate: "2026-12-06", firmName: "Despacho", concluded: true,
  generatedAt: new Date("2026-12-06T00:00:00Z"), printVersion,
}).approaches.find((approach) => approach.key === "MOTOR.MAQUINARIA.COSTOS")?.steps
  .filter((step) => step.key.startsWith("meh.aditamentos."))
  .map((step) => [step.key, step.label, step.formula, step.inputs.map((input) => input.name).join(","), step.value]);

// QA of 6 Dec 2026: a machinery valuation concluded with print rules 5 (VLO-0002) printed its memory with new steps.
test("a machinery memory concluded before print rules 6 keeps the attachments' steps it was issued with", () => {
  // What main (print rules 5) prints for the book's example: the steps, their order and the FEd from the age.
  assert.deepEqual(costSteps(5), [
    ["meh.aditamentos.1.vrnInstalado", "V.R.N. instalado 1", "cotizacion + gastos · cotizacion", "Cotizacion,Gastos", "127,530"],
    ["meh.aditamentos.1.fed", "Factor de edad 1", "(vidaUtil − edad) / vidaUtil", "Edad,Vida útil", "0.5"],
    ["meh.aditamentos.1.fre", "Factor resultante 1", "FEd · FCo · FMt · FOt · FOe", "FEd,FCo,FMt,FOt,FOe", "0.475"],
    ["meh.aditamentos.1.vnr", "V.N.R. 1", "vrnInstalado · FRe", "Vrn instalado,FRe", "60,576.75"],
    ["meh.aditamentos.2.vrnInstalado", "V.R.N. instalado 2", "cotizacion + gastos · cotizacion", "Cotizacion,Gastos", "185,000"],
    ["meh.aditamentos.2.fed", "Factor de edad 2", "(vidaUtil − edad) / vidaUtil", "Edad,Vida útil", "0.75"],
    ["meh.aditamentos.2.fre", "Factor resultante 2", "FEd · FCo · FMt · FOt · FOe", "FEd,FCo,FMt,FOt,FOe", "0.7125"],
    ["meh.aditamentos.2.vnr", "V.N.R. 2", "vrnInstalado · FRe", "Vrn instalado,FRe", "131,812.5"],
    ["meh.aditamentos.total", "Aditamentos", "Σ V.N.R. aditamentos", "1,2", "192,389.25"],
  ]);
  assert.deepEqual(costSteps(0), costSteps(5), "one concluded before the stamp reads the same");
});

test("a draft's machinery memory gives each attachment its expenses and remaining life, with the same figures", () => {
  const current = costSteps(CURRENT_PRINT_VERSION) ?? [];
  assert.deepEqual(costSteps(), current, "absent, the current rules");
  const keys = current.map((step) => step[0]);
  assert.deepEqual(keys.slice(0, 6), [
    "meh.aditamentos.1.gastos", "meh.aditamentos.1.vrnInstalado", "meh.aditamentos.1.vur",
    "meh.aditamentos.1.fed", "meh.aditamentos.1.fre", "meh.aditamentos.1.vnr",
  ]);
  assert.equal(current.find((step) => step[0] === "meh.aditamentos.1.fed")?.[2], "vur / vidaUtil");
  const values = (steps: typeof current) => Object.fromEntries(steps.map((step) => [step[0], step[4]]));
  const issued = values(costSteps(5) ?? []);
  for (const [key, value] of Object.entries(issued)) assert.equal(values(current)[key], value, key);
});
