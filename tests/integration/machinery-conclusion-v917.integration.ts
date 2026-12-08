/**
 * Video 9.17 and Álvaro's answers of 6 dic 2026, in a machinery valuation:
 * the resumen de valores reads the equipment's cost and market values (obs.
 * 13: every one read «sin calcular»), a block of «Métodos alternativos» is a
 * value it can conclude with (obs. 14 and 17), and a value adopted outside
 * ±30 % of the market's mean and median holds back concluding as in real
 * estate (R1: «Está bien bloquear también del 30 % en maquinaria»).
 * Invented figures over the firm's workbook.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { ADOPTED_VALUE_OUTSIDE_MESSAGE } from "../../src/features/valuations/calculation/adopted-value-check";
import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { methodSource } from "../../src/features/valuations/calculation/conclusion-types";
import { machineryInputSchema } from "../../src/features/valuations/calculation/machinery-schemas";
import { saveMachineryCalculation } from "../../src/features/valuations/calculation/machinery.service";
import { MACHINERY_PROPERTY_TYPE } from "../../src/features/valuations/calculation/machinery-types";
import { concludeValuation, saveValuationSections, ValuationWorkflowError } from "../../src/features/valuations/services/valuation-workflow.service";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

async function machineryFixture() {
  const fixture = await createValuationFixture();
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: MACHINERY_PROPERTY_TYPE } });
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { IdTipoInmueble: type.IdTipoInmueble } });
  const user = { ...fixture.user, permissions: [...fixture.user.permissions, "AVALUO_CONCLUIR"] };
  // Concluding needs the document structure, created on the first save.
  await saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user, sections: [{ id: "costos", label: "V", title: "ENFOQUE DE COSTOS", blocks: [] }] });
  return { ...fixture, user };
}

type Fixture = Awaited<ReturnType<typeof machineryFixture>>;
const conclude = (fixture: Fixture) => concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user });
const concludedValue = async (fixture: Fixture) => {
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const row = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: (valuation.IdVersionTrabajo ?? valuation.IdVersionFinal)! } });
  return Number(row.NValorConcluido);
};

test("obs. 13: the resumen lists the equipment's values by costs and by market, not «sin calcular»", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market: workbookMarket }));
  const conclusion = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(conclusion.available?.costos, 933_000);
  assert.equal(conclusion.available?.["mercado-inmuebles"], 980_000);
});

test("obs. 14 and 17: a method of «Métodos alternativos» is a value the valuation concludes with", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market: workbookMarket }));
  const helio = methodSource("bloque-helio");
  await saveConclusionSettings(fixture.publicId, fixture.user, {
    method: { kind: "single", approach: "costos" },
    justification: null,
    summaryRows: [{ source: "costos", label: "Valor físico" }, { source: helio, label: "Valor por Helio de Caires" }],
    methods: [{ id: "bloque-helio", label: "Helio de Caires", value: 850_000 }],
    concludeWith: helio,
  });
  const back = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(back.concludeWith, helio);
  assert.deepEqual(back.methods, [{ id: "bloque-helio", label: "Helio de Caires", value: 850_000 }]);
  assert.equal(await concludedValue(fixture), 850_000);

  // Choosing the weighting again (null) concludes by the method of always.
  await saveConclusionSettings(fixture.publicId, fixture.user, { method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.6 } }, justification: null, concludeWith: null });
  assert.equal((await getConclusionCalculation(fixture.publicId, fixture.organizationId)).concludeWith, undefined);
  assert.equal(await concludedValue(fixture), 960_000);
});

test("7 Dec 2026: the weighting weighs a block of «Métodos alternativos» with the approaches", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market: workbookMarket }));
  const helio = methodSource("bloque-helio");
  // 933,000 × 40 % + 980,000 × 30 % + 850,000 × 30 % = 922,200 → 920,000 with the conclusion's rounding; the method's weight typed as a formula.
  await saveConclusionSettings(fixture.publicId, fixture.user, {
    method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, ingresos: 0, [helio]: 0.3 } },
    justification: null,
    formulas: { [`method.weights.${helio}`]: "=10+20" },
    methods: [{ id: "bloque-helio", label: "Helio de Caires", value: 850_000 }],
  });
  const back = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(back.method, { kind: "weighted", weights: { costos: 0.4, mercado: 0.3, ingresos: 0, [helio]: 0.3 } });
  assert.equal(back.formulas?.[`method.weights.${helio}`], "=10+20");
  assert.equal(await concludedValue(fixture), 920_000);

  // The block loses its figure: its weight no longer counts and 70 % does not conclude, as an approach without a value.
  await saveConclusionSettings(fixture.publicId, fixture.user, {
    method: back.method,
    justification: null,
    methods: [{ id: "bloque-helio", label: "Helio de Caires", value: null }],
  });
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const row = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: (valuation.IdVersionTrabajo ?? valuation.IdVersionFinal)! } });
  assert.equal(row.NValorConcluido, null);
});

test("R1: a machinery market value adopted outside ±30 % holds back concluding; within the range it concludes", async () => {
  const fixture = await machineryFixture();
  // The workbook's mean is 1,004,837.78 and its median 978,738.73: 2,000,000 is far above both.
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market: { ...workbookMarket, adoptedValue: 2_000_000 } }));
  await saveConclusionSettings(fixture.publicId, fixture.user, { method: { kind: "single", approach: "mercado" }, justification: null });
  await assert.rejects(conclude(fixture), (error: unknown) => {
    assert.ok(error instanceof ValuationWorkflowError);
    assert.equal(error.status, 409);
    assert.ok(error.message.startsWith(ADOPTED_VALUE_OUTSIDE_MESSAGE), error.message);
    assert.match(error.message, /maquinaria y equipo/);
    return true;
  });
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  assert.equal(avaluo.BBloqueado, false, "not concluded");

  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: { ...workbookMarket, adoptedValue: 1_000_000 } }));
  const concluded = await conclude(fixture);
  assert.ok("hash" in concluded, "within the range it concludes");
});
