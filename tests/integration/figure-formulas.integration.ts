/**
 * Video 9.3 on the local database: a formula with the cells of its own row is
 * kept while it waits for one, the figure typed over enters the stored
 * result, and what changes its row elsewhere (the construction section) moves
 * it when the document is saved. Values are invented.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { costCaptureColumns } from "../../src/features/valuations/calculation/cost-document";
import { getCostCalculation, saveCostCalculation } from "../../src/features/valuations/calculation/cost.service";
import { DEFAULT_LAND, costColumnsOf, costInputOf, emptyInstallation } from "../../src/features/valuations/calculation/cost-types";
import { refreshLiveFormulas } from "../../src/features/valuations/calculation/live-formulas.service";
import { loadCalculationMemory } from "../../src/features/valuations/memory/calculation-memory.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const at = costCaptureColumns(costColumnsOf(null));
const tag = (column: string, value: number | null) => `{t:${at.installations.table}:@:${column}|${value ?? ""}}`;

test("a figure typed over, a formula of its own row and one that waits are stored, and follow the row", async () => {
  const fixture = await createValuationFixture();
  const user = { ...fixture.user, permissions: [...fixture.user.permissions, "AVALUO_EDITAR"] };
  const installations = ["1", "2"].map((ref, index) => ({
    ...emptyInstallation(index), ref, description: `Instalación ${ref}`, unit: "lote", quantity: 1, age: 6, usefulLife: 20, conservation: 0.9, unitReplacementCost: 10_000,
  }));
  const formula = `=${tag(at.installations.conservation, 0.9)}*${tag(at.installations.otherFactor, 1)}*2`;
  const waiting = `=${tag("col-inexistente", null)}*2`;
  await saveCostCalculation(fixture.publicId, user, {
    land: { ...DEFAULT_LAND, subjectArea: 100, unitValue: 2000 }, constructions: [], indirects: [],
    installations: [{ ...installations[0], resultantFactor: 1.8 }, { ...installations[1], figures: { vnr: 5000 } }],
    formulas: { "installations.0.resultantFactor": formula, "installations.1.resultantFactor": waiting },
  });
  const stored = await getCostCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(stored.installations.map((row) => [row.resultantFactor, row.figures ?? null]), [[1.8, null], [null, { vnr: 5000 }]]);
  assert.deepEqual(stored.formulas, { "installations.0.resultantFactor": formula, "installations.1.resultantFactor": waiting }, "the one that waits is kept");
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const approach = await prisma.enfoqueCosto.findUniqueOrThrow({ where: { IdVersionAvaluo: avaluo.IdVersionTrabajo ?? -1 } });
  assert.equal(Number(approach.NValorInstalaciones), 23_000, "1.8 × 10,000 and the 5,000 typed, with its rounding to thousands");

  // The conservation changes outside the cost panel: the formula follows its row when the document is saved.
  const input = costInputOf(stored);
  await saveCostCalculation(fixture.publicId, user, { ...input, installations: input.installations.map((row, index) => (index === 0 ? { ...row, conservation: 0.5 } : row)) });
  assert.deepEqual(await refreshLiveFormulas(fixture.publicId, user), ["COSTOS"]);
  const followed = await getCostCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(followed.installations[0].resultantFactor, 1);
  assert.deepEqual(await refreshLiveFormulas(fixture.publicId, user), [], "once it follows, nothing is saved again");
  // The memory says which figure is the appraiser's, and the value his formula gave.
  const { memory } = await loadCalculationMemory(user, fixture.publicId);
  const costs = memory.approaches.find((item) => item.key === "MOTOR.COSTOS");
  assert.equal(costs?.captured.find((item) => item.label === "Instalación 1 · Factor resultante")?.value, "1");
});
