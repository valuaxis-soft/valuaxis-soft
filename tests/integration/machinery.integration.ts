import assert from "node:assert/strict";
import { after, test } from "node:test";
import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { machineryInputSchema } from "../../src/features/valuations/calculation/machinery-schemas";
import { getMachineryCalculation, saveMachineryCalculation } from "../../src/features/valuations/calculation/machinery.service";
import { MACHINERY_PROPERTY_TYPE } from "../../src/features/valuations/calculation/machinery-types";
import { getValuationByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { initiallyHiddenSections } from "../../src/features/valuations/sections/section-registry";
import { concludeValuation, initializeWorkingVersionStructure, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
import { createValuationFixture, prisma } from "./support";
import { legacyReopen } from "./legacy-reopen.helper";

after(() => prisma.$disconnect());

/** A valuation of machinery and equipment, as the creation form leaves it. */
async function machineryFixture() {
  const fixture = await createValuationFixture();
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: MACHINERY_PROPERTY_TYPE } });
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { IdTipoInmueble: type.IdTipoInmueble } });
  return fixture;
}

const stored = async (publicId: string) => {
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  const approach = await prisma.enfoqueMaquinaria.findUniqueOrThrow({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! } });
  const executions = await prisma.ejecucionCalculo.findMany({
    where: { IdVersionAvaluo: valuation.IdVersionTrabajo!, SClaveCalculo: { startsWith: "MOTOR.MAQUINARIA." } },
    include: { resultados: true },
    orderBy: { SClaveCalculo: "asc" },
  });
  return { physical: approach.NValorFisico === null ? null : Number(approach.NValorFisico), market: approach.NValorMercado === null ? null : Number(approach.NValorMercado), executions };
};

test("the book's example saves, reloads and gives 933,000 by costs and 980,000 by market", async () => {
  const fixture = await machineryFixture();
  // What the editor sends goes through the API schema.
  const payload = machineryInputSchema.parse({ cost: workbookCost, market: workbookMarket });
  await saveMachineryCalculation(fixture.publicId, fixture.user, payload);

  const values = await stored(fixture.publicId);
  assert.equal(values.physical, 933000);
  assert.equal(values.market, 980000);
  assert.deepEqual(values.executions.map((row) => row.SClaveCalculo), ["MOTOR.MAQUINARIA.COSTOS", "MOTOR.MAQUINARIA.MERCADO"]);
  const step = (key: string) => Number(values.executions.flatMap((row) => row.resultados).find((row) => row.SClaveResultado === key)?.NValorNumerico);
  assert.ok(Math.abs(step("meh.bien.vnr") - 740788.9020491218) < 0.01, "W42");
  assert.ok(Math.abs(step("meh.aditamentos.total") - 192389.25) < 0.01, "V59");
  assert.ok(Math.abs(step("meh.mercado.mediana") - 978738.7347164522) < 0.01, "AI89");

  const back = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(back.cost, { ...workbookCost, formulas: {} });
  assert.deepEqual(back.market, { ...workbookMarket, formulas: {} });
  assert.deepEqual(back.configured, { cost: true, market: true });
  assert.equal(back.applies, true);
  assert.equal(back.locked, false);

  const conclusion = await getConclusionCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(conclusion.values, { costos: 933000, mercado: 980000, ingresos: null });
  assert.equal(conclusion.marketSource, "MAQUINARIA_VENTA");
});

test("each capture is saved on its own and the conservation setting stays as saved", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: { ...workbookCost, conservationTwice: false } }));
  assert.deepEqual(await stored(fixture.publicId).then(({ physical, market }) => ({ physical, market })), { physical: 952000, market: null });
  assert.deepEqual((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).configured, { cost: true, market: false });

  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: workbookMarket }));
  assert.deepEqual(await stored(fixture.publicId).then(({ physical, market }) => ({ physical, market })), { physical: 952000, market: 980000 });

  // A request that does not state the setting keeps the one the valuation has.
  const { conservationTwice: _setting, ...cost } = workbookCost;
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: { ...cost, rounding: null } }));
  const values = await stored(fixture.publicId);
  // J42 · FMt · W34 + V59, without the FCo of the item and without rounding.
  const expected = 0.6395605718342495 * 0.95 * 1250502.5 + 192389.25;
  assert.ok(Math.abs((values.physical ?? 0) - expected) < 0.01, `unrounded physical value ${values.physical}`);
  assert.equal((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).cost.conservationTwice, false);
});

test("an incomplete capture is kept without a value, and typing slips are rejected", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({
    cost: { ...workbookCost, item: { ...workbookCost.item, rating: null } },
    market: { ...workbookMarket, usefulLife: null },
  }));
  const values = await stored(fixture.publicId);
  assert.deepEqual([values.physical, values.market, values.executions.length], [null, null, 0]);
  assert.equal((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).cost.item.name, "Retroexcavadora hidráulica");

  const rejects = (input: unknown) => assert.equal(machineryInputSchema.safeParse(input).success, false);
  rejects({});
  rejects({ cost: { ...workbookCost, item: { ...workbookCost.item, rating: 11 } } });
  rejects({ cost: { ...workbookCost, item: { ...workbookCost.item, quotedPrice: -1 } } });
  rejects({ cost: { ...workbookCost, attachments: [workbookCost.attachments[0], workbookCost.attachments[0]] } });
  rejects({ market: { ...workbookMarket, offers: [{ ...workbookMarket.offers[0], ref: "" }] } });
});

test("a useful life the age has consumed becomes the age plus one", async () => {
  const fixture = await machineryFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({
    cost: { ...workbookCost, attachments: [], rounding: null, item: { ...workbookCost.item, age: 35 } },
  }));
  // (1 − (35/36)^1.4) · 0.975 · 0.975 · 0.95 · 1,250,502.50
  const expected = (1 - (35 / 36) ** 1.4) * 0.975 * 0.975 * 0.95 * 1250502.5;
  assert.ok(Math.abs(((await stored(fixture.publicId)).physical ?? 0) - expected) < 0.01);
});

test("another organization cannot read or save it, and a valuation of another kind does not conclude with it", async () => {
  const fixture = await machineryFixture();
  const other = await createValuationFixture();
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost }));

  const notFound = (error: Error & { status?: number }) => error.status === 404;
  await assert.rejects(getMachineryCalculation(fixture.publicId, other.organizationId), notFound);
  await assert.rejects(saveMachineryCalculation(fixture.publicId, other.user, machineryInputSchema.parse({ market: workbookMarket })), notFound);
  assert.equal((await stored(fixture.publicId)).market, null);

  // A real-estate valuation keeps its own approaches even if a machinery capture is stored.
  await saveMachineryCalculation(other.publicId, other.user, machineryInputSchema.parse({ cost: workbookCost }));
  assert.equal((await getMachineryCalculation(other.publicId, other.organizationId)).applies, false);
  assert.deepEqual((await getConclusionCalculation(other.publicId, other.organizationId)).values, { costos: null, mercado: null, ingresos: null });
});

test("a concluded valuation rejects edits, and reopening copies the captures and their values", async () => {
  const fixture = await machineryFixture();
  const user = { ...fixture.user, permissions: [...fixture.user.permissions, "AVALUO_CONCLUIR", "AVALUO_REABRIR"] };
  await saveMachineryCalculation(fixture.publicId, user, machineryInputSchema.parse({ cost: workbookCost, market: workbookMarket }));
  await saveConclusionSettings(fixture.publicId, user, { method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.6 } }, justification: null });
  // ROUND(0.4 · 933,000 + 0.6 · 980,000, −4): one figure per value (FAL-14), the summary lists the physical
  // value as Costos rounded it («A miles»), not rounded again as the book did (930,000).
  const summary = async () => {
    const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
    const row = await prisma.resumenValor.findUniqueOrThrow({ where: { IdVersionAvaluo: (valuation.IdVersionTrabajo ?? valuation.IdVersionFinal)! } });
    return [Number(row.NValorEnfoqueCostos), Number(row.NValorEnfoqueMercado), Number(row.NValorConcluido)];
  };
  assert.deepEqual(await summary(), [933000, 980000, 960000]);

  // Concluding needs the document structure, created on the first save.
  await saveValuationSections({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user,
    sections: [{ id: "costos", label: "V", title: "ENFOQUE DE COSTOS", blocks: [] }],
  });
  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user });
  await assert.rejects(
    saveMachineryCalculation(fixture.publicId, user, machineryInputSchema.parse({ cost: workbookCost })),
    (error: Error & { status?: number }) => error.status === 409,
  );
  const concluded = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(concluded.locked, true);
  assert.deepEqual(concluded.cost, { ...workbookCost, formulas: {} }, "the final version still shows its capture");

  await legacyReopen({
    publicId: fixture.publicId,
    organizationId: fixture.organizationId,
    user,
    reason: "Revisión de la cotización",
    acceptedText: "Acepto reabrir el avalúo",
  });
  const reopened = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(reopened.locked, false);
  assert.deepEqual(reopened.cost, { ...workbookCost, formulas: {} });
  assert.deepEqual(reopened.market, { ...workbookMarket, formulas: {} });
  assert.deepEqual(await stored(fixture.publicId).then(({ physical, market }) => ({ physical, market })), { physical: 933000, market: 980000 });
  assert.deepEqual(await summary(), [933000, 980000, 960000]);
});

test("a new machinery valuation starts with the real estate sections hidden, and the appraiser's choice is what stays", async () => {
  const fixture = await machineryFixture();
  const { IdAvaluo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const hidden = async () => (await getValuationByPublicId(fixture.publicId, fixture.organizationId))!.sections.filter((section) => !section.enabled).map((section) => section.label);
  const save = async (shown: string[] = []) => {
    const { sections } = (await getValuationByPublicId(fixture.publicId, fixture.organizationId))!;
    // What the editor sends: every section with its visibility. Without blocks the content is not part of this test.
    await saveValuationSections({
      publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user,
      sections: sections.map((section) => ({ id: section.id, title: section.title, required: section.required, sortOrder: section.sortOrder, enabled: section.enabled || shown.includes(section.label) })),
    });
  };

  // As the creation of the valuation does it.
  await initializeWorkingVersionStructure({ avaluoId: IdAvaluo, userId: fixture.user.id, initiallyHidden: initiallyHiddenSections(MACHINERY_PROPERTY_TYPE) });
  const initial = ["TERRENO", "CONSTRUCCION", "MERCADO_RENTAS", "INGRESOS", "METODOS_ALTERNATIVOS", "CROQUIS_COMPARABLES", "INDIRECTOS", "MAPA_COMPARABLES"];
  assert.deepEqual(await hidden(), initial);

  await save();
  assert.deepEqual(await hidden(), initial, "saving keeps them hidden");
  await save(["TERRENO"]);
  assert.deepEqual(await hidden(), initial.slice(1), "a section shown again stays in view");

  // A valuation that already has its sections is not touched, whatever its type.
  const former = await machineryFixture();
  const formerRow = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: former.publicId } });
  await initializeWorkingVersionStructure({ avaluoId: formerRow.IdAvaluo, userId: former.user.id });
  await initializeWorkingVersionStructure({ avaluoId: formerRow.IdAvaluo, userId: former.user.id, initiallyHidden: initiallyHiddenSections(MACHINERY_PROPERTY_TYPE) });
  assert.equal((await getValuationByPublicId(former.publicId, former.organizationId))!.sections.every((section) => section.enabled), true);
});

test("the free technical characteristics are saved with the market capture, and a capture stored before they existed loads as it was", async () => {
  const fixture = await machineryFixture();
  const characteristics = [
    { label: "Cabina", subject: "Cerrada", values: ["Cerrada", "Cerrada", "Abierta", "Cerrada", "Cerrada"] },
    { label: "Kilómetros", subject: "2,145", values: ["1,325", "1,060", "1,730", "2,022", ""] },
  ];
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: workbookCost, market: { ...workbookMarket, characteristics } }));
  const back = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(back.market.characteristics, characteristics);
  assert.deepEqual((await stored(fixture.publicId)).market, 980000, "descriptive: the market value is the book's");

  // Removed and reordered rows are what the next save leaves.
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: { ...workbookMarket, characteristics: [characteristics[1]] } }));
  assert.deepEqual((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).market.characteristics, [characteristics[1]]);

  // The JSON of a valuation saved before the free rows existed has no such key.
  const { characteristics: _none, ...former } = workbookMarket;
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  await prisma.enfoqueMaquinaria.update({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! }, data: { JMercado: former } });
  const old = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(old.market, { ...workbookMarket, formulas: {} });
  assert.deepEqual(old.market.characteristics, []);
});

test("the market's factors as columns, its additional amount and its names save, and the conclusion takes the value", async () => {
  const fixture = await machineryFixture();
  // FCo taken out of the homologation and a factor of the appraiser's left empty (1), plus 20,000.
  const market = {
    ...workbookMarket,
    factorColumns: [{ key: "maintenance", label: "Mant." }, { key: "technological", label: "FOt" }, { key: "economic", label: "FOe" }, { key: "xpropio", label: "Factor propio" }],
    additionalAmount: 20000,
    fieldLabels: { brand: "Fabricante" },
    linkedColumns: { homologacion: ["location"] },
    offerLabels: ["ALTA", "MEDIA", "BAJA"],
    offerMark: 0,
    justification: "Factores del valuador.",
  };
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market }));
  const back = await getMachineryCalculation(fixture.publicId, fixture.organizationId);
  assert.deepEqual(back.market.factorColumns, market.factorColumns);
  assert.deepEqual(back.market.fieldLabels, { brand: "Fabricante" });
  assert.deepEqual(back.market.linkedColumns, { homologacion: ["location"] });
  assert.equal(back.market.offerMark, 0);
  // The book's V.N.R. of each offer (AK81:AK85) over its FCo (AA81:AA85): 1,403,342.80 · 1,669,476.83 · 1,223,423.42 ·
  // 877,243.69 · 1,502,557.65; median 1,403,342.80, ROUND(…, −4) = 1,400,000, plus 20,000.
  assert.equal((await stored(fixture.publicId)).market, 1420000);
  assert.equal((await getConclusionCalculation(fixture.publicId, fixture.organizationId)).values.mercado, 1420000);
});

/* Video 8.13, 18:01: six factors, the FEd among them, the FRe not. */
test("the machinery homologation takes the FEd and five factors; a sixth beyond the FEd is refused, one saved with more keeps them", async () => {
  const fixture = await machineryFixture();
  const columns = (count: number) => Array.from({ length: count }, (_, index) => ({ key: `xf${index}`, label: `F${index}` }));
  const save = (count: number) => saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ market: { ...workbookMarket, factorColumns: columns(count) } }));
  const refused = (error: unknown) => error instanceof Error && /hasta 6 factores contando el FEd/.test(error.message);
  await save(5);
  await assert.rejects(save(6), refused);
  // A capture saved while ten were allowed.
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const approach = await prisma.enfoqueMaquinaria.findUniqueOrThrow({ where: { IdVersionAvaluo: valuation.IdVersionTrabajo! } });
  await prisma.enfoqueMaquinaria.update({ where: { IdEnfoqueMaquinaria: approach.IdEnfoqueMaquinaria }, data: { JMercado: { ...(approach.JMercado as Record<string, unknown>), factorColumns: columns(7) } } });
  await save(7);
  assert.equal((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).market.factorColumns?.length, 7);
  await assert.rejects(save(8), refused);
});

test("the V.R.N. por indexación and «No aplica» as exchange rate are saved and reloaded (video 9.9)", async () => {
  const fixture = await machineryFixture();
  const indexation = { enabled: true, price: 25_000, originYear: "1966", originIndex: 31.4, currentYear: "2025", currentIndex: 309.52 };
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: { ...workbookCost, indexation } }));
  const step = async (key: string) => Number((await stored(fixture.publicId)).executions.flatMap((row) => row.resultados).find((row) => row.SClaveResultado === key)?.NValorNumerico);
  assert.ok(Math.abs(await step("meh.bien.indexacion.factor") - 9.857324840764331) < 1e-6, "factor de indexación");
  assert.ok(Math.abs(await step("meh.bien.indexacion.precio") - 246_433.1210191083) < 0.01, "precio ajustado");
  assert.deepEqual((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).cost.indexation, indexation);

  // A national quotation: «No aplica» counts at 1, so the V.R.N. is the quotation in pesos.
  const national = { ...workbookCost, item: { ...workbookCost.item, quotedPrice: 1_147_250, exchangeRate: 1, exchangeRateApplies: false } };
  await saveMachineryCalculation(fixture.publicId, fixture.user, machineryInputSchema.parse({ cost: { ...national, indexation: null } }));
  assert.equal((await stored(fixture.publicId)).physical, 933000, "same value as US$65,000 × 17.65");
  assert.equal((await getMachineryCalculation(fixture.publicId, fixture.organizationId)).cost.item.exchangeRateApplies, false);
});
