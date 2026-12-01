/**
 * The live formulas of the calculation panels follow the document
 * (services/live-formulas.ts): after the document is saved, every panel field
 * whose formula reads a concept or a cell is read again against it, and a
 * capture whose values changed is saved again through its own service, which
 * checks it, recomputes the approach and chains what depends on it (market →
 * costs and income → conclusion). A reference deleted or circular keeps its
 * last value; the panel says why.
 *
 * Only versions with live formulas pay for it: the captures are first looked
 * at for a reference, and the document is loaded only then. It never makes
 * the document save fail: a capture that cannot be saved again is left as it
 * was and logged.
 */
import type { Prisma } from "@prisma/client";

import type { AuthUser } from "@/features/auth/model";
import { prisma } from "@/infrastructure/database/prisma-client";
import { initialSectionsFor } from "../components/workspace/model/initial-hydration";
import { getValuationByPublicId } from "../repositories/valuation.repository";
import { computeCostApproach } from "../engine/costs";
import { computeIncomeApproach } from "../engine/income";
import { computeMachineryMarket } from "../engine/machinery";
import { computeMarketApproach } from "../engine/market";
import { Trace } from "../engine/trace";
import type { AppSection, Block } from "../model";
import { getCanonicalSectionKey } from "../sections/section-registry";
import { buildFormulaIndex, withLiveTables, type FormulaIndex, type LiveFormulaTable } from "../services/formula-references";
import {
  followComparableFormulas,
  followStatisticalFormulas,
  hasLiveReferences,
  resolveCaptureFormulas,
  withValueAtPath,
  type FormulaCellPlace,
  type LiveFormulaOwner,
} from "../services/live-formulas";
import { asRecord } from "./access";
import { captureDisplayBlocks } from "./capture-display";
import { storedFormulas, type CapturedFormulas, type PercentFields } from "./captured-formulas";
import { getConclusionCalculation, saveConclusionSettings } from "./conclusion.service";
import { conclusionSettingsSchema } from "./conclusion-schemas";
import { CONCLUSION_PERCENT_FIELDS } from "./conclusion-types";
import { getConstructionTypes, saveConstructionTypes } from "./construction-types.service";
import { getCostCalculation, saveCostCalculation } from "./cost.service";
import { constructionTypesSchema, costInputSchema } from "./cost-schemas";
import { costDocumentBlocks, costFormulaPlaces } from "./cost-document";
import { COST_PERCENT_FIELDS, costEngineConfig, toCostEngineInput, type CostCalculationDto } from "./cost-types";
import { getIncomeCalculation, saveIncomeCalculation } from "./income.service";
import { incomeInputSchema } from "./income-schemas";
import { incomeCaptureBlocks, incomeFormulaPlaces } from "./income-document";
import { INCOME_PERCENT_FIELDS, incomeEngineConfig, toIncomeEngineInput, type IncomeCalculationDto } from "./income-types";
import { machineryFormulaPlaces, machineryMarketBlocks } from "./machinery-document";
import { toMachineryMarketEngineInput, type MachineryCalculationDto } from "./machinery-types";
import { getMachineryCalculation, saveMachineryCalculation } from "./machinery.service";
import { machineryInputSchema } from "./machinery-schemas";
import { getMarketCalculation, saveMarketSettings, updateComparable } from "./market.service";
import { comparableInputSchema, marketSettingsSchema } from "./market-schemas";
import { marketDocumentBlocks, marketFormulaPlaces } from "./market-document";
import { COMPARABLE_TYPES, comparableFormValues, isRentComparableType, marketEngineConfig, toMarketEngineInput, type ComparableType } from "./market-types";
import { getStatisticalCalculation, saveStatisticalCalculation } from "./statistical.service";
import { statisticalInputSchema } from "./statistical-schemas";

const liveIn = (formulas: unknown) => Object.values(storedFormulas(formulas)).some(hasLiveReferences);

/** The captures of the version that hold a live formula, by the calculation they belong to. */
async function capturesWithLiveFormulas(versionId: number): Promise<Set<LiveFormulaOwner>> {
  const [cost, constructions, income, conclusion, markets, machinery, comparables, statistical] = await Promise.all([
    prisma.enfoqueCosto.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true } }),
    prisma.construccionAvaluo.findMany({ where: { IdVersionAvaluo: versionId }, select: { JDatosAdicionales: true } }),
    prisma.enfoqueIngreso.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true } }),
    prisma.resumenValor.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true } }),
    prisma.enfoqueMercado.findMany({ where: { IdVersionAvaluo: versionId }, select: { JConfiguracion: true, tipoComparable: { select: { SClave: true } } } }),
    prisma.enfoqueMaquinaria.findUnique({ where: { IdVersionAvaluo: versionId }, select: { JCostos: true, JMercado: true } }),
    prisma.comparableAvaluo.findMany({ where: { IdVersionAvaluo: versionId, BIncluido: true }, select: { JPropiedadSnapshot: true, tipoComparable: { select: { SClave: true } } } }),
    prisma.metodoEstadistico.findMany({ where: { IdVersionAvaluo: versionId }, select: { STipoComparable: true, JConfiguracion: true, JComparables: true } }),
  ]);
  const formulasOf = (json: Prisma.JsonValue | null | undefined, key = "formulas") => asRecord(json ?? null)[key];
  const owners = new Set<LiveFormulaOwner>();
  for (const market of markets) {
    const type = market.tipoComparable.SClave as ComparableType;
    if (COMPARABLE_TYPES.includes(type) && liveIn(formulasOf(market.JConfiguracion))) owners.add(`MERCADO:${type}`);
  }
  // The comparables' cards, characteristics and homologation factors keep theirs with the property.
  for (const comparable of comparables) {
    const type = comparable.tipoComparable.SClave as ComparableType;
    if (COMPARABLE_TYPES.includes(type) && liveIn(formulasOf(comparable.JPropiedadSnapshot))) owners.add(`MERCADO:${type}`);
  }
  // The alternative methods keep each formula as the value typed: any tag in the apartado is one.
  for (const row of statistical) {
    const type = row.STipoComparable as ComparableType;
    if (COMPARABLE_TYPES.includes(type) && hasLiveReferences(JSON.stringify([row.JConfiguracion, row.JComparables]))) owners.add(`ESTADISTICO:${type}`);
  }
  if (constructions.some((row) => liveIn(formulasOf(row.JDatosAdicionales, "typeFormulas")))) owners.add("CONSTRUCCIONES");
  if (liveIn(formulasOf(cost?.JConfiguracion))) owners.add("COSTOS");
  if (liveIn(formulasOf(income?.JConfiguracion))) owners.add("INGRESOS");
  if (liveIn(formulasOf(machinery?.JCostos)) || liveIn(formulasOf(machinery?.JMercado))) owners.add("MAQUINARIA");
  if (liveIn(formulasOf(conclusion?.JConfiguracion))) owners.add("CONCLUSION");
  return owners;
}

/** A capture with its formulas read again: null when no value changed. */
function followed<T extends object>(capture: T, formulas: CapturedFormulas | undefined, index: FormulaIndex, owner: LiveFormulaOwner, percent?: PercentFields, place?: (path: string) => FormulaCellPlace | null) {
  if (!formulas || !Object.values(formulas).some(hasLiveReferences)) return null;
  const update = resolveCaptureFormulas(formulas, index, owner, percent, place);
  const changes = Object.entries(update.values);
  if (!changes.length) return null;
  const next = changes.reduce((current, [path, value]) => withValueAtPath(current, path, value), capture);
  return { ...next, formulas: update.formulas };
}

/** The blocks of the calculation's pages as its section shows them, with the appraiser's own columns and rows. */
const liveTablesOf = (section: AppSection | undefined, blocks: Block[]): LiveFormulaTable[] =>
  captureDisplayBlocks(section?.blocks ?? [], { blocks, placeholderIds: [] }).filter((item) => item.capture).flatMap(({ block }) => [
    ...block.tables.map((table) => ({ blockId: block.id, blockTitle: block.title, table })),
    ...block.apartados.flatMap((apartado) => apartado.tables.map((table) => ({ blockId: block.id, blockTitle: apartado.title || block.title, table }))),
  ]);

/** Most turns a formula that reads another formula of its own calculation takes to settle. */
const MAX_TURNS = 8;

/**
 * The cost approach with the formulas of its own cells read against its
 * pages, as they are with each change: a formula that reads another one
 * takes its value too. Null when nothing changed.
 */
function followedCosts(cost: CostCalculationDto, index: FormulaIndex, section: AppSection | undefined) {
  let current = cost;
  let changed = false;
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    const input = toCostEngineInput(current);
    const trace = new Trace();
    const result = input.ok ? computeCostApproach(input.input, costEngineConfig(current), trace) : null;
    const pages = costDocumentBlocks(current, result, input.ok ? trace : null, { capture: true });
    const next = followed(current, current.formulas, withLiveTables(index, liveTablesOf(section, pages)), "COSTOS", COST_PERCENT_FIELDS, costFormulaPlaces(current));
    if (!next) break;
    current = next;
    changed = true;
  }
  return changed ? current : null;
}

const sectionOf = (sections: AppSection[], key: string) => sections.find((section) => getCanonicalSectionKey(section.id) === key);

/** The index with the pages of the machinery market as they are captured. */
function machineryIndex(machinery: MachineryCalculationDto, index: FormulaIndex, sections: AppSection[]) {
  const input = toMachineryMarketEngineInput(machinery.market);
  const blocks = machineryMarketBlocks(machinery.market, machinery.cost.item, input.ok ? computeMachineryMarket(input.input) : null, { capture: true });
  return withLiveTables(index, liveTablesOf(sectionOf(sections, "MERCADO_VENTA"), blocks));
}

/** The index with the pages of the income approach as they are captured. */
function incomeIndex(income: IncomeCalculationDto, index: FormulaIndex, sections: AppSection[]) {
  const input = toIncomeEngineInput(income);
  const blocks = incomeCaptureBlocks(income, input.ok ? computeIncomeApproach(input.input, incomeEngineConfig(income)) : null);
  return withLiveTables(index, liveTablesOf(sectionOf(sections, "INGRESOS"), blocks));
}

/**
 * Reads the live formulas of the valuation's working version again against
 * its document and saves the captures whose values changed. Returns the
 * calculations saved again, for the editor to bring their pages up to date.
 */
export async function refreshLiveFormulas(publicId: string, user: AuthUser): Promise<LiveFormulaOwner[]> {
  try {
    return await followLiveFormulas(publicId, user);
  } catch (error) {
    console.error("[LIVE_FORMULAS] No se pudieron leer las fórmulas", { publicId, error: error instanceof Error ? error.message : String(error) });
    return [];
  }
}

async function followLiveFormulas(publicId: string, user: AuthUser): Promise<LiveFormulaOwner[]> {
  const avaluo = await prisma.avaluo.findFirst({
    where: { UIdentificadorPublico: publicId, IdOrganizacion: user.organizationId, BActivo: true, DFechaEliminacion: null },
    select: { IdVersionTrabajo: true, BBloqueado: true },
  });
  if (!avaluo?.IdVersionTrabajo || avaluo.BBloqueado) return [];
  const owners = await capturesWithLiveFormulas(avaluo.IdVersionTrabajo);
  if (!owners.size) return [];

  const valuation = await getValuationByPublicId(publicId, user.organizationId);
  if (!valuation) return [];
  const sections = initialSectionsFor(valuation);
  const index = buildFormulaIndex(sections);
  const organizationId = user.organizationId;
  const saved: LiveFormulaOwner[] = [];
  /** Saves a capture again through its service; one that fails is left as it was. */
  const attempt = async (owner: LiveFormulaOwner, run: () => Promise<boolean>) => {
    try {
      if (await run()) saved.push(owner);
    } catch (error) {
      console.error("[LIVE_FORMULAS] No se pudo actualizar", { publicId, owner, error: error instanceof Error ? error.message : String(error) });
    }
  };

  // In the order the server chains them: markets, construction types, costs, income, machinery, conclusion.
  for (const type of COMPARABLE_TYPES) {
    if (!owners.has(`MERCADO:${type}`)) continue;
    await attempt(`MERCADO:${type}`, async () => {
      const market = await getMarketCalculation(publicId, organizationId, type);
      // Each comparable whose card, characteristics or factors read the document is saved as its card does (it recomputes the market).
      let comparables = 0;
      const input = toMarketEngineInput(market);
      const result = input.ok ? computeMarketApproach(input.input, marketEngineConfig(market.settings, market.precision)) : null;
      // Its own pages, for the formulas of its cells that read the others of their row.
      const pages = marketDocumentBlocks(market, result, { capture: true });
      const section = sectionOf(sections, isRentComparableType(type) ? "MERCADO_RENTAS" : "MERCADO_VENTA");
      const marketIndex = withLiveTables(index, liveTablesOf(section, pages));
      const places = marketFormulaPlaces(market);
      for (const comparable of market.comparables) {
        const next = followComparableFormulas(comparable, marketIndex, `MERCADO:${type}`, places.comparable(comparable.id));
        if (!next) continue;
        await updateComparable(publicId, user, comparable.id, comparableInputSchema.parse(comparableFormValues(next)));
        comparables += 1;
      }
      const next = market.configured ? followed(market.settings, market.settings.formulas, marketIndex, `MERCADO:${type}`, undefined, places.settings) : null;
      if (next) await saveMarketSettings(publicId, user, marketSettingsSchema.parse(next));
      return Boolean(next) || comparables > 0;
    });
  }
  // After the markets, which they compare with.
  for (const type of COMPARABLE_TYPES) {
    if (!owners.has(`ESTADISTICO:${type}`)) continue;
    await attempt(`ESTADISTICO:${type}`, async () => {
      const statistical = await getStatisticalCalculation(publicId, organizationId, type);
      const next = statistical.configured ? followStatisticalFormulas({ settings: statistical.settings, comparables: statistical.comparables }, index, `ESTADISTICO:${type}`) : null;
      if (next) await saveStatisticalCalculation(publicId, user, statisticalInputSchema.parse(next));
      return Boolean(next);
    });
  }
  if (owners.has("CONSTRUCCIONES")) {
    await attempt("CONSTRUCCIONES", async () => {
      const types = await getConstructionTypes(publicId, organizationId);
      const next = followed({ types: types.types }, types.formulas, index, "CONSTRUCCIONES");
      if (next) await saveConstructionTypes(publicId, user, constructionTypesSchema.parse(next));
      return Boolean(next);
    });
  }
  if (owners.has("COSTOS")) {
    await attempt("COSTOS", async () => {
      const cost = await getCostCalculation(publicId, organizationId);
      const next = cost.configured ? followedCosts(cost, index, sectionOf(sections, "COSTOS")) : null;
      if (next) await saveCostCalculation(publicId, user, costInputSchema.parse(next));
      return Boolean(next);
    });
  }
  if (owners.has("INGRESOS")) {
    await attempt("INGRESOS", async () => {
      const income = await getIncomeCalculation(publicId, organizationId);
      const next = income.configured ? followed(income, income.formulas, incomeIndex(income, index, sections), "INGRESOS", INCOME_PERCENT_FIELDS, incomeFormulaPlaces) : null;
      if (next) await saveIncomeCalculation(publicId, user, incomeInputSchema.parse(next));
      return Boolean(next);
    });
  }
  if (owners.has("MAQUINARIA")) {
    await attempt("MAQUINARIA", async () => {
      const machinery = await getMachineryCalculation(publicId, organizationId);
      const cost = machinery.configured.cost ? followed(machinery.cost, machinery.cost.formulas, index, "MAQUINARIA") : null;
      const market = machinery.configured.market ? followed(machinery.market, machinery.market.formulas, machineryIndex(machinery, index, sections), "MAQUINARIA", undefined, machineryFormulaPlaces(machinery.market)) : null;
      if (cost || market) await saveMachineryCalculation(publicId, user, machineryInputSchema.parse({ ...(cost ? { cost } : {}), ...(market ? { market } : {}) }));
      return Boolean(cost || market);
    });
  }
  if (owners.has("CONCLUSION")) {
    await attempt("CONCLUSION", async () => {
      const conclusion = await getConclusionCalculation(publicId, organizationId);
      const next = conclusion.configured ? followed(conclusion, conclusion.formulas, index, "CONCLUSION", CONCLUSION_PERCENT_FIELDS) : null;
      if (next) await saveConclusionSettings(publicId, user, conclusionSettingsSchema.parse(next));
      return Boolean(next);
    });
  }
  return saved;
}
