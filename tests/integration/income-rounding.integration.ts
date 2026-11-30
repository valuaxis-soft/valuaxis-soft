/**
 * FAL-45: one figure for the income value in its section, the resumen and
 * the conclusion, without changing what the resumen of a valuation already
 * worked on printed. No rounding chosen on the value: the conclusion's, in
 * both places; «Sin redondeo» or «A miles» chosen: that; concluded before:
 * as it was issued.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { summaryRowFigure } from "../../src/features/valuations/calculation/conclusion-document";
import { conclusionEngineConfig, conclusionInput } from "../../src/features/valuations/calculation/conclusion-types";
import { getIncomeCalculation, saveIncomeCalculation } from "../../src/features/valuations/calculation/income.service";
import { DEFAULT_INCOME, incomeEngineConfig, toIncomeEngineInput } from "../../src/features/valuations/calculation/income-types";
import { concludeValue } from "../../src/features/valuations/engine/conclusion";
import { computeIncomeApproach } from "../../src/features/valuations/engine/income";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

const payload = {
  ...DEFAULT_INCOME,
  rentableUnits: [{ description: "Casa", area: 236, unitRent: 112 }],
  deductions: [{ concept: "Predial", rate: 0.2 }],
  appliedRate: 0.083,
};

async function worked() {
  const fixture = await createValuationFixture();
  await saveIncomeCalculation(fixture.publicId, fixture.user, payload);
  await saveConclusionSettings(fixture.publicId, fixture.user, {
    method: { kind: "single", approach: "ingresos" }, justification: null, summaryRows: [{ source: "ingresos", label: "Valor por enfoque de ingresos" }],
  });
  return fixture;
}

/** What each place reads: the section, the resumen without and with rows, and the concluded value. */
async function figures(fixture: Fixture) {
  const income = await getIncomeCalculation(fixture.publicId, fixture.organizationId);
  const input = toIncomeEngineInput(income);
  assert.ok(input.ok);
  const section = computeIncomeApproach(input.input, incomeEngineConfig({ precision: income.precision })).value;
  const conclusion = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  const result = concludeValue(conclusionInput(conclusion), conclusionEngineConfig(conclusion));
  const row = summaryRowFigure(conclusion, "ingresos", conclusion.available?.ingresos);
  return { section, summary: result.summary.ingresos, row, concluded: result.value, chosen: income.roundingChosen, issued: conclusion.issuedIncomeRounding };
}

const versionIdOf = async (fixture: Fixture) =>
  (await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } })).IdVersionTrabajo!;

/** 236 m² × 112 × 0.8 × 12 / 0.083. */
const EXACT = (236 * 112 * 0.8 * 12) / 0.083;
const near = (left: number | null | undefined, right: number) => assert.ok(Math.abs((left ?? NaN) - right) < 0.01, `${left} ≠ ${right}`);

test("without a rounding chosen, both places read the figure the summary printed, also as stored before", async () => {
  const fixture = await worked();
  const versionId = await versionIdOf(fixture);
  // As a valuation worked before holds it: the rounding null, no record of a choice, the exact value.
  const approach = await prisma.enfoqueIngreso.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId } });
  const { roundingChosen: _none, ...configuration } = approach.JConfiguracion as Record<string, unknown>;
  await prisma.enfoqueIngreso.update({ where: { IdVersionAvaluo: versionId }, data: { JConfiguracion: { ...configuration, rounding: null } as never } });
  near(Number(approach.NValorCapitalizacion), EXACT);
  const tens = Math.round(EXACT / 10_000) * 10_000;
  assert.deepEqual(await figures(fixture), { section: tens, summary: tens, row: tens, concluded: tens, chosen: false, issued: undefined });

  // Saved again by its panel, which shows the followed rounding: still followed.
  const shown = await getIncomeCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(shown.rounding, -4);
  await saveIncomeCalculation(fixture.publicId, fixture.user, { ...payload, rounding: shown.rounding, roundingChosen: shown.roundingChosen });
  assert.equal((await figures(fixture)).chosen, false);

  // The conclusion «A miles», then «Sin redondeo»: the value follows, from its exact figure.
  const settings = { method: { kind: "single" as const, approach: "ingresos" as const }, justification: null };
  await saveConclusionSettings(fixture.publicId, fixture.user, { ...settings, rounding: -3 });
  const thousands = Math.round(EXACT / 1_000) * 1_000;
  const miles = await figures(fixture);
  assert.deepEqual([miles.section, miles.summary, miles.row, miles.concluded], [thousands, thousands, thousands, thousands]);
  await saveConclusionSettings(fixture.publicId, fixture.user, { ...settings, rounding: null });
  const exact = await figures(fixture);
  for (const value of [exact.section, exact.summary, exact.row, exact.concluded]) near(value, EXACT);
});

test("«Sin redondeo» chosen on the value stays exact in its section and the resumen", async () => {
  const fixture = await worked();
  await saveIncomeCalculation(fixture.publicId, fixture.user, { ...payload, rounding: null, roundingChosen: true });
  const read = await figures(fixture);
  for (const value of [read.section, read.summary, read.row]) near(value, EXACT);
  assert.equal(read.chosen, true);
  assert.equal(read.concluded, Math.round(EXACT / 10_000) * 10_000, "the concluded value keeps its own rounding");
});

test("«A miles» chosen on the value reads so in both places, also as stored before the choice was recorded", async () => {
  const fixture = await worked();
  await saveIncomeCalculation(fixture.publicId, fixture.user, { ...payload, rounding: -3 });
  const thousands = Math.round(EXACT / 1_000) * 1_000;
  const read = await figures(fixture);
  assert.deepEqual([read.section, read.summary, read.row, read.chosen], [thousands, thousands, thousands, true]);
});

test("a valuation concluded before keeps what it was issued with: its section exact, its resumen rounded", async () => {
  const fixture = await worked();
  const versionId = await versionIdOf(fixture);
  const version = await prisma.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId } });
  const stamp = (rules: number) => prisma.versionAvaluo.update({
    where: { IdVersionAvaluo: versionId },
    data: { DFechaFinalizacion: new Date(), JConfiguracionCalculo: { ...(version.JConfiguracionCalculo as object | null), dictamenPrintVersion: rules } as never },
  });
  await stamp(1);
  const tens = Math.round(EXACT / 10_000) * 10_000;
  const issued = await figures(fixture);
  near(issued.section, EXACT);
  assert.deepEqual([issued.summary, issued.row, issued.concluded, issued.issued], [tens, tens, tens, true]);
  // Concluded from now on: the figure it was worked with.
  await stamp(2);
  assert.deepEqual((await figures(fixture)).section, tens);
});
