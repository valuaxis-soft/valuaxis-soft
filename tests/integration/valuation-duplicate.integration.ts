/**
 * A copy of a valuation («Duplicar», and the version of a reopening) calculates
 * and prints exactly what its source does (QA, 30 Nov 2026: a duplicate lost
 * the typed FRe of a construction, 6,590,000 became 8,290,000; its cover image,
 * the «Mediana homologada» and the conservation states were gone too).
 *
 * Property style: valuations with every capture filled with invented, seeded
 * values are duplicated and versioned, and everything read from them (the
 * calculations, the calculation memory, the document and the printed dictamen)
 * is compared, before and after recomputing. Local database only.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { Prisma } from "@prisma/client";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { COVER_IMAGE_ENTITY, getPrincipalCoverImage } from "../../src/features/files/services/valuation-cover-image";
import { deleteDatosImage, listDatosImages, DATOS_IMAGE_ENTITY } from "../../src/features/files/services/valuation-datos-image";
import { deleteDocumentHeaderImage, getDocumentHeaderImage, HEADER_IMAGE_ENTITY } from "../../src/features/files/services/valuation-document-header-image";
import { listTerrainSketches, TERRAIN_SKETCH_ENTITY } from "../../src/features/files/services/valuation-terrain-sketch";
import { NEW_VALUATION_PRECISION } from "../../src/features/valuations/calculation/calculation-precision";
import { getConclusionCalculation, saveConclusionSettings } from "../../src/features/valuations/calculation/conclusion.service";
import { getConstructionTypes } from "../../src/features/valuations/calculation/construction-types.service";
import { costDocumentBlocks } from "../../src/features/valuations/calculation/cost-document";
import { getCostCalculation, saveCostCalculation } from "../../src/features/valuations/calculation/cost.service";
import { DEFAULT_LAND, costColumnsOf, costEngineConfig, costInputOf, emptyInstallation, toCostEngineInput, type CostInputDto } from "../../src/features/valuations/calculation/cost-types";
import { applyTableLayout, layoutOf } from "../../src/features/valuations/calculation/generated-table-layout";
import { getIncomeCalculation, saveIncomeCalculation } from "../../src/features/valuations/calculation/income.service";
import { DEFAULT_ANNUITY, DEFAULT_DEDUCTIONS, DEFAULT_MARKET_RATE } from "../../src/features/valuations/calculation/income-types";
import { getMachineryCalculation, saveMachineryCalculation } from "../../src/features/valuations/calculation/machinery.service";
import { MACHINERY_PROPERTY_TYPE } from "../../src/features/valuations/calculation/machinery-types";
import { comparableRowKey, marketDocumentBlocks, marketPhotoBlocks, withGeneratedBlocks } from "../../src/features/valuations/calculation/market-document";
import { createComparable, deleteComparable, getMarketCalculation, recomputeMarkets, saveComparableReview, saveMarketSettings } from "../../src/features/valuations/calculation/market.service";
import { COMPARABLE_TYPES, DEFAULT_FACTOR_SLOTS, marketEngineConfig, toMarketEngineInput, type ComparableFactorDto, type ComparableType, type FactorType } from "../../src/features/valuations/calculation/market-types";
import { statisticalDocumentBlocks, withStatisticalBlocks } from "../../src/features/valuations/calculation/statistical-document";
import { getStatisticalCalculation, saveStatisticalCalculation } from "../../src/features/valuations/calculation/statistical.service";
import { defaultStatisticalSettings } from "../../src/features/valuations/calculation/statistical-types";
import { ValuationDictamen } from "../../src/features/valuations/components/dictamen/valuation-dictamen";
import { caratulaFromValuation, initialMetaFor, initialSectionsFor } from "../../src/features/valuations/components/workspace/model/initial-hydration";
import { buildSectionsPayload } from "../../src/features/valuations/components/workspace/model/save-payload";
import { computeCostApproach } from "../../src/features/valuations/engine/costs";
import { computeMarketApproach } from "../../src/features/valuations/engine/market";
import { Trace } from "../../src/features/valuations/engine/trace";
import { loadCalculationMemory } from "../../src/features/valuations/memory/calculation-memory.service";
import type { AppSection, Block, TableContent } from "../../src/features/valuations/model";
import { getValuationByPublicId, getValuationVersionByPublicId } from "../../src/features/valuations/repositories/valuation.repository";
import { getCanonicalSectionKey } from "../../src/features/valuations/sections/section-registry";
import { ensureTableV2 } from "../../src/features/valuations/services/table";
import { changesFactors, reviewCopies } from "../../src/features/valuations/services/copy-review.service";
import { duplicateValuation } from "../../src/features/valuations/services/valuation-duplicate.service";
import { copyVersionContent, referenceRemap } from "../../src/features/valuations/services/valuation-version-copy.service";
import { concludeValuation, saveValuationSections } from "../../src/features/valuations/services/valuation-workflow.service";
import { storageProvider } from "../../src/infrastructure/storage/storage-provider";
import { workbookCost, workbookMarket } from "../machinery-workbook.fixture";
// Must load after the components so client-only libraries still see no DOM at import time.
import "../support/ssr-portal-shim";
import { createValuationFixture, prisma } from "./support";
import { legacyReopen } from "./legacy-reopen.helper";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

/** Mulberry32: the same seed always gives the same valuation, so a failure is repeatable. */
function randomOf(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

async function placeOf(publicId: string) {
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  return { publicId, versionId: (avaluo.IdVersionTrabajo ?? avaluo.IdVersionFinal)!, folio: avaluo.SFolio };
}

const createVersion = (fixture: Fixture) =>
  saveValuationSections({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, sections: [] });

/* ------------------------------------------------------------------ */
/*  A valuation with everything filled                                 */
/* ------------------------------------------------------------------ */

async function relateFile(fixture: Fixture, entity: string, identifier: string, options: { principal?: boolean; metadata?: Prisma.InputJsonValue } = {}) {
  const [fileType, relationType] = await Promise.all([
    prisma.tipoArchivo.findFirstOrThrow({ where: { SClave: "IMAGEN_SUJETO" } }),
    prisma.tipoRelacionArchivo.findFirstOrThrow({ where: { SClave: "AVALUO" } }),
  ]);
  return prisma.archivo.create({
    data: {
      IdOrganizacion: fixture.organizationId, IdUsuarioCarga: fixture.user.id, IdTipoArchivo: fileType.IdTipoArchivo,
      SBucket: "local", SClaveObjeto: `pruebas/${randomUUID()}/imagen.jpg`, SNombreOriginal: "imagen.jpg", STipoMime: "image/jpeg", SExtension: ".jpg",
      ITamanoBytes: BigInt(10), SChecksum: randomUUID(), JMetadatos: options.metadata ?? {},
      relacionesArchivo: {
        create: { IdTipoRelacionArchivo: relationType.IdTipoRelacionArchivo, SEntidad: entity, SIdentificadorEntidad: identifier, BPrincipal: options.principal ?? true },
      },
    },
  });
}

async function fillMarket(fixture: Fixture, type: ComparableType, random: () => number) {
  const { publicId, user } = fixture;
  const rent = type.endsWith("RENTA");
  const unit = rent ? 25 + random() * 10 : 9000 + random() * 2000;
  const factor = (kind: FactorType, value: number | null, subject: number | null = null, comparable: number | null = null): ComparableFactorDto =>
    ({ type: kind, value, subjectRating: subject, comparableRating: comparable, justification: `Justificación ${kind}` });
  await saveMarketSettings(publicId, user, {
    comparableType: type, subjectArea: 180 + Math.round(random() * 40), baseArea: type === "TERRENO_VENTA" ? 200 : null, surfacePower: 4,
    adoptedUnitValue: Math.round(unit * 0.98), justification: "Dentro del rango observado.", additionalAmount: rent ? 0 : 50_000,
    factorSlots: DEFAULT_FACTOR_SLOTS, offerMark: 2, homologationNote: "Nota propia", subjectCharacteristics: { zone: "Centro" },
  });
  for (let index = 0; index < 5; index += 1) {
    const area = 150 + Math.round(random() * 100);
    await createComparable(publicId, user, type, {
      location: `Calle Inventada ${type} ${index + 1}`, area, price: Math.round(area * unit * (0.95 + random() * 0.1)),
      factors: [factor("NEGOCIACION", 0.95), factor("ZONA", null, 1, 1.02), factor("FRENTE", Math.round((1 + random() / 50) * 10_000) / 10_000)],
      landUse: "Habitacional", shape: "Regular", zone: "Centro", frontage: 8, depth: 20, topography: "Plana", services: "Completos", notes: `Notas ${index}`,
      sourceName: "Portal Ejemplo", contactName: "Contacto Inventado", contactPhone: "000 000 0000", url: null, offerDate: "2026-11-04",
      latitude: 20.7 + index / 1000, longitude: -102.3, factorJustification: `Texto ${index}`,
    });
  }
  // One taken out of the market stays set aside, to come back with «Deshacer».
  const before = await getMarketCalculation(publicId, fixture.organizationId, type);
  await deleteComparable(publicId, user, before.comparables[4].id);
  const market = await getMarketCalculation(publicId, fixture.organizationId, type);
  await saveComparableReview(publicId, user, market.comparables[0].id, { status: "POR_REVISAR", checks: {}, notes: "Se consultó el anuncio." });
  // Its photo is in a folder named by the comparable: the copy shows the same file.
  for (const comparable of market.comparables) {
    await prisma.comparableAvaluo.update({
      where: { UIdentificadorPublico: comparable.id },
      data: { JImagenesSnapshot: [{ id: randomUUID(), key: `organizaciones/x/avaluos/y/comparables/${comparable.id}/imagenes/foto.jpg`, title: "Fachada", main: true }] },
    });
  }
}

function costsOf(random: () => number): CostInputDto {
  const criterion = { kind: "PROPIO" as const, name: "Criterio inventado", options: [{ label: "Nuevo", factor: 0.98 }, { label: "Normal", factor: 0.95 }, { label: "Reparaciones Sencillas", factor: 0.75 }] };
  const row = (ref: string, extra: Partial<CostInputDto["constructions"][number]>) => ({
    ref, description: `Construcción ${ref}`, classification: "Moderno", quality: "Media", area: 100 + Math.round(random() * 100), age: 6, usefulLife: 70,
    conservation: 0.75, conservationState: "Reparaciones Sencillas", ageFactor: null, otherFactor: 1, extraFactors: [0.97], resultantFactor: null, completion: 1, undivided: 1,
    unitReplacementCost: 8000 + Math.round(random() * 5000), ...extra,
  }) as CostInputDto["constructions"][number];
  return {
    land: { ...DEFAULT_LAND, subjectArea: 360, unitValue: 10_500 },
    constructions: [
      row("T-1", { resultantFactor: 0.5 }),
      row("T-2", { ageFactor: 0.8123, conservation: 0.95, conservationState: "Normal" }),
      row("T-3", { conservation: null, conservationState: undefined, conservationRating: 7, extraFactors: [Math.round((0.9 + random() / 10) * 10_000) / 10_000] }),
    ],
    installations: [
      { ...emptyInstallation(0), description: "Cisterna", quantity: 1, age: 5, usefulLife: 30, conservation: 0.95, conservationState: "Normal", unitReplacementCost: 35_000, costName: "Cisterna de 10 m³" },
      { ...emptyInstallation(1), description: "Barda", quantity: 40, age: 5, usefulLife: 50, conservation: 0.9, resultantFactor: 0.6, unitReplacementCost: 1500 },
      { ...emptyInstallation(2), description: "", unit: "Lote", quantity: 1, conservation: null, unitReplacementCost: 900 },
    ],
    indirects: [{ concept: "Proyecto ejecutivo", percentage: 0.05, base: null }],
    columns: {
      ...costColumnsOf(null),
      constructions: { other: "Función", extra: ["Vista"], conservation: criterion },
      installations: { other: "Otro", extra: [], conservation: criterion },
      extraValues: [{ id: "v1", label: "Obra exterior", amount: 12_500 }],
      removedIndirects: [{ concept: "Licencias", percentage: "3", base: "" }],
    },
  };
}

async function fillStatistical(fixture: Fixture, type: ComparableType) {
  const market = await getMarketCalculation(fixture.publicId, fixture.organizationId, type);
  const rows: Array<[number, number]> = [[106, 1_450_000], [204, 2_850_000], [176, 2_150_000], [77, 990_000], [180, 2_350_000], [140, 1_800_000]];
  const defaults = defaultStatisticalSettings(type);
  await saveStatisticalCalculation(fixture.publicId, fixture.user, {
    settings: {
      ...defaults, subject: { area: "150" }, variables: [{ key: "area", coding: "DIRECT" }],
      regression: { ...defaults.regression, enabled: true, showInDictamen: true, title: null },
      goal: { enabled: true, showInDictamen: true, title: null }, showComparison: true,
    },
    comparables: rows.map(([area, price], index) => ({
      id: `pm-${index + 1}`, reference: index + 1, price, values: { area: String(area) }, marketComparableId: market.comparables[index]?.id ?? null,
    })),
  });
}

/** The table with what the appraiser sets on a comparable's row: a row out of the print and a column of his own. */
function withOwnRows(table: TableContent, comparableIds: string[]): TableContent {
  const source = ensureTableV2(table);
  const rowOf = (id: string) => source.rows.find((row) => row.id.includes(comparableRowKey(id)))?.id;
  const [first, second] = [rowOf(comparableIds[0]), rowOf(comparableIds[1])];
  if (!first || !second) return table;
  return applyTableLayout(table, {
    hiddenRows: [second],
    extraColumns: [{ id: "extra-propia", name: "Mi columna", after: null, values: { [first]: "Texto propio del valuador" } }],
  });
}

const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);

function marketBlocks(market: Awaited<ReturnType<typeof getMarketCalculation>>) {
  const input = toMarketEngineInput(market);
  return marketDocumentBlocks(market, input.ok ? computeMarketApproach(input.input, marketEngineConfig(market.settings, market.precision), new Trace()) : null);
}

const marketSectionKey = (type: ComparableType) => (type.endsWith("RENTA") ? "MERCADO_RENTAS" : "MERCADO_VENTA");

/** Writes the document as the editor does: the calculations' pages, the appraiser's changes on them and his own content. */
async function fillDocument(fixture: Fixture, datosImageId: string) {
  const { publicId, organizationId, user } = fixture;
  const detail = (await getValuationByPublicId(publicId, organizationId))!;
  let sections = initialSectionsFor(detail);
  const change = (key: string, update: (section: AppSection) => AppSection) => {
    sections = sections.map((section) => (getCanonicalSectionKey(section.id) === key ? update(section) : section));
  };
  let reference = "";
  for (const type of COMPARABLE_TYPES) {
    const market = await getMarketCalculation(publicId, organizationId, type);
    if (!market.configured) continue;
    const ids = market.comparables.map((comparable) => comparable.id);
    const blocks = marketBlocks(market).map((block): Block => ({
      ...block,
      tables: block.tables.map((item) => withOwnRows(item, ids)),
      apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((item) => withOwnRows(item, ids)) })),
    }));
    change(marketSectionKey(type), (section) => withGeneratedBlocks(section, type, blocks));
    change("CROQUIS_COMPARABLES", (section) => withGeneratedBlocks(section, type, marketPhotoBlocks(market), { kind: "fotos" }));
    const table = tablesOf(blocks).map((item) => ensureTableV2(item)).find((item) => item.rows.some((row) => row.id.includes(comparableRowKey(ids[0]))));
    if (table && !reference) reference = `{t:${table.id}:${table.rows.find((row) => row.id.includes(comparableRowKey(ids[0])))!.id}:${table.columns[0].id}|1}`;
  }
  const statistical = await getStatisticalCalculation(publicId, organizationId, "INMUEBLE_VENTA");
  change("METODOS_ALTERNATIVOS", (section) => withStatisticalBlocks(section, "INMUEBLE_VENTA", statisticalDocumentBlocks(statistical)));
  const costs = await getCostCalculation(publicId, organizationId);
  const input = toCostEngineInput(costs);
  assert.ok(input.ok);
  const trace = new Trace();
  const costBlocks = costDocumentBlocks(costs, computeCostApproach(input.input, costEngineConfig(costs), trace), trace);
  change("COSTOS", (section) => ({ ...section, blocks: costBlocks }));
  change("DATOS_GENERALES", (section) => ({
    ...section,
    blocks: section.blocks.map((block, index) => (index ? block : { ...block, images: [{ id: datosImageId, title: "Plano", src: datosImageId, enabled: true }] })),
  }));
  const caratula = caratulaFromValuation(detail, initialMetaFor(detail), sections);
  await saveValuationSections({
    publicId, organizationId, user, sections: buildSectionsPayload(sections),
    caratula: {
      ...caratula, solicitante: "Solicitante Inventado", propietario: "Propietaria Inventada", fechaAvaluo: "2099-12-01", mesesVigencia: 6,
      firmas: [{ name: "Arq. Uno Inventado", cedula: "1111111", role: "Perito" }, { name: "Ing. Dos Inventada", cedula: "2222222", role: "" }],
    },
  });
  // A live formula that reads a comparable's row (services/live-formulas.ts).
  assert.ok(reference, "a market's table has a row of a comparable");
  const { versionId } = await placeOf(publicId);
  const approach = await prisma.enfoqueCosto.findUniqueOrThrow({ where: { IdVersionAvaluo: versionId } });
  const configuration = approach.JConfiguracion as Prisma.JsonObject;
  await prisma.enfoqueCosto.update({
    where: { IdEnfoqueCosto: approach.IdEnfoqueCosto },
    data: { JConfiguracion: { ...configuration, formulas: { ...(configuration.formulas as Prisma.JsonObject), "land.unitValue": `=10500*${reference}` } } },
  });
}

async function buildFullValuation(seed: number, precision: "excel" | "shown") {
  const random = randomOf(seed);
  const fixture = await createValuationFixture({ precision });
  const { publicId, organizationId, user } = fixture;
  await createVersion(fixture);
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  const property = await prisma.propiedad.create({
    data: {
      IdOrganizacion: organizationId, IdTipoInmueble: avaluo.IdTipoInmueble, SNombre: "Sujeto inventado",
      JCaracteristicas: { croquis: { drafts: { "croquis-macro": { comparables: { on: true, markets: ["TERRENO_VENTA"] } } } }, claseAvaluo: "INMUEBLE" },
    },
  });
  await prisma.avaluo.update({ where: { IdAvaluo: avaluo.IdAvaluo }, data: { IdPropiedadSujeto: property.IdPropiedad } });
  for (const type of ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"] as const) await fillMarket(fixture, type, random);
  await fillStatistical(fixture, "INMUEBLE_VENTA");
  await saveIncomeCalculation(publicId, user, {
    method: "tabla", annuity: DEFAULT_ANNUITY, marketRate: DEFAULT_MARKET_RATE,
    rentableUnits: [{ description: "Casa", area: 180, unitRent: null }, { description: "Local", area: 40, unitRent: 35 + Math.round(random() * 5) }],
    deductions: DEFAULT_DEDUCTIONS, deductionsSplit: 4, ratingColumns: [1, 3, 1, 2, 2, 0, 4], appliedRate: 0.0886, rateFromMarket: 0.085, weightedRate: 0.0865,
    rounding: -3, roundingChosen: true,
  });
  await saveCostCalculation(publicId, user, costsOf(random));
  await saveConclusionSettings(publicId, user, {
    method: { kind: "weighted", weights: { costos: 0.4, mercado: 0.4, ingresos: 0.2 } }, justification: "Ponderado.",
    summaryRows: [{ source: "costos", label: "Físico" }, { source: "mercado-inmuebles", label: "Mercado" }, { source: "regresion", label: "Regresión" }], valueChart: true, rounding: -4,
  });
  await relateFile(fixture, COVER_IMAGE_ENTITY, publicId);
  await relateFile(fixture, HEADER_IMAGE_ENTITY, publicId);
  await relateFile(fixture, TERRAIN_SKETCH_ENTITY, publicId, { metadata: { slot: "macro" } });
  await relateFile(fixture, TERRAIN_SKETCH_ENTITY, publicId, { metadata: { slot: "micro" } });
  const detail = (await getValuationByPublicId(publicId, organizationId))!;
  const firstBlock = initialSectionsFor(detail).find((section) => getCanonicalSectionKey(section.id) === "DATOS_GENERALES")!.blocks[0];
  const datos = await relateFile(fixture, DATOS_IMAGE_ENTITY, `${publicId}:${firstBlock.id}`, { principal: false, metadata: { blockId: firstBlock.id } });
  await fillDocument(fixture, datos.UIdentificadorPublico);
  return fixture;
}

async function buildMachineryValuation() {
  const fixture = await createValuationFixture();
  const type = await prisma.tipoInmueble.findUniqueOrThrow({ where: { SClave: MACHINERY_PROPERTY_TYPE } });
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { IdTipoInmueble: type.IdTipoInmueble } });
  await createVersion(fixture);
  await saveMachineryCalculation(fixture.publicId, fixture.user, { cost: workbookCost, market: workbookMarket });
  await saveConclusionSettings(fixture.publicId, fixture.user, { method: { kind: "single", approach: "costos" }, justification: null });
  return fixture;
}

/* ------------------------------------------------------------------ */
/*  Everything a valuation says                                        */
/* ------------------------------------------------------------------ */

const LETTERHEAD = { name: "Despacho de prueba", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };
const FIXED_DAY = new Date("2026-11-30T12:00:00Z");

const comparableIdsOf = async (versionId: number) => (await prisma.comparableAvaluo.findMany({
  where: { IdVersionAvaluo: versionId }, orderBy: { IdComparableAvaluo: "asc" }, select: { UIdentificadorPublico: true },
})).map((row) => row.UIdentificadorPublico);

const typeIdsOf = async (versionId: number) => (await prisma.tipoConstruccionAvaluo.findMany({
  where: { construccionAvaluo: { IdVersionAvaluo: versionId } }, orderBy: { IdTipoConstruccionAvaluo: "asc" }, select: { IdTipoConstruccionAvaluo: true },
})).map((row) => row.IdTipoConstruccionAvaluo);

const plain = <T>(value: T) => JSON.parse(JSON.stringify(value)) as T;

/** The calculations, the memory, the document and the printed dictamen, as they are read for the screen. */
async function everything(user: Fixture["user"], publicId: string) {
  const organizationId = user.organizationId;
  const detail = (await getValuationByPublicId(publicId, organizationId))!;
  // When each one was started and concluded is its own, not its source's.
  const { memory: { record: _record, ...memory }, comparables } = await loadCalculationMemory(user, publicId, FIXED_DAY);
  const sections = initialSectionsFor(detail);
  const { versionId } = await placeOf(publicId);
  const stored = {
    costs: await prisma.enfoqueCosto.findUnique({
      where: { IdVersionAvaluo: versionId },
      select: { NValorTerreno: true, NValorConstrucciones: true, NValorInstalaciones: true, NValorIndirectos: true, NValorFisicoTotal: true },
    }),
    income: await prisma.enfoqueIngreso.findUnique({ where: { IdVersionAvaluo: versionId }, select: { NValorCapitalizacion: true, NTasaAplicada: true } }),
    machinery: await prisma.enfoqueMaquinaria.findUnique({ where: { IdVersionAvaluo: versionId }, select: { NValorFisico: true, NValorMercado: true } }),
    statistical: await prisma.metodoEstadistico.findMany({ where: { IdVersionAvaluo: versionId }, orderBy: { STipoComparable: "asc" }, select: { STipoComparable: true, NValorRegresion: true, NValorMetas: true, JComparables: true } }),
    summary: await prisma.resumenValor.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true, NValorConcluido: true, SValorConLetra: true } }),
    comparables: await prisma.comparableAvaluo.findMany({
      where: { IdVersionAvaluo: versionId }, orderBy: { IdComparableAvaluo: "asc" },
      select: { BIncluido: true, SMotivoExclusion: true, IOrden: true, IReferencia: true, JRevision: true, JImagenesSnapshot: true },
    }),
    runs: await prisma.ejecucionCalculo.findMany({
      where: { IdVersionAvaluo: versionId }, orderBy: { SClaveCalculo: "asc" },
      select: { SClaveCalculo: true, JValoresEntrada: true, JValoresSalida: true, resultados: { orderBy: { SClaveResultado: "asc" }, select: { SClaveResultado: true, NValorNumerico: true, IOrden: true } } },
    }),
    subject: await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId }, select: { propiedadSujeto: { select: { JCaracteristicas: true } } } }),
  };
  return {
    markets: await Promise.all(COMPARABLE_TYPES.map((type) => getMarketCalculation(publicId, organizationId, type))),
    statistical: await Promise.all(COMPARABLE_TYPES.map((type) => getStatisticalCalculation(publicId, organizationId, type))),
    constructionTypes: await getConstructionTypes(publicId, organizationId),
    costs: await getCostCalculation(publicId, organizationId),
    income: await getIncomeCalculation(publicId, organizationId),
    machinery: await getMachineryCalculation(publicId, organizationId),
    conclusion: await getConclusionCalculation(publicId, organizationId),
    stored, memory, cards: comparables, sections,
    caratula: caratulaFromValuation(detail, initialMetaFor(detail), sections),
    images: {
      cover: (await getPrincipalCoverImage(user, publicId))?.id ?? null,
      header: (await getDocumentHeaderImage(user, publicId))?.id ?? null,
      datos: (await listDatosImages(user, publicId)).map((image) => [image.id, image.blockId]),
      sketches: (await listTerrainSketches(user, publicId)).map((sketch) => `${sketch.slot}:${sketch.id}`).sort(),
    },
    dictamen: renderToStaticMarkup(createElement(ValuationDictamen, {
      canShare: false, concluded: detail.locked, letterhead: LETTERHEAD, initialValuation: detail, unaccreditedNotice: false, valuationId: publicId,
    })),
  };
}

type Everything = Awaited<ReturnType<typeof everything>>;
type Place = Awaited<ReturnType<typeof placeOf>>;

/** What the copy says with its ids (valuation, comparables, construction types) and its folio back to the source's. */
async function asSource(copy: Everything, from: Place, to: Place): Promise<Everything> {
  const [sourceIds, copyIds, sourceTypes, copyTypes] = await Promise.all([comparableIdsOf(from.versionId), comparableIdsOf(to.versionId), typeIdsOf(from.versionId), typeIdsOf(to.versionId)]);
  assert.equal(copyIds.length, sourceIds.length);
  assert.equal(copyTypes.length, sourceTypes.length);
  let text = JSON.stringify(copy);
  copyIds.forEach((id, index) => { text = text.replaceAll(id, sourceIds[index]); });
  text = text.replaceAll(to.publicId, from.publicId).replaceAll(to.folio, from.folio);
  // The construction types carry their row's id.
  const typeOf = new Map(copyTypes.map((id, index) => [id, sourceTypes[index]]));
  const normalize = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(normalize);
    if (!value || typeof value !== "object") return value;
    const next = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalize(item)]));
    return "usefulLife" in next && typeof next.id === "number" && typeOf.has(next.id) ? { ...next, id: typeOf.get(next.id) } : next;
  };
  return normalize(JSON.parse(text)) as Everything;
}

function assertSame(copy: Everything, source: Everything, label: string) {
  for (const key of Object.keys(source) as (keyof Everything)[]) assert.deepEqual(copy[key], source[key], `${label}: ${key}`);
}

/** No JSON or text of the copy still names a comparable of the source (the folder of a stored file apart). */
async function assertNoSourceReference(sourceVersionId: number, copyVersionId: number) {
  const ids = await comparableIdsOf(sourceVersionId);
  const tables = [
    "devpware_secciones_documentos", "devpware_metodos_estadisticos", "devpware_enfoques_mercados", "devpware_enfoques_costos", "devpware_comparables_avaluos",
    "devpware_enfoques_ingresos", "devpware_enfoques_maquinaria", "devpware_resumenes_valores", "devpware_ejecuciones_calculos", "devpware_construcciones_avaluos",
  ];
  const texts: string[] = [];
  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<Array<{ row: string }>>(`SELECT to_jsonb(t)::text AS "row" FROM "${table}" t WHERE t."IdVersionAvaluo" = $1`, copyVersionId);
    texts.push(...rows.map((item) => item.row));
  }
  const nodes = await prisma.nodoDocumento.findMany({
    where: { seccionDocumento: { IdVersionAvaluo: copyVersionId } },
    include: { valores: true, tablasDocumentos: { include: { columnas: true, filas: { include: { celdas: true } } } } },
  });
  texts.push(...nodes.map((node) => JSON.stringify(node, (_key, value: unknown) => (typeof value === "bigint" ? String(value) : value))));
  let found = 0;
  for (const id of await comparableIdsOf(copyVersionId)) if (texts.some((text) => text.includes(`cmp-${id}`))) found += 1;
  assert.ok(found > 0, "the document names the copy's comparables");
  for (const id of ids) {
    const named = new RegExp(`(?<!/)(?<!%2F)${id}`, "i");
    const left = texts.find((text) => named.test(text));
    assert.ok(!left, `a comparable of the source is still named: …${left?.slice(Math.max(0, left.search(named) - 80), left.search(named) + 60)}…`);
  }
}

/* ------------------------------------------------------------------ */
/*  Tests                                                              */
/* ------------------------------------------------------------------ */

test("QA 30 Nov: a duplicate keeps the typed FRe and Edad, the conservation state, the Ross-Heidecke rating and the added factors, and its value", async () => {
  const fixture = await createValuationFixture();
  await createVersion(fixture);
  await saveCostCalculation(fixture.publicId, fixture.user, costsOf(randomOf(1)));
  const source = await getCostCalculation(fixture.publicId, fixture.organizationId);
  const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
  const copy = await getCostCalculation(duplicated.id, fixture.organizationId);
  const captured = (calculation: typeof source) =>
    calculation.constructions.map((row) => [row.ref, row.resultantFactor, row.ageFactor, row.conservationState ?? null, row.conservationRating, row.extraFactors]);
  assert.deepEqual(captured(copy), captured(source));
  assert.equal(copy.constructions[0].resultantFactor, 0.5);
  assert.equal(copy.constructions[1].ageFactor, 0.8123);
  assert.equal(copy.constructions[0].conservationState, "Reparaciones Sencillas");
  assert.equal(copy.constructions[2].conservationRating, 7);

  // Saved again, as changing anything in the copy does, it keeps its value.
  const value = async (publicId: string) =>
    Number((await prisma.enfoqueCosto.findUniqueOrThrow({ where: { IdVersionAvaluo: (await placeOf(publicId)).versionId } })).NValorFisicoTotal);
  const before = await value(fixture.publicId);
  assert.ok(before > 0);
  assert.equal(await value(duplicated.id), before);
  await saveCostCalculation(duplicated.id, fixture.user, costInputOf(copy));
  assert.equal(await value(duplicated.id), before);
});

describe("everything a copy says is what its source says", () => {
  for (const [seed, precision] of [[11, "excel"], [12, "shown"], [13, "shown"]] as const) {
    test(`seed ${seed}, precision ${precision}: a duplicate, and recomputed`, async () => {
      const fixture = await buildFullValuation(seed, precision);
      const { user, publicId } = fixture;
      const source = plain(await everything(user, publicId));
      // What it compares is really there.
      assert.ok(source.statistical[1].market?.median, "the median of the market's run");
      assert.match(JSON.stringify(source.sections), /Mediana homologada/);
      assert.match(source.dictamen, /Texto propio del valuador/);
      assert.equal(source.markets.filter((market) => market.comparables.length === 4).length, 3);
      assert.ok(source.images.cover && source.images.header && source.images.datos.length === 1 && source.images.sketches.length === 2);
      assert.ok(source.stored.runs.length >= 6, "every approach has its run");

      const duplicated = await duplicateValuation(user, publicId);
      const [from, to] = [await placeOf(publicId), await placeOf(duplicated.id)];
      await assertNoSourceReference(from.versionId, to.versionId);
      assertSame(await asSource(await everything(user, duplicated.id), from, to), source, "duplicate");
      assert.deepEqual(plain(await everything(user, publicId)), source, "the source is untouched");

      // Opening the copy writes its pages again and leaves its document alone, with what the appraiser set on each comparable's row.
      const sections = initialSectionsFor((await getValuationByPublicId(duplicated.id, user.organizationId))!);
      for (const type of ["TERRENO_VENTA", "INMUEBLE_VENTA", "INMUEBLE_RENTA"] as const) {
        const market = await getMarketCalculation(duplicated.id, user.organizationId, type);
        const section = sections.find((item) => getCanonicalSectionKey(item.id) === marketSectionKey(type))!;
        assert.equal(withGeneratedBlocks(section, type, marketBlocks(market)), section, `${type}: the same pages`);
        assert.ok(tablesOf(section.blocks).map(layoutOf).some((layout) => layout.hiddenRows?.some((row) => market.comparables.some((comparable) => row.includes(comparable.id)))));
      }

      // Recomputed from what each one stores, they still say the same.
      for (const place of [from, to]) await prisma.$transaction((tx) => recomputeMarkets(tx, place.versionId), { timeout: 60_000 });
      assertSame(await asSource(await everything(user, duplicated.id), from, to), plain(await everything(user, publicId)), "recomputed");
    });
  }

  test("the version of a reopening", async () => {
    const fixture = await buildFullValuation(21, "shown");
    const { user, publicId, organizationId } = fixture;
    const draft = plain(await everything(user, publicId));
    await concludeValuation({ publicId, organizationId, user });
    const from = await placeOf(publicId);
    await legacyReopen({ publicId, organizationId, user, reason: "Revisión", acceptedText: "Acepto" });
    const to = await placeOf(publicId);
    assert.notEqual(to.versionId, from.versionId);
    await assertNoSourceReference(from.versionId, to.versionId);
    assertSame(await asSource(await everything(user, publicId), from, to), draft, "reopened");
    // The concluded version is still there to be read.
    const version = (await getValuationVersionByPublicId(publicId, organizationId, 1))!;
    assert.deepEqual(plain(initialSectionsFor(version)), draft.sections);
  });

  test("a machinery valuation", async () => {
    const { user, publicId } = await buildMachineryValuation();
    const source = plain(await everything(user, publicId));
    assert.equal(source.machinery.applies, true);
    assert.equal(Number(source.stored.machinery?.NValorFisico), 933_000);
    const duplicated = await duplicateValuation(user, publicId);
    const [from, to] = [await placeOf(publicId), await placeOf(duplicated.id)];
    assertSame(await asSource(await everything(user, duplicated.id), from, to), source, "duplicate");
    const { cost, market } = await getMachineryCalculation(duplicated.id, user.organizationId);
    await saveMachineryCalculation(duplicated.id, user, { cost, market });
    assertSame(await asSource(await everything(user, duplicated.id), from, to), source, "recomputed");
  });

  test("a duplicate of a concluded valuation, and its own conclusion", async () => {
    const fixture = await buildFullValuation(31, "shown");
    const { user, publicId, organizationId } = fixture;
    const draft = plain(await everything(user, publicId));
    await concludeValuation({ publicId, organizationId, user });
    const concluded = plain(await everything(user, publicId));
    const duplicated = await duplicateValuation(user, publicId);
    const [from, to] = [await placeOf(publicId), await placeOf(duplicated.id)];
    assertSame(await asSource(await everything(user, duplicated.id), from, to), draft, "duplicate of a concluded one");
    await concludeValuation({ publicId: duplicated.id, organizationId, user });
    assertSame(await asSource(await everything(user, duplicated.id), from, to), concluded, "both concluded");
  });
});

test("the copy calculates with the source's precision: the one of before, 4 decimals or the new one", async () => {
  for (const stored of [null, { decimals: 4, calculateWithShown: true }, { ...NEW_VALUATION_PRECISION }]) {
    const fixture = await createValuationFixture({ precision: "shown" });
    await createVersion(fixture);
    const { versionId } = await placeOf(fixture.publicId);
    await prisma.versionAvaluo.update({ where: { IdVersionAvaluo: versionId }, data: { JConfiguracionCalculo: stored ?? Prisma.DbNull } });
    const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
    const copy = await prisma.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: (await placeOf(duplicated.id)).versionId } });
    assert.deepEqual(copy.JConfiguracionCalculo, stored);
  }
});

test("the comparables of a duplicate are of its own valuation", async () => {
  const fixture = await createValuationFixture();
  await fillMarket(fixture, "TERRENO_VENTA", randomOf(5));
  const count = (publicId: string) => prisma.comparableAvaluo.count({ where: { avaluo: { UIdentificadorPublico: publicId } } });
  const before = await count(fixture.publicId);
  const duplicated = await duplicateValuation(fixture.user, fixture.publicId);
  assert.equal(await count(duplicated.id), before);
  assert.equal(await count(fixture.publicId), before, "the source does not gain the copy's");
});

test("the images of the copy are the same files: deleting one in either leaves the other's", async (t) => {
  const deleted: string[] = [];
  t.mock.method(storageProvider, "deleteObject", async (key: string) => { deleted.push(key); });
  const fixture = await createValuationFixture();
  const { user, publicId } = fixture;
  await createVersion(fixture);
  const header = await relateFile(fixture, HEADER_IMAGE_ENTITY, publicId);
  const datos = await relateFile(fixture, DATOS_IMAGE_ENTITY, `${publicId}:bloque-1`, { principal: false, metadata: { blockId: "bloque-1" } });
  const duplicated = await duplicateValuation(user, publicId);

  await deleteDocumentHeaderImage(user, duplicated.id);
  await deleteDatosImage(user, duplicated.id, datos.UIdentificadorPublico);
  assert.equal(await getDocumentHeaderImage(user, duplicated.id), null);
  assert.deepEqual(await listDatosImages(user, duplicated.id), []);
  assert.equal((await getDocumentHeaderImage(user, publicId))?.id, header.UIdentificadorPublico);
  assert.equal((await listDatosImages(user, publicId))[0]?.id, datos.UIdentificadorPublico);
  assert.deepEqual(deleted, [], "the file is still shown");

  // Nobody else shows them now: they leave the storage.
  await deleteDatosImage(user, publicId, datos.UIdentificadorPublico);
  await deleteDocumentHeaderImage(user, publicId);
  assert.deepEqual(deleted, [datos.SClaveObjeto, header.SClaveObjeto]);
});

test("an image the source replaced, or of another firm, is not copied", async () => {
  const fixture = await createValuationFixture();
  const other = await createValuationFixture();
  const { user, publicId } = fixture;
  await createVersion(fixture);
  await relateFile(fixture, COVER_IMAGE_ENTITY, publicId, { principal: false });
  await relateFile(other, COVER_IMAGE_ENTITY, publicId);
  const duplicated = await duplicateValuation(user, publicId);
  assert.equal(await getPrincipalCoverImage(user, duplicated.id), null);
});

test("a comparable's id is renamed wherever it names the comparable, never in the path of a stored file", () => {
  const [source, copy] = [randomUUID() as string, randomUUID() as string];
  const remap = referenceRemap(new Map([[source, copy]]));
  assert.equal(remap.text(`r-tabla-k-cmp-${source}`), `r-tabla-k-cmp-${copy}`);
  assert.equal(remap.text(`={t:tabla:r-tabla-k-cmp-${source}:col-2|650}`), `={t:tabla:r-tabla-k-cmp-${copy}:col-2|650}`);
  const key = `organizaciones/a/avaluos/b/comparables/${source}/imagenes/c.jpg`;
  assert.equal(remap.text(key), key);
  assert.equal(remap.text(encodeURIComponent(key)), encodeURIComponent(key));
  assert.deepEqual(remap.json({ [`cmp-${source}`]: [{ key, id: source }] }), { [`cmp-${copy}`]: [{ key, id: copy }] });
  assert.equal(remap.text(null), null);
});

test("the operator's review lists the copies of before the fix, by folio and counts, and writes nothing", async () => {
  const fixture = await createValuationFixture();
  const { user, publicId, organizationId } = fixture;
  await createVersion(fixture);
  await fillMarket(fixture, "INMUEBLE_VENTA", randomOf(7));
  await saveCostCalculation(publicId, user, costsOf(randomOf(7)));
  await relateFile(fixture, COVER_IMAGE_ENTITY, publicId);
  const healthy = await duplicateValuation(user, publicId);
  assert.deepEqual(await reviewCopies({ organizationId }), { duplicates: 1, versions: 0, rows: [] }, "a copy of today is not listed");

  // The copy as it was made until then: its factors under the source's types, no runs, no cover, comparables of the source.
  const [from, to] = [await placeOf(publicId), await placeOf(healthy.id)];
  const source = await prisma.enfoqueCosto.findUniqueOrThrow({ where: { IdVersionAvaluo: from.versionId } });
  const sourceValuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: publicId } });
  await prisma.enfoqueCosto.update({ where: { IdVersionAvaluo: to.versionId }, data: { JConfiguracion: source.JConfiguracion as Prisma.InputJsonValue } });
  await prisma.ejecucionCalculo.deleteMany({ where: { IdVersionAvaluo: to.versionId } });
  await prisma.relacionArchivo.deleteMany({ where: { SIdentificadorEntidad: healthy.id } });
  await prisma.comparableAvaluo.updateMany({ where: { IdVersionAvaluo: to.versionId }, data: { IdAvaluo: sourceValuation.IdAvaluo } });
  const { rows } = await reviewCopies({ organizationId });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].sourceFolio, rows[0].copyFolio, rows[0].kind], [from.folio, to.folio, "duplicado"]);
  assert.deepEqual(rows[0].lost, { resultantFactor: 1, ageFactor: 1, conservationState: 2, conservationRating: 1, extraFactors: 3 });
  assert.equal(changesFactors(rows[0]), true);
  assert.deepEqual([rows[0].costsSavedAgain, rows[0].missingRuns, rows[0].missingCover, rows[0].comparablesElsewhere], [false, 1, true, 5]);

  // Saved again since (what QA did): its factors are gone from its data, and it is still listed.
  const copy = await getCostCalculation(healthy.id, organizationId);
  await saveCostCalculation(healthy.id, user, costInputOf(copy));
  const again = (await reviewCopies({ organizationId })).rows[0];
  assert.deepEqual(again.lost, rows[0].lost);
  assert.equal(again.costsSavedAgain, true);
  const other = await createValuationFixture();
  assert.deepEqual(await reviewCopies({ organizationId: other.organizationId }), { duplicates: 0, versions: 0, rows: [] }, "only the organization asked for");
});

/** A model hung from the version that nobody decided whether a copy carries would repeat the bug in silence. */
test("every model of a version is either copied or left out on purpose", () => {
  const COPIED = [
    "SeccionDocumento", "ValorNodoDocumento", "EjecucionCalculo", "CaratulaAvaluo", "ConstruccionAvaluo", "InstalacionEspecialAvaluo", "EnfoqueCosto", "CostoIndirecto",
    "EnfoqueMercado", "EnfoqueIngreso", "EnfoqueMaquinaria", "MetodoEstadistico", "ResumenValor", "ComparableAvaluo",
  ];
  const LEFT_OUT = [
    // Nothing of the app writes them.
    "ValorCampoPersonalizado", "DatoGeneralAvaluo", "ZonaAvaluo", "TerrenoAvaluo", "ConsideracionAvaluo", "EnfoqueRenta", "ConclusionAvaluo", "HistorialUsoComparable", "CapturaMapa",
    "SnapshotVersionAvaluo", "BloqueoVersionAvaluo", "Trabajo", "Importacion",
    // Of the version they happened in: its history, its searches and its exports.
    "EstadoAvaluoHistorial", "BusquedaComparable", "ExportacionAvaluo",
  ];
  const models = Prisma.dmmf.datamodel.models.filter((model) => model.name !== "VersionAvaluo" && model.fields.some((field) => field.name === "IdVersionAvaluo")).map((model) => model.name);
  assert.deepEqual([...models].sort(), [...COPIED, ...LEFT_OUT].sort());
});

test("a copy over a version with a precision of its own takes the source's, and an empty one has no runs", async () => {
  const fixture = await createValuationFixture();
  const { versionId } = await placeOf(fixture.publicId);
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const state = await prisma.estadoVersionAvaluo.findFirstOrThrow({ where: { SClave: "TRABAJO" } });
  const target = await prisma.versionAvaluo.create({
    data: { IdAvaluo: avaluo.IdAvaluo, IdUsuarioCreador: fixture.user.id, IdEstadoVersionAvaluo: state.IdEstadoVersionAvaluo, INumeroVersion: 90, JConfiguracionCalculo: { ...NEW_VALUATION_PRECISION } },
  });
  await prisma.$transaction((tx) => copyVersionContent(tx, { fromVersionId: versionId, toVersionId: target.IdVersionAvaluo }));
  assert.equal(await prisma.ejecucionCalculo.count({ where: { IdVersionAvaluo: target.IdVersionAvaluo } }), 0);
  assert.equal((await prisma.versionAvaluo.findUniqueOrThrow({ where: { IdVersionAvaluo: target.IdVersionAvaluo } })).JConfiguracionCalculo, null);
});
