/**
 * QA of 4 Dec 2026, calculation and machinery, as the services store it:
 * the justification written by factor (video 9.5, 04:20) and the subject of a
 * machine's market typed without a cost capture (video 9.11, 00:00). Invented data.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { getMachineryCalculation, saveMachineryCalculation } from "../../src/features/valuations/calculation/machinery.service";
import { machineryInputSchema } from "../../src/features/valuations/calculation/machinery-schemas";
import { getMarketCalculation, saveMarketSettings } from "../../src/features/valuations/calculation/market.service";
import { marketSettingsSchema } from "../../src/features/valuations/calculation/market-schemas";
import { defaultMarketSettings } from "../../src/features/valuations/calculation/market-types";
import { workbookMarket } from "../machinery-workbook.fixture";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

test("the justification by factor is kept, and going back to «by comparable» keeps the texts for later", async () => {
  const fixture = await createValuationFixture();
  const settings = { ...defaultMarketSettings("TERRENO_VENTA"), subjectArea: 200 };
  await saveMarketSettings(fixture.publicId, fixture.user, marketSettingsSchema.parse({
    ...settings, justificationBy: "factor", factorJustifications: { NEGOCIACION: "Oferta de contado.", ZONA: "Misma zona." },
  }));
  const saved = (await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA")).settings;
  assert.equal(saved.justificationBy, "factor");
  assert.deepEqual(saved.factorJustifications, { NEGOCIACION: "Oferta de contado.", ZONA: "Misma zona." });

  // An older client that does not send them leaves them as they were.
  await saveMarketSettings(fixture.publicId, fixture.user, marketSettingsSchema.parse(settings));
  assert.equal((await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA")).settings.justificationBy, "factor");

  await saveMarketSettings(fixture.publicId, fixture.user, marketSettingsSchema.parse({ ...saved, justificationBy: null }));
  const back = (await getMarketCalculation(fixture.publicId, fixture.organizationId, "TERRENO_VENTA")).settings;
  assert.equal(back.justificationBy, undefined, "by comparable again");
  assert.equal(back.factorJustifications?.NEGOCIACION, "Oferta de contado.");
});

test("the subject typed in a machine's market is kept without a cost capture", async () => {
  const fixture = await createValuationFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: { ...workbookMarket, subject: { age: 4, usefulLife: 30, brand: "Caterpillar" } } }));
  const back = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(back.market.subject, { age: 4, usefulLife: 30, brand: "Caterpillar" });
  assert.equal(back.configured.cost, false);
});
