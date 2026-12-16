import assert from "node:assert/strict";
import { test } from "node:test";
import type { MachineryCalculationDto } from "../src/features/valuations/calculation/machinery-types";
import { defaultMarketSettings, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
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

// Review of 16 Dec 2026: the memory showed the homologated mean but not the median, and a machinery market did not list its offers.
const comparable = (reference: number, price: number): ComparableDto => ({
  id: `c-${reference}`, reference, location: `Calle Inventada ${reference}`, area: 100, price,
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
  sourceName: null, contactName: null, contactPhone: null, url: null, offerDate: null, photos: [],
  factors: [{ type: "NEGOCIACION", value: 1, subjectRating: null, comparableRating: null, justification: null }],
});
// Same surface as the subject and every factor 1: the homologated values are 3,000, 3,200 and 4,000 $/m².
const land: MarketCalculationDto = {
  settings: { ...defaultMarketSettings("TERRENO_VENTA"), subjectArea: 100, surfacePower: 3 },
  comparables: [comparable(1, 300_000), comparable(2, 400_000), comparable(3, 320_000)],
  locked: true,
  configured: true,
};

const memoryOf = (printVersion?: number) => buildCalculationMemory({
  sections: [], calculations: { markets: [land], cost: null, income: null, machinery, conclusion: null },
  stored: [], folio: "V-1", valuationDate: "2026-12-16", firmName: "Despacho", concluded: true,
  generatedAt: new Date("2026-12-16T00:00:00Z"), printVersion,
}).approaches;

test("the memory of a market lists the homologated median after the mean; one issued before print rules 14 does not gain it", () => {
  const steps = (printVersion?: number) => memoryOf(printVersion).find((approach) => approach.key === "MOTOR.MERCADO.TERRENO_VENTA")?.steps ?? [];
  const current = steps();
  const mean = current.findIndex((step) => step.key === "mercado.promedioHomologado");
  assert.equal(current[mean].value, "3,400");
  assert.deepEqual([current[mean + 1].key, current[mean + 1].label, current[mean + 1].value], ["mercado.medianaHomologada", "Valor unitario homologado mediana", "3,200"]);
  const issued = steps(13);
  assert.equal(issued.some((step) => step.key === "mercado.medianaHomologada"), false);
  assert.deepEqual(issued, current.filter((step) => step.key !== "mercado.medianaHomologada"), "the rest reads the same");
  assert.deepEqual(steps(CURRENT_PRINT_VERSION), current);
});

test("the memory of a machinery market lists its offers with their source and link; one issued before print rules 14 does not", () => {
  const market = (printVersion?: number) => memoryOf(printVersion).find((approach) => approach.key === "MOTOR.MAQUINARIA.MERCADO");
  assert.equal(market(13)?.tables, undefined);
  const withLinks: MachineryCalculationDto = {
    ...machinery,
    market: { ...workbookMarket, offers: workbookMarket.offers.map((offer, index) => (index === 0 ? { ...offer, link: "https://portal.example/anuncio/1", folio: 7 } : offer)) },
  };
  const [table] = buildCalculationMemory({
    sections: [], calculations: { markets: [], cost: null, income: null, machinery: withLinks, conclusion: null },
    stored: [], folio: "V-1", valuationDate: "2026-12-16", firmName: "Despacho", concluded: false, generatedAt: new Date("2026-12-16T00:00:00Z"),
  }).approaches.find((approach) => approach.key === "MOTOR.MAQUINARIA.MERCADO")?.tables ?? [];
  assert.equal(table.title, "Ofertas del mercado");
  assert.deepEqual(table.columns, ["REF.", "ID", "Descripción", "Marca", "Modelo", "Año", "Fecha", "Valor de Oferta", "Empresa", "Link"]);
  assert.deepEqual(table.rows[0], ["C1", "C-00007", "Retroexcavadora", "Caterpillar", "420F", "2018", "15/12/2026", "$ 1,680,000.00", "Maquinaria de Occidente", "https://portal.example/anuncio/1"]);
  assert.equal(table.rows.length, 5);
  // Never the advertiser's name or phone.
  assert.equal(JSON.stringify(table).includes("Juan Martínez"), false);
  assert.equal(JSON.stringify(table).includes("347 587 7750"), false);
  // Without a card in the firm's base, no «ID» column.
  assert.deepEqual(market()?.tables?.[0].columns, ["REF.", "Descripción", "Marca", "Modelo", "Año", "Fecha", "Valor de Oferta", "Empresa", "Link"]);
});
