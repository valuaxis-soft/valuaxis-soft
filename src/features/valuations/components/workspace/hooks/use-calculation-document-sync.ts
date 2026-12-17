import { useEffect, useEffectEvent, useRef, useState } from "react";

import { valuedGoodsOf } from "@/features/valuations/calculation/goods-wording";
import { api } from "@/lib/api-client";
import { printsAdvertiserData } from "@/features/valuations/services/advertiser-data";
import {
  caratulaConclusionValues,
  conclusionSourceLabels,
  conclusionValues,
  hasConcludedValueConcept,
  isConclusionCalculatedConcept,
  withSectionSigners,
  withConceptValues,
  withSharedValuesSettled,
  withMachineryConcludedSection,
  withSummaryRowConcepts,
  withValueChart,
} from "@/features/valuations/calculation/conclusion-document";
import { canConclude, conclusionEngineConfig, conclusionInput, type ConclusionCalculationDto } from "@/features/valuations/calculation/conclusion-types";
import { COST_TEMPLATE_BLOCK_IDS, costDocumentBlocks } from "@/features/valuations/calculation/cost-document";
import { FACTOR_ANNEX_PREFIX, FACTOR_ANNEX_TEMPLATE_BLOCK_IDS, factorJustificationBlocks, marketsInReport } from "@/features/valuations/calculation/factor-justification-document";
import { costEngineConfig, toCostEngineInput, type CostCalculationDto } from "@/features/valuations/calculation/cost-types";
import { incomeDocumentBlocks, incomeFirstWriting, incomeSectionInReport, incomeTemplateUntouched, withIncomeBlocks } from "@/features/valuations/calculation/income-document";
import { OWN_RATE_METHOD, incomeEngineConfig, toIncomeEngineInput, type IncomeCalculationDto } from "@/features/valuations/calculation/income-types";
import { withOwnRateStarter, withoutUntouchedOwnRateStarter } from "@/features/valuations/calculation/own-rate-blocks";
import { findMachinerySubjectLife, subjectWithLife } from "@/features/valuations/calculation/machinery-subject-life";
import { isMachineryCostBlock, isMachineryMarketBlock, machineryCostBlocks, machineryMarketBlocks } from "@/features/valuations/calculation/machinery-document";
import { MACHINERY_PROPERTY_TYPE, toMachineryCostEngineInput, toMachineryMarketEngineInput, type MachineryCalculationDto } from "@/features/valuations/calculation/machinery-types";
import { appraisedGoodWording } from "@/features/valuations/services/appraised-good-wording";
import {
  GENERATED_BLOCK_PREFIX,
  MARKET_TEMPLATE_BLOCK_IDS,
  RENT_TEMPLATE_BLOCK_IDS,
  findSubjectBuiltArea,
  findSubjectLandArea,
  marketDocumentBlocks,
  marketPhotoBlocks,
  replaceGeneratedBlocks,
  withGeneratedBlocks,
} from "@/features/valuations/calculation/market-document";
import {
  COMPARABLE_TYPES,
  isRentComparableType,
  marketEngineConfig,
  toMarketEngineInput,
  type ComparableType,
  type MarketCalculationDto,
} from "@/features/valuations/calculation/market-types";
import { statisticalDocumentBlocks, withStatisticalBlocks, withoutStatisticalBlocks, workedSplitTables } from "@/features/valuations/calculation/statistical-document";
import type { StatisticalCalculationDto } from "@/features/valuations/calculation/statistical-types";
import { concludeValue } from "@/features/valuations/engine/conclusion";
import { computeCostApproach } from "@/features/valuations/engine/costs";
import { computeIncomeApproach } from "@/features/valuations/engine/income";
import { computeMachineryCost, computeMachineryMarket } from "@/features/valuations/engine/machinery";
import { computeMarketApproach, type MarketApproachResult } from "@/features/valuations/engine/market";
import { Trace } from "@/features/valuations/engine/trace";
import type { AppSection } from "@/features/valuations/model";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";
import { REPORT_APPROACHES, excludedReportApproaches } from "@/features/valuations/services/report-approaches";
import { EACH_SIGNATURE, signatureKey as signatureKeyOf } from "@/features/valuations/services/document-signers";
import { comparablesChanged } from "../model/save-status";
import { withCaptureSections } from "@/features/valuations/calculation/construction-capture";
import { useConstructionCapture } from "./use-construction-capture";
import type { EditorState } from "./use-editor-state";

const COST_PREFIX = `${GENERATED_BLOCK_PREFIX}costos`;

/**
 * Keeps the dictamen in step with the calculations: market and rent blocks,
 * comparable photos, cost blocks and construction tables (the types captured
 * in the construction section and the installations of the cost panel), income blocks, the
 * cost and market blocks of a machinery valuation, and the concluded value in
 * the conclusion section and the carátula. It follows
 * what the server stored, syncs on opening (a tab that is not open cannot
 * report) and after every change; unchanged results leave the document alone.
 */
export function useCalculationDocumentSync({
  canEdit,
  caratula,
  machinery,
  saveStatus,
  sections,
  setSaveStatus,
  updateCaratula,
  updateSections,
  vehicle = false,
  essence,
  valuationId,
}: Pick<EditorState, "caratula" | "saveStatus" | "sections" | "updateCaratula" | "updateSections"> & Partial<Pick<EditorState, "setSaveStatus">> & {
  canEdit: boolean;
  /** The valuation is of machinery and equipment. */
  machinery: boolean;
  /** What is valued is a vehicle: its machinery pages read its use in km (machinery-document.ts). */
  vehicle?: boolean;
  /** «¿Qué se está valuando?»: a machinery conclusion is named after it while its name is the system's. */
  essence?: string;
  valuationId: string | null;
}) {
  const updateBySection = (groupKey: string, update: (key: string, section: AppSection) => AppSection, options: { baseline?: boolean } = {}) => {
    updateSections((current) => {
      let changed = false;
      const next = current.map((section) => {
        const updated = update(getCanonicalSectionKey(section.id), section);
        if (updated !== section) changed = true;
        return updated;
      });
      return changed ? next : current;
    }, { groupKey, follows: true, ...options });
  };

  // The construction types and the installations are captured in their tables, in whatever section they are (video 10.2, 09:41).
  const constructionCapture = useConstructionCapture({
    canEdit,
    machinery,
    sections,
    valuationId,
    onCostsSaved: (calculation) => onCostCalculation(calculation),
    refreshCosts: () => refresh({ costs: true, conclusion: true }),
    updateCaptureSections: (change) =>
      updateSections((current) => withCaptureSections(current, change), { groupKey: "vincular-costos", follows: true }),
  });

  // The last calculation of each market, for the annex that sums up their justifications.
  const marketsByType = useRef(new Map<ComparableType, MarketCalculationDto>());
  // And its result, to write its pages again when the advertisers' data are included or left out.
  const marketResults = useRef(new Map<ComparableType, MarketApproachResult | null>());
  // The carátula's «Incluir datos del anunciante en la memoria» (matrix 1.5 bis): off, the offers print without them.
  const advertiserData = printsAdvertiserData(sections);
  // The last machinery calculation, to write its pages again when what is valued becomes a vehicle or stops being one.
  const lastMachinery = useRef<MachineryCalculationDto | null>(null);
  const applyFactorAnnex = () => {
    // A market left out of the dictamen ("Agregar al informe") is left out of the annex too; the machinery market goes after them.
    const machineryMarket = lastMachinery.current?.applies && lastMachinery.current.configured.market ? lastMachinery.current.market : null;
    const blocks = factorJustificationBlocks(marketsInReport([...marketsByType.current.values()], excludedReportApproaches(sections)), machineryMarket, { vehicle, goods: valuedGoodsOf(machinery, vehicle) });
    updateBySection("motor-anexo-factores", (key, section) =>
      key === "HOMOLOGACION"
        ? replaceGeneratedBlocks(section, (block) => block.id.startsWith(FACTOR_ANNEX_PREFIX), blocks, { placeholderIds: FACTOR_ANNEX_TEMPLATE_BLOCK_IDS })
        : section);
  };

  const applyMarket = (calculation: MarketCalculationDto, result: MarketApproachResult | null, annex = true) => {
    if (!canEdit || calculation.locked) return;
    const type = calculation.settings.comparableType;
    const mainBlocks = marketDocumentBlocks(calculation, result, { advertiserData, goods: valuedGoodsOf(machinery, vehicle) });
    const photoBlocks = marketPhotoBlocks(calculation);
    // Every market writes its own pages: land and buildings, for sale in the market section and for rent in the rent market.
    const [sectionKey, placeholders] = isRentComparableType(type)
      ? ["MERCADO_RENTAS", RENT_TEMPLATE_BLOCK_IDS]
      : ["MERCADO_VENTA", MARKET_TEMPLATE_BLOCK_IDS];
    updateBySection(`motor-mercado-${type}`, (key, section) =>
      key === sectionKey
        ? withGeneratedBlocks(section, type, mainBlocks, { placeholderIds: placeholders, comparables: calculation.comparables })
        : key === "CROQUIS_COMPARABLES"
          ? withGeneratedBlocks(section, type, photoBlocks, { kind: "fotos", position: "end" })
          : section);
    // A comparable added or deleted is a change of the valuation even when the pages read the same yet.
    if (comparablesChanged(marketsByType.current.get(type), calculation)) setSaveStatus?.("dirty");
    marketsByType.current.set(type, calculation);
    marketResults.current.set(type, result);
    if (annex) applyFactorAnnex();
  };

  // The statistical methods print in their own section (V7.3-19); a block a market section kept from before leaves it.
  const applyStatistical = (calculation: StatisticalCalculationDto) => {
    if (!canEdit || calculation.locked) return;
    const type = calculation.settings.comparableType;
    updateBySection(`motor-estadistico-${type}`, (key, section) =>
      key === "METODOS_ALTERNATIVOS" ? withStatisticalBlocks(section, type, statisticalDocumentBlocks(calculation, workedSplitTables(section.blocks)))
        : key === "MERCADO_VENTA" || key === "MERCADO_RENTAS" ? withoutStatisticalBlocks(section, type)
          : section);
  };

  /**
   * The cost page keeps its structure while data are missing (video 10.2,
   * 05:16 and 12:39: «los cálculos no me los oculten… aunque no tengan
   * datos»): A, B and C with their tables and the physical value, at $0.00
   * where nothing is captured yet. Written on opening for an approach never
   * saved, that first writing is not the appraiser's change (`baseline`). The
   * capture tables follow the types even before the cost approach is configured.
   */
  const applyCosts = (calculation: CostCalculationDto) => {
    if (!canEdit || calculation.locked) return;
    const input = calculation.configured ? toCostEngineInput(calculation) : null;
    const trace = new Trace();
    const result = input?.ok ? computeCostApproach(input.input, costEngineConfig(calculation), trace) : null;
    const blocks = costDocumentBlocks(calculation, result, input?.ok ? trace : null, { structure: true });
    updateSections((current) => {
      let changed = false;
      const written = current.map((section) => {
        // A machinery valuation writes its own cost pages (applyMachinery).
        if (machinery || getCanonicalSectionKey(section.id) !== "COSTOS") return section;
        const next = replaceGeneratedBlocks(section, (block) => block.id.startsWith(COST_PREFIX), blocks, { placeholderIds: COST_TEMPLATE_BLOCK_IDS });
        if (next !== section) changed = true;
        return next;
      });
      return constructionCapture.withCostCapture(changed ? written : current, calculation);
    }, { groupKey: "motor-costos", follows: true, baseline: !calculation.configured });
  };

  /**
   * An approach never saved writes its pages (with dashes where a datum is
   * missing) on opening, as costs do, when its section goes into the dictamen
   * (15 dic 2026: «que se muestre… si ellos no quieren uno, que apaguen el
   * botoncito»; before, only once the section was visited, so the chapter and
   * its numeral appeared then). They take the place of the template's blocks
   * (or go in a section that came without them, as a base template's does),
   * as long as nothing was written in those (24 nov 2026: «Bloques de la
   * plantilla», «Por capturar» and «tasa adoptada» confused the appraiser,
   * and its tables could not be formatted before the first result). That
   * first writing is not the appraiser's change: the editor starts from it
   * (`baseline`) instead of saying «Cambios pendientes».
   * `shown`: the income panel is open. A section hidden or left out of the
   * dictamen writes them then, as before, to capture in their tables.
   */
  // The method the income approach had: choosing «Construye tu propia tasa» puts its starting blocks once (own-rate-blocks.ts).
  const lastIncomeMethod = useRef<string | null>(null);
  const applyIncome = (calculation: IncomeCalculationDto, options: { shown?: boolean } = {}) => {
    const previous = lastIncomeMethod.current;
    lastIncomeMethod.current = calculation.method;
    if (!canEdit || calculation.locked) return;
    const chose = previous !== null && previous !== calculation.method;
    const own = (section: AppSection) =>
      chose && calculation.method === OWN_RATE_METHOD ? withOwnRateStarter(section) : chose && previous === OWN_RATE_METHOD ? withoutUntouchedOwnRateStarter(section) : section;
    const incomeSection = sections.find((section) => getCanonicalSectionKey(section.id) === "INGRESOS");
    if (!calculation.configured && (machinery || !(options.shown || incomeSectionInReport(incomeSection)))) return;
    const input = toIncomeEngineInput(calculation);
    // Without a result the blocks print what was captured and why the value is not there yet, instead of a dash in every line.
    const blocks = input.ok
      ? incomeDocumentBlocks(calculation, computeIncomeApproach(input.input, incomeEngineConfig(calculation)), undefined, { goods: valuedGoodsOf(machinery, vehicle) })
      : incomeDocumentBlocks(calculation, null, input.reason, { goods: valuedGoodsOf(machinery, vehicle) });
    updateBySection("motor-ingresos", (key, section) =>
      key === "INGRESOS" && (calculation.configured || incomeTemplateUntouched(section))
        ? own(withIncomeBlocks(section, blocks))
        : section, { baseline: !calculation.configured && incomeSection !== undefined && incomeFirstWriting(incomeSection) });
  };

  const applyMachinery = (calculation: MachineryCalculationDto) => {
    lastMachinery.current = calculation;
    if (!canEdit || calculation.locked || !calculation.applies) return;
    // The pages keep their structure, with «—», while a calculation has no result (video 9.9, 12:38: «no me oculten nada»);
    // the real estate pages of the template («V. TERRENO», «VI. RESUMEN…», video 9.12) never print in a machinery valuation.
    const costInput = calculation.configured.cost ? toMachineryCostEngineInput(calculation.cost) : null;
    const costBlocks = machineryCostBlocks(calculation.cost, costInput?.ok ? computeMachineryCost(costInput.input) : null, { vehicle, structure: true });
    const marketInput = calculation.configured.market ? toMachineryMarketEngineInput(calculation.market) : null;
    const subject = subjectWithLife(calculation.cost.item, findMachinerySubjectLife(sections));
    const marketBlocks = machineryMarketBlocks(calculation.market, subject, marketInput?.ok ? computeMachineryMarket(marketInput.input) : null, { vehicle, advertiserData, structure: true });
    updateBySection("motor-maquinaria", (key, section) =>
      key === "COSTOS"
        ? replaceGeneratedBlocks(section, isMachineryCostBlock, costBlocks, { placeholderIds: COST_TEMPLATE_BLOCK_IDS })
        : key === "MERCADO_VENTA"
          ? replaceGeneratedBlocks(section, isMachineryMarketBlock, marketBlocks, { placeholderIds: MARKET_TEMPLATE_BLOCK_IDS })
          : section, { baseline: !calculation.configured.cost && !calculation.configured.market });
    applyFactorAnnex();
  };

  // The last conclusion, to write it again when the appraiser links a concept to it again.
  const lastConclusion = useRef<ConclusionCalculationDto | null>(null);
  // What each concept of the conclusion is linked to, for its badge in the editor.
  const [conclusionSources, setConclusionSources] = useState<Record<string, string>>({});
  // And what it gives them now, to say it where one was unlinked (conclusion-mismatches.ts).
  const [conclusionCalculation, setConclusionCalculation] = useState<ConclusionCalculationDto | null>(null);
  const applyConclusion = (calculation: ConclusionCalculationDto) => {
    lastConclusion.current = calculation;
    setConclusionSources(conclusionSourceLabels(calculation));
    setConclusionCalculation(calculation);
    if (!canEdit || calculation.locked || !canConclude(calculation)) return;
    const result = concludeValue(conclusionInput(calculation), conclusionEngineConfig(calculation));
    const sectionValues = conclusionValues(calculation, result);
    const caratulaValues = caratulaConclusionValues(result);
    updateBySection("motor-conclusion", (key, section) =>
      key === "CONCLUSIONES" ? withValueChart(withConceptValues(withSummaryRowConcepts(section, calculation, appraisedGoodWording(machinery ? MACHINERY_PROPERTY_TYPE : null, essence).concludedValueLabel), sectionValues), calculation.valueChart === true)
        : key === "CARATULA" ? withConceptValues(section, caratulaValues)
          : section);
    updateSections((current) => withSharedValuesSettled(current, (section, concept) =>
      isConclusionCalculatedConcept(getCanonicalSectionKey(section.id), concept)), { groupKey: "motor-conclusion", follows: true });
    const total = String(result.value);
    if (caratula.valorTotal.replace(/[$,\s]/g, "") !== total || caratula.valorConLetra !== result.valueInWords) {
      updateCaratula({ valorTotal: total, valorConLetra: result.valueInWords }, { follows: true });
    }
  };

  const refresh = async (parts: { costs?: boolean; income?: boolean; conclusion?: boolean }) => {
    if (!valuationId) return;
    // The dictamen keeps its last blocks if a request fails; each tab reports its own errors.
    const [costs, income, conclusion] = await Promise.all([
      parts.costs ? api.costs.get(valuationId).catch(() => null) : null,
      parts.income ? api.income.get(valuationId).catch(() => null) : null,
      // With the approaches the editor leaves out now, as the conclusion's panel reads them, saved or not.
      parts.conclusion ? api.conclusion.get(valuationId, "first", REPORT_APPROACHES.filter((approach) => excludedReportApproaches(sections).has(approach))).catch(() => null) : null,
    ]);
    if (costs) applyCosts(costs);
    if (income) applyIncome(income);
    if (conclusion) applyConclusion(conclusion);
  };

  const onMarketCalculation = (calculation: MarketCalculationDto, result: MarketApproachResult | null) => {
    applyMarket(calculation, result);
    const type = calculation.settings.comparableType;
    // The server recomputed what depends on this market: costs for land for sale, income (and so the
    // conclusion) for the rents: of buildings, or of land in a land valuation (video 10.2, 20:42).
    void refresh({ costs: type === "TERRENO_VENTA", income: isRentComparableType(type), conclusion: true });
  };
  const onCostCalculation = (calculation: CostCalculationDto) => {
    applyCosts(calculation);
    void refresh({ conclusion: true });
  };
  const onIncomeCalculation = (calculation: IncomeCalculationDto) => {
    applyIncome(calculation, { shown: true });
    void refresh({ conclusion: true });
  };
  const onMachineryCalculation = (calculation: MachineryCalculationDto) => {
    applyMachinery(calculation);
    void refresh({ conclusion: true });
  };

  // The server saved again the captures whose fields read the document (live-formulas.service.ts):
  // their pages, and those of what depends on them, follow.
  const onLiveFormulas = async (owners: string[]) => {
    if (!valuationId) return;
    const types = COMPARABLE_TYPES.filter((type) => owners.includes(`MERCADO:${type}`));
    const markets = await Promise.all(types.map((type) => api.market.get(valuationId, type).catch(() => null)));
    for (const calculation of markets) {
      if (!calculation) continue;
      const input = toMarketEngineInput(calculation);
      applyMarket(calculation, input.ok ? computeMarketApproach(input.input, marketEngineConfig(calculation.settings, calculation.precision)) : null);
    }
    // The alternative methods of a market saved again, or whose comparables did: their block follows.
    const statisticalTypes = COMPARABLE_TYPES.filter((type) => owners.includes(`ESTADISTICO:${type}`) || owners.includes(`MERCADO:${type}`));
    const statistical = await Promise.all(statisticalTypes.map((type) => api.statistical.get(valuationId, type).catch(() => null)));
    for (const calculation of statistical) if (calculation) applyStatistical(calculation);
    if (machinery && owners.includes("MAQUINARIA")) {
      const calculation = await api.machinery.get(valuationId).catch(() => null);
      if (calculation) applyMachinery(calculation);
    }
    await refresh({ costs: true, income: true, conclusion: true });
  };

  // Every calculation writes its pages again with the current generators: on opening, and with «Actualizar formato».
  const syncAll = async (id: string) => {
    const markets = await Promise.all(COMPARABLE_TYPES.map((type) => api.market.get(id, type).catch(() => null)));
    for (const calculation of markets) {
      if (!calculation) continue;
      const input = toMarketEngineInput(calculation);
      applyMarket(calculation, input.ok ? computeMarketApproach(input.input, marketEngineConfig(calculation.settings, calculation.precision)) : null, false);
    }
    // Once every market is known.
    if (markets.some(Boolean)) applyFactorAnnex();
    // After the markets: a regression the market kept before moves to its own block.
    const statistical = await Promise.all(COMPARABLE_TYPES.map((type) => api.statistical.get(id, type).catch(() => null)));
    for (const calculation of statistical) if (calculation) applyStatistical(calculation);
    if (machinery) {
      const calculation = await api.machinery.get(id).catch(() => null);
      if (calculation) applyMachinery(calculation);
    }
    await refresh({ costs: true, income: true, conclusion: true });
  };
  const syncOnOpen = useEffectEvent(syncAll);

  const reapplyMachinery = useEffectEvent(() => {
    if (lastMachinery.current) applyMachinery(lastMachinery.current);
  });
  useEffect(() => {
    reapplyMachinery();
  }, [vehicle]);

  // The advertisers' data turned on or off: every market and the machinery write their pages again.
  const reapplyAdvertiserData = useEffectEvent(() => {
    for (const [type, calculation] of marketsByType.current) applyMarket(calculation, marketResults.current.get(type) ?? null, false);
    if (lastMachinery.current) applyMachinery(lastMachinery.current);
  });
  const advertiserDataShown = useRef(advertiserData);
  useEffect(() => {
    if (advertiserDataShown.current === advertiserData) return;
    advertiserDataShown.current = advertiserData;
    reapplyAdvertiserData();
  }, [advertiserData]);

  useEffect(() => {
    if (canEdit && valuationId) void syncOnOpen(valuationId);
  }, [canEdit, valuationId]);

  // A subbloque put back in a block the calculation writes: the calculation writes it again as it prints.
  const removedSubblocks = sections.reduce((total, section) => total + section.blocks.reduce((sum, block) => sum + (block.removedApartados?.length ?? 0), 0), 0);
  const removedSubblocksSeen = useRef(removedSubblocks);
  useEffect(() => {
    const restored = removedSubblocks < removedSubblocksSeen.current;
    removedSubblocksSeen.current = removedSubblocks;
    if (restored && canEdit && valuationId) void syncOnOpen(valuationId);
  }, [removedSubblocks, canEdit, valuationId]);

  // An approach turned on or off for the dictamen: once the document is saved, the server concluded
  // again without it (or with it), and the conclusion and the carátula follow.
  const excluded = excludedReportApproaches(sections);
  const exclusionKey = REPORT_APPROACHES.filter((approach) => excluded.has(approach)).join(",");
  // The annex of factors follows at once: a market turned off leaves it, one turned on comes back.
  const reapplyFactorAnnex = useEffectEvent(() => {
    if (canEdit && marketsByType.current.size) applyFactorAnnex();
  });
  useEffect(() => {
    reapplyFactorAnnex();
  }, [exclusionKey]);
  const savedExclusionKeyRef = useRef(exclusionKey);
  const refreshConclusion = useEffectEvent(() => void refresh({ conclusion: true }));
  useEffect(() => {
    if (saveStatus !== "saved") return;
    if (savedExclusionKeyRef.current === exclusionKey) return;
    savedExclusionKeyRef.current = exclusionKey;
    refreshConclusion();
  }, [exclusionKey, saveStatus]);

  // Who signs the conclusion follows the carátula's signatures (V7.1-24), unless written by hand.
  const signatureKey = JSON.stringify([caratula.firmas, sections.some((section) => section.blocks.some((block) =>
    [block, ...block.apartados].some((container) => container.concepts.some((concept) => concept.calculationKey === signatureKeyOf(EACH_SIGNATURE)))))]);
  const applySignatures = useEffectEvent(() => {
    if (!canEdit || lastConclusion.current?.locked) return;
    updateBySection("motor-firmas", (_key, section) => withSectionSigners(section, caratula.firmas));
  });

  // A concept of the conclusion unlinked or linked again: linked, it takes the calculation's value at once.
  const unlinkedKey = sections
    .filter((section) => ["CONCLUSIONES", "CARATULA"].includes(getCanonicalSectionKey(section.id)))
    .flatMap((section) => section.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]))
    .filter((concept) => concept.calculationUnlinked)
    // A value written by hand is read by its words, still linked, as it is typed.
    .map((concept) => `${concept.id}=${concept.value}`)
    .join(",");
  const reapplyConclusion = useEffectEvent(() => {
    if (lastConclusion.current) applyConclusion(lastConclusion.current);
    applySignatures();
  });
  useEffect(() => {
    reapplyConclusion();
  }, [unlinkedKey]);
  // The concluded value's box put back («Restaurar el recuadro», video 9.17, 17:40) takes its figure at once, not on reload.
  const concludedBoxKey = sections
    .filter((section) => getCanonicalSectionKey(section.id) === "CONCLUSIONES")
    .map((section) => (hasConcludedValueConcept(section) ? "1" : "0"))
    .join("");
  useEffect(() => {
    reapplyConclusion();
  }, [concludedBoxKey]);
  useEffect(() => {
    applySignatures();
  }, [signatureKey]);

  // What is valued changed: the concluded value follows it while its name is the system's (16 Dec 2026).
  const namedEssence = useRef(essence);
  const renameConcluded = useEffectEvent(() => {
    const previous = namedEssence.current;
    namedEssence.current = essence;
    if (!canEdit || !machinery || lastConclusion.current?.locked) return;
    updateBySection("motor-conclusion", (_key, section) => withMachineryConcludedSection(section, essence, [previous]));
  });
  useEffect(() => {
    renameConcluded();
  }, [essence]);

  return {
    resyncAll: () => (canEdit && valuationId ? syncAll(valuationId) : Promise.resolve()),
    onLiveFormulas: (owners: string[]) => void onLiveFormulas(owners),
    onMarketCalculation,
    onCostCalculation,
    constructionCapture: constructionCapture.context,
    /** Changes when the installations were linked on their own: the cost panel reads its approach again. */
    costsRevision: constructionCapture.linkedRevision,
    onIncomeCalculation,
    onMachineryCalculation,
    onStatisticalCalculation: applyStatistical,
    onConclusionCalculation: (calculation: ConclusionCalculationDto) => {
      // The income value follows the conclusion's rounding until one is chosen on it: its page follows too.
      const roundingChanged = lastConclusion.current !== null && lastConclusion.current?.rounding !== calculation.rounding;
      applyConclusion(calculation);
      if (roundingChanged) void refresh({ income: true });
    },
    conclusionSources,
    conclusionCalculation,
    suggestedSubjectAreas: { land: findSubjectLandArea(sections), built: findSubjectBuiltArea(sections) },
  };
}
