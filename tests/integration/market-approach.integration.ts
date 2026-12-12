import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import {
  createComparable,
  deleteComparable,
  deleteMarket,
  getMarketCalculation,
  restoreMarket,
  saveMarketSettings,
  updateComparable,
} from "../../src/features/valuations/calculation/market.service";
import { DEFAULT_FACTOR_SLOTS, marketEngineConfig, toMarketEngineInput, type ComparableFactorDto, type FactorType } from "../../src/features/valuations/calculation/market-types";
import { computeMarketApproach } from "../../src/features/valuations/engine/market";
import { getCostCalculation, saveCostCalculation } from "../../src/features/valuations/calculation/cost.service";
import { DEFAULT_LAND, emptyInstallation, type CostInputDto } from "../../src/features/valuations/calculation/cost-types";
import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { getIncomeCalculation, saveIncomeCalculation } from "../../src/features/valuations/calculation/income.service";
import { DEFAULT_ANNUITY, DEFAULT_DEDUCTIONS, DEFAULT_MARKET_RATE } from "../../src/features/valuations/calculation/income-types";
import { concludeValuation, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";
import { legacyReopen } from "./legacy-reopen.helper";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const editor = (fixture: Fixture) => ({
  ...fixture.user,
  permissions: [...fixture.user.permissions, "AVALUO_EDITAR"],
});

function factor(type: FactorType, subjectRating: number | null, comparableRating: number | null, value: number | null = null): ComparableFactorDto {
  return { type, value, subjectRating, comparableRating, justification: null };
}

function comparable(location: string, area: number, price: number, factors: ComparableFactorDto[]): ComparableInputPayload {
  return {
    location, area, price, factors,
    landUse: null, shape: "Regular", zone: null, frontage: null, depth: null, topography: "Plano", services: "Completos",
    notes: null, sourceName: "Altos 360", contactName: null, contactPhone: "348 249 3129", url: null, offerDate: "2026-05-04",
  };
}

// The five land comparables of the Arandas dictamen.
const neg = factor("NEGOCIACION", null, null, 0.95);
const arandas = [
  comparable("Villa Toledo", 140, 1260000, [neg, factor("UBICACION", 1, 1), factor("ZONA", 0.9, 1), factor("FRENTE", 1, 1), factor("USO_SUELO", 1.1, 1.05)]),
  comparable("Virreyes", 140, 1220000, [neg, factor("UBICACION", 1, 1), factor("ZONA", 0.9, 1.05), factor("FRENTE", 1, 1), factor("USO_SUELO", 1.1, 1.05)]),
  comparable("16 de Septiembre", 192.5, 2032590, [neg, factor("UBICACION", 1, 1), factor("ZONA", 0.9, 1), factor("FRENTE", 1, 1), factor("USO_SUELO", 1.1, 1)]),
  comparable("Encino y Araucaria", 196.62, 2261130, [neg, factor("UBICACION", 1, 1.15), factor("ZONA", 0.9, 1), factor("FRENTE", 1, 1.15), factor("USO_SUELO", 1.1, 1)]),
  comparable("Mixtecos", 140, 1330000, [neg, factor("UBICACION", null, null, 1), factor("ZONA", 0.9, 1), factor("FRENTE", 1, 1), factor("USO_SUELO", 1.1, 1.05)]),
];

async function loadArandas(fixture: Fixture) {
  const user = editor(fixture);
  await saveMarketSettings(fixture.publicId, user, {
    comparableType: "TERRENO_VENTA",
    subjectArea: 169.78,
    baseArea: null,
    surfacePower: 6,
    adoptedUnitValue: 9000,
    justification: "Valor dentro del rango homologado.",
    additionalAmount: 0,
    factorSlots: DEFAULT_FACTOR_SLOTS,
  });
  for (const item of arandas) await createComparable(fixture.publicId, user, "TERRENO_VENTA", item);
  return user;
}

async function storedApproach(fixture: Fixture) {
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const versionId = avaluo.IdVersionTrabajo ?? avaluo.IdVersionFinal;
  const approach = await prisma.enfoqueMercado.findFirstOrThrow({ where: { IdVersionAvaluo: versionId ?? -1 } });
  const executions = await prisma.ejecucionCalculo.findMany({
    where: { IdVersionAvaluo: versionId ?? -1, SClaveCalculo: "MOTOR.MERCADO.TERRENO_VENTA" },
    include: { resultados: true },
  });
  return { approach, executions };
}

const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} ≠ ${expected}`);

test("capturing the Arandas comparables stores the dictamen's market value and its trace", async () => {
  const fixture = await createValuationFixture();
  await loadArandas(fixture);

  const calculation = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(calculation.comparables.length, 5);
  assert.deepEqual(calculation.comparables.map((item) => item.reference), [1, 2, 3, 4, 5]);
  assert.equal(calculation.comparables[1].factors.find((item) => item.type === "ZONA")?.comparableRating, 1.05);
  assert.equal(calculation.comparables[0].contactPhone, "348 249 3129");

  // What is stored is what the engine gives with the appraiser's rule, (subject / comparable)^(1/n);
  // the book's own figures are checked against its profile in tests/valuation-engine-market-income.test.ts.
  const input = toMarketEngineInput(calculation);
  assert.ok(input.ok);
  const expected = computeMarketApproach(input.input, marketEngineConfig(calculation.settings));
  close(expected.homologation.comparables[2].surfaceFactor, (169.78 / calculation.comparables[2].area!) ** (1 / 6));

  const { approach, executions } = await storedApproach(fixture);
  assert.equal(Number(approach.NValorMercado), 1528000);
  close(Number(approach.NValorPromedioHomologado), expected.homologation.stats.mean);
  assert.equal(Number(approach.NValorHomologadoUtilizado), 9000);
  assert.equal(executions.length, 1, "one stored execution per approach");
  assert.equal(executions[0].SClaveCalculo, "MOTOR.MERCADO.TERRENO_VENTA");
  const homologated = executions[0].resultados.find((row) => row.SClaveResultado === "mercado.comparables.3.valorHomologado");
  close(Number(homologated?.NValorNumerico), expected.homologation.comparables[2].homologatedUnitValue);
});

test("editing and deleting comparables recompute the result and keep references in order", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  const before = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  const storedMeanBefore = Number((await storedApproach(fixture)).approach.NValorPromedioHomologado);

  await deleteComparable(fixture.publicId, user, before.comparables[0].id);
  const afterDelete = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.deepEqual(afterDelete.comparables.map((item) => [item.reference, item.location]), [
    [1, "Virreyes"], [2, "16 de Septiembre"], [3, "Encino y Araucaria"], [4, "Mixtecos"],
  ]);

  await updateComparable(fixture.publicId, user, afterDelete.comparables[0].id, { ...arandas[1], price: 1300000 });
  const { approach, executions } = await storedApproach(fixture);
  assert.equal(executions.length, 1, "the previous execution is replaced");
  // Four comparables, the first one more expensive: the mean moves, the adopted value does not.
  assert.notEqual(Number(approach.NValorPromedioHomologado).toFixed(2), storedMeanBefore.toFixed(2));
  assert.equal(Number(approach.NValorMercado), 1528000);
});

test("a concluded valuation rejects edits, and reopening copies comparables, factors and settings", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  // Concluding needs the document structure, created on the first save.
  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user,
    sections: [{ id: "mercadoVenta", label: "VII", title: "ENFOQUE DE MERCADO EN VENTA", blocks: [] }],
  });
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user });

  await assert.rejects(
    createComparable(fixture.publicId, user, "TERRENO_VENTA", arandas[0]),
    (error: Error & { status?: number }) => error.status === 409,
  );
  const concluded = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(concluded.locked, true);
  assert.equal(concluded.comparables.length, 5, "the final version still shows its comparables");

  await legacyReopen({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user: { ...user, permissions: [...user.permissions, "AVALUO_REABRIR"] },
    reason: "Revisión de comparables",
    acceptedText: "Acepto reabrir el avalúo",
  });
  const reopened = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(reopened.locked, false);
  assert.equal(reopened.comparables.length, 5);
  assert.equal(reopened.settings.surfacePower, 6);
  assert.equal(reopened.comparables[3].factors.find((item) => item.type === "UBICACION")?.comparableRating, 1.15);
});

// The Arandas building and its eight special installations.
const arandasCosts: CostInputDto = {
  land: { ...DEFAULT_LAND },
  constructions: [{
    ref: "T-1", description: "Edificio de uso mixto", classification: "Moderno", quality: "Media",
    area: 467.27, age: 2, usefulLife: 70, conservation: 0.98, otherFactor: 1, completion: 1, undivided: 1, unitReplacementCost: 14361.99,
  }],
  installations: ([
    [6, 30, 9000], [1, 30, 35000], [11.55, 70, 14361.99], [3.54, 70, 14361.99],
    [4, 10, 30648], [1, 70, 90000], [4, 20, 4000], [4, 20, 3500],
  ] as const).map(([quantity, usefulLife, unitReplacementCost], index) => ({
    ...emptyInstallation(index), description: `Instalación ${index + 1}`, quantity, age: 2, usefulLife, conservation: 0.975, unitReplacementCost,
  })),
  indirects: [],
};

test("the cost approach values the land with the adopted market value and gives the Arandas physical value", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  await saveCostCalculation(fixture.publicId, user, arandasCosts);

  const costs = await getCostCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(costs.market.adoptedUnitValue, 9000);
  assert.equal(costs.constructions[0].unitReplacementCost, 14361.99);
  assert.equal(costs.installations.length, 8);

  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const approach = await prisma.enfoqueCosto.findUniqueOrThrow({
    where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 },
    include: { costosConstrucciones: true, costosTerrenos: true },
  });
  assert.equal(Number(approach.NValorTerreno), 1528000);
  assert.equal(Number(approach.NValorConstrucciones), 6530000);
  assert.equal(Number(approach.NValorInstalaciones), 517000);
  assert.equal(Number(approach.NValorFisicoTotal), 8580000);
  // The column keeps cents; the full precision stays in the trace.
  assert.equal(Number(approach.costosConstrucciones[0].NValorParcialVNR), 6531386.08);

  // A new adopted market value moves the land value of the cost approach.
  const market = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  await saveMarketSettings(fixture.publicId, user, { ...market.settings, adoptedUnitValue: 9500 });
  const updated = await prisma.enfoqueCosto.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  assert.equal(Number(updated.NValorTerreno), 1612900);
});

test("reopening copies constructions, installations and the cost approach", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  await saveCostCalculation(fixture.publicId, user, arandasCosts);
  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user,
    sections: [{ id: "costos", label: "VI", title: "ENFOQUE DE COSTOS", blocks: [] }],
  });
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user });
  await legacyReopen({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user: { ...user, permissions: [...user.permissions, "AVALUO_REABRIR"] },
    reason: "Revisión de costos",
    acceptedText: "Acepto reabrir el avalúo",
  });
  const reopened = await getCostCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(reopened.locked, false);
  assert.equal(reopened.constructions.length, 1);
  assert.equal(reopened.installations.length, 8);
  assert.equal(reopened.installations[2].unitReplacementCost, 14361.99);
});

test("the income approach capitalizes the rent adopted in the rent market, as the TCH book", async () => {
  const fixture = await createValuationFixture();
  const user = editor(fixture);
  await saveMarketSettings(fixture.publicId, user, {
    comparableType: "INMUEBLE_RENTA",
    subjectArea: 250,
    baseArea: null,
    surfacePower: 3,
    adoptedUnitValue: 30,
    justification: null,
    additionalAmount: 0,
    factorSlots: DEFAULT_FACTOR_SLOTS,
  });
  const rent = (location: string, area: number, price: number) => comparable(location, area, price, [neg]);
  for (const item of [rent("Renta 1", 410, 9500), rent("Renta 2", 400, 9000), rent("Renta 3", 380, 8300), rent("Renta 4", 350, 8000)]) {
    await createComparable(fixture.publicId, user, "INMUEBLE_RENTA", item);
  }
  await saveIncomeCalculation(fixture.publicId, user, {
    method: "tabla",
    annuity: DEFAULT_ANNUITY,
    marketRate: DEFAULT_MARKET_RATE,
    rentableUnits: [{ description: "Casa habitación", area: 250, unitRent: null }],
    deductions: DEFAULT_DEDUCTIONS,
    ratingColumns: [1, 3, 1, 2, 2, 0, 4],
    appliedRate: 0.0886,
  });

  const income = await getIncomeCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(income.rentMarket.adoptedUnitRent, 30);
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const stored = await prisma.enfoqueIngreso.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  assert.equal(Number(stored.NIngresoBrutoMensual), 7500);
  assert.equal(Number(stored.NRentaNetaAnual), 62100);
  assert.ok(Math.abs(Number(stored.NTasaResultante) - 0.08857142857142858) < 1e-8);
  assert.equal(Number(stored.NValorCapitalizacion), 700902.93);

  // Without a captured rate the table rate applies.
  await saveIncomeCalculation(fixture.publicId, user, { ...income, appliedRate: null });
  const withTable = await prisma.enfoqueIngreso.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  assert.equal(Number(withTable.NValorCapitalizacion), Number((62100 / 0.08857142857142858).toFixed(2)));
});

test("the conclusion follows the approaches: Arandas concludes 8,580,000 with the cost approach", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  await saveCostCalculation(fixture.publicId, user, arandasCosts);

  const conclusion = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(conclusion.values, { costos: 8580000, mercado: 1528000, ingresos: null });
  assert.equal(conclusion.marketSource, "TERRENO_VENTA");
  assert.deepEqual(conclusion.method, { kind: "single", approach: "costos" });

  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const summary = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  assert.equal(Number(summary.NValorConcluido), 8580000);
  assert.equal(summary.SValorConLetra, "(OCHO MILLONES QUINIENTOS OCHENTA MIL PESOS 00/100 M.N.)");

  await saveConclusionSettings(fixture.publicId, user, {
    method: { kind: "weighted", weights: { costos: 0.5, mercado: 0.5 } },
    justification: "Ponderación de prueba.",
  });
  const weighted = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  // One figure per value (FAL-14): the market value as its approach rounded it, 1,528,000;
  // 0.5 × 8,580,000 + 0.5 × 1,528,000 = 5,054,000 → 5,050,000 with the conclusion's rounding.
  assert.equal(Number(weighted.NValorConcluido), 5050000);
  assert.equal(weighted.SJustificacion, "Ponderación de prueba.");
});

test("a market stored with «Homologar» off homologates with its factors (video 8.10, 03:25); an empty market can be removed", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  const before = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(before.settings.homologate, undefined, "missing until the appraiser turns it off");
  await saveMarketSettings(fixture.publicId, user, { ...before.settings, adoptedUnitValue: null, homologate: false });
  const off = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(off.settings.homologate, false);
  const offers = off.comparables.map((item) => (item.price as number) / (item.area as number));
  const stored = await storedApproach(fixture);
  assert.ok(Math.abs(Number(stored.approach.NValorPromedioHomologado) - offers.reduce((a, b) => a + b, 0) / offers.length) > 0.01, "the stored mean is the homologated one, not the offers'");
  // The factors captured stay with the comparables.
  assert.ok(off.comparables.every((item) => item.factors.length > 0));

  await saveMarketSettings(fixture.publicId, user, {
    comparableType: "INMUEBLE_VENTA", subjectArea: 120, baseArea: null, surfacePower: 6, adoptedUnitValue: null,
    justification: null, additionalAmount: 0, factorSlots: DEFAULT_FACTOR_SLOTS,
  });
  assert.equal((await getMarketCalculation(fixture.publicId, fixture.organizationId, "INMUEBLE_VENTA")).configured, true);
  await deleteMarket(fixture.publicId, user, "INMUEBLE_VENTA");
  const removed = await getMarketCalculation(fixture.publicId, fixture.organizationId, "INMUEBLE_VENTA");
  assert.equal(removed.configured, false);
  assert.equal(removed.settings.subjectArea, null);
  // The land market is untouched.
  assert.equal((await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA")).comparables.length, before.comparables.length);
});

test("«Quitar este mercado» with comparables sets them aside, and «Deshacer» brings the market back as it was (video 6.3)", async () => {
  const fixture = await createValuationFixture();
  const user = await loadArandas(fixture);
  const before = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.ok(before.comparables.length > 0);
  const { comparableIds } = await deleteMarket(fixture.publicId, user, "TERRENO_VENTA");
  assert.deepEqual(comparableIds.toSorted(), before.comparables.map((item) => item.id).toSorted());
  const removed = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(removed.configured, false);
  assert.equal(removed.comparables.length, 0);
  // A comparable captured meanwhile is number 1; the ones brought back follow it.
  await createComparable(fixture.publicId, user, "TERRENO_VENTA", comparable("Comparable nuevo inventado", 150, 1400000, []));
  await restoreMarket(fixture.publicId, user, "TERRENO_VENTA", comparableIds);
  await saveMarketSettings(fixture.publicId, user, before.settings);
  const restored = await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA");
  assert.equal(restored.configured, true);
  assert.deepEqual(restored.comparables.map((item) => item.reference), Array.from({ length: before.comparables.length + 1 }, (_, index) => index + 1));
  assert.equal(restored.comparables[0].location, "Comparable nuevo inventado");
  assert.deepEqual(restored.comparables.slice(1).map((item) => item.price), before.comparables.map((item) => item.price));
  assert.deepEqual(restored.comparables.slice(1).map((item) => item.factors.length), before.comparables.map((item) => item.factors.length), "with their factors");
  assert.equal(restored.settings.subjectArea, before.settings.subjectArea);
});

