"use client";

import { ArrowDown, ArrowUp, FileDown, IdCard, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Fragment, useDeferredValue, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  EXTRA_FACTOR_KEY,
  MACHINERY_CHARACTERISTICS_MAX,
  MACHINERY_FACTOR_LIMIT_MESSAGE,
  MAX_MACHINERY_FACTORS,
  alignedCharacteristics,
  emptyOffer,
  machineryFactorColumns,
  machineryOfferFactor,
  machineryStatisticsOf,
  toMachineryMarketEngineInput,
  type MachineryCharacteristicDto,
  type MachineryFactorColumn,
  type MachineryLinkTable,
  type MachineryMarketDto,
  type MachineryMarketSubject,
  type MachineryFigure,
  type MachineryOfferDto,
} from "@/features/valuations/calculation/machinery-types";
import { machineryRefProblem } from "@/features/valuations/calculation/machinery-refs";
import {
  MACHINERY_HOMOLOGATION_COLUMNS,
  MACHINERY_OFFER_APARTADO_ID,
  MACHINERY_OFFER_INTRO,
  machineryCaptureRows,
  machineryCharacteristicColumn,
  machineryFactorAt,
  machineryFactorColumnId,
  machineryMarketBlocks,
  machineryMarketTableId,
  machineryStatistics,
  machineryUseLabels,
  type MachineryMarketTable,
} from "@/features/valuations/calculation/machinery-document";
import {
  MACHINERY_TABLE_FIELDS,
  isMachineryLinkedColumn,
  machineryColumnField,
  machineryFieldLabel,
  machineryLinkableFields,
  withMachineryFieldLabel,
  withMachineryLinkedColumn,
} from "@/features/valuations/calculation/machinery-market-columns";
import { MARKET_TEMPLATE_BLOCK_IDS } from "@/features/valuations/calculation/market-document";
import { offerLabelsOf, offerMarkOf, type OfferLevel, type PrintedStatistics } from "@/features/valuations/calculation/market-types";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import { CaptureSlot, SECTION_CONFIG_SLOT, useCaptureColumns, usePublishCapturePages, type CaptureInsertedRow } from "../editor/capture-host";
import { ADOPTED_VALUE_OUTSIDE_MESSAGE } from "@/features/valuations/calculation/adopted-value-check";
import { MachineryAgeFormulaConfig } from "./machinery-age-formula";
import { useConfirmDelete } from "../editor/delete-confirm";
import { ConfigHint } from "../editor/editor-config-panel";
import { CommitCell } from "./commit-cell";
import { FactorJustificationCapture } from "./factor-justification-capture";
import { MarketOfferLevel, OFFER_UNMARKED_REASON } from "./market-offer-level";
import { StatisticFormulas, statisticBoxRows } from "./statistic-box-rows";
import { extraStatisticText } from "@/features/valuations/calculation/market-statistics";
import { ADDITIONAL_AMOUNT_ROW } from "@/features/valuations/calculation/market-types";
import { CALCULATION_REDO_LABEL, CALCULATION_UNDO_LABEL, useDraftHistory } from "./use-draft-history";
import type { RoundingDigits } from "@/features/valuations/engine/config";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { collectFormulas, renumberFormulas, withFormulaTexts } from "@/features/valuations/calculation/captured-formulas";
import { ageFormulaUsesRating, computeMachineryMarket, type MachineryAgeFormula } from "@/features/valuations/engine/machinery";
import { RoundingMenu } from "./rounding-menu";
import { numbersOf, textsOf, type Texts } from "./draft-texts";
import { MachinerySearchComparables, type MachinerySearchMode } from "./machinery-ai-search";
import { subjectWithLife } from "@/features/valuations/calculation/machinery-subject-life";
import { offerFromListing } from "@/features/valuations/comparable-search/machinery-offers";
import { offerRowsKey, sameOfferRows } from "./offer-rows";
import { AddOfferMenu, MachineryOfferFicha, type OfferCardPatch, type PastedListing } from "./machinery-offer-ficha";
import { AiQuotaCounter } from "./ai-quota";
import { MachineryImportDialog } from "./machinery-import-dialog";
import { withImportedOffers } from "@/features/valuations/calculation/machinery-offer-import";
import { useAiAssist } from "@/features/ai/ai-assist-context";
import { money, useMachineryCalculation, useMachinerySave, PanelFrame, PanelStatus, RatingSelect, withRef, type PanelProps, type FormProps } from "./machinery-panel-parts";


/** The offer as it is written: every number and every figure typed over the homologation's as text. */
type OfferTexts = Omit<Texts<MachineryOfferDto>, "figures"> & { figures: Record<string, string> };
const offerTexts = ({ figures, ...row }: MachineryOfferDto): OfferTexts => ({
  ...textsOf(row), figures: Object.fromEntries(Object.entries(figures ?? {}).map(([name, value]) => [name, String(value)])),
});
function offerOf({ figures, ...row }: OfferTexts, index: number): MachineryOfferDto {
  const typed = Object.entries(figures).flatMap(([name, text]) => {
    const value = parseDecimal(text);
    return value === null ? [] : [[name, value] as const];
  });
  return { ...numbersOf(row as Texts<MachineryOfferDto>, emptyOffer(index)), ...(typed.length ? { figures: Object.fromEntries(typed) } : {}) };
}
const FIGURES: Array<{ name: MachineryFigure; of: "adjustedPrice" | "resultantFactor" | "value"; label: string }> = [
  { name: "onSite", of: "adjustedPrice", label: "Valor de oferta puesto en sitio" },
  { name: "resultant", of: "resultantFactor", label: "Factor resultante (FRe)" },
  { name: "value", of: "value", label: "V.N.R. unitario instalado" },
];

const OFFER_UNPRINTED: Record<string, string> = { [MACHINERY_OFFER_APARTADO_ID]: OFFER_UNMARKED_REASON };

type MarketDraft = {
  offerLevel: OfferLevel | null;
  offerLabels: string[] | null;
  offerMark: number | null;
  offerIntro: string | null;
  usefulLife: string;
  offers: OfferTexts[];
  characteristics: MachineryCharacteristicDto[];
  rounding: RoundingDigits;
  factorColumns: MachineryFactorColumn[] | null;
  fieldLabels: Record<string, string>;
  linkedColumns: NonNullable<MachineryMarketDto["linkedColumns"]>;
  printedStatistics: PrintedStatistics | null;
  additionalAmount: string;
  justification: string;
  showJustification: boolean;
  /** How the FEd is worked out; null, the book's Ross-Heidecke. */
  ageFormula: MachineryAgeFormula | null;
  /** «Valor homologado a utilizar» as typed; empty, the median. */
  adoptedValue: string;
  /** The subject's data typed in its column of the characteristics; empty, the cost capture's. */
  subject: MachineryMarketSubject;
};

const marketDraftOf = (market: MachineryMarketDto): MarketDraft => withFormulaTexts({
  offerLevel: market.offerLevel,
  offerLabels: market.offerLabels ?? null,
  // A capture of before keeps the level it marked.
  offerMark: offerMarkOf({ offerMark: market.offerMark ?? undefined, offerLevel: market.offerLevel, offerLabels: market.offerLabels }),
  offerIntro: market.offerIntro ?? null,
  usefulLife: market.usefulLife === null ? "" : String(market.usefulLife),
  offers: market.offers.map(offerTexts),
  characteristics: alignedCharacteristics(market.characteristics, market.offers.length),
  rounding: market.rounding,
  factorColumns: market.factorColumns ?? null,
  fieldLabels: market.fieldLabels ?? {},
  linkedColumns: market.linkedColumns ?? {},
  printedStatistics: market.printedStatistics ?? null,
  additionalAmount: market.additionalAmount ? String(market.additionalAmount) : "",
  justification: market.justification ?? "",
  showJustification: market.showJustification !== false,
  ageFormula: market.ageFormula ?? null,
  adoptedValue: market.adoptedValue === null || market.adoptedValue === undefined ? "" : String(market.adoptedValue),
  subject: market.subject ?? {},
}, market.formulas);
function marketOf(draft: MarketDraft): MachineryMarketDto {
  const numbers = numbersOf({ usefulLife: draft.usefulLife, additionalAmount: draft.additionalAmount, adoptedValue: draft.adoptedValue }, { usefulLife: null as number | null, additionalAmount: 0, adoptedValue: null as number | null });
  const market: MachineryMarketDto = {
    offerLevel: draft.offerMark === null ? null : draft.offerLevel,
    offerLabels: draft.offerLabels,
    offerMark: draft.offerMark,
    offerIntro: draft.offerIntro,
    usefulLife: numbers.usefulLife,
    offers: draft.offers.map(offerOf),
    characteristics: draft.characteristics,
    rounding: draft.rounding,
    factorColumns: draft.factorColumns,
    fieldLabels: draft.fieldLabels,
    linkedColumns: draft.linkedColumns,
    printedStatistics: draft.printedStatistics,
    additionalAmount: numbers.additionalAmount,
    justification: draft.justification.trim() || null,
    ...(draft.showJustification ? {} : { showJustification: false }),
    ageFormula: draft.ageFormula,
    adoptedValue: numbers.adoptedValue,
    ...(subjectTyped(draft.subject) ? { subject: draft.subject } : {}),
  };
  return { ...market, formulas: collectFormulas({ usefulLife: draft.usefulLife, additionalAmount: draft.additionalAmount, adoptedValue: draft.adoptedValue, offers: draft.offers }, market) };
}
/** The subject's texts typed in the characteristics, with the row each one is in. */
const SUBJECT_TEXTS: Array<{ key: "brand" | "model" | "year" | "hours"; row: (rows: ReturnType<typeof machineryCaptureRows>["characteristics"]) => string }> = [
  { key: "brand", row: (rows) => rows.brand },
  { key: "model", row: (rows) => rows.model },
  { key: "year", row: (rows) => rows.year },
  { key: "hours", row: (rows) => rows.hours },
];

/** Whether the appraiser typed any datum of the subject in the market's characteristics. */
const subjectTyped = (subject: MachineryMarketSubject) =>
  Object.values(subject).some((value) => (typeof value === "string" ? value.trim() !== "" : value !== null && value !== undefined));

/** What is saved: the offers with a reference, and the characteristics with a concept, with the values of those offers. */
const marketPayloadOf = (market: MachineryMarketDto): MachineryMarketDto => {
  const kept = withRef(market.offers);
  return {
    ...market,
    formulas: renumberFormulas(market.formulas ?? {}, "offers", kept),
    offers: kept.map((index) => market.offers[index]),
    characteristics: market.characteristics
      .filter((row) => row.label.trim())
      .map((row) => ({ ...row, values: kept.map((index) => row.values[index] ?? "") })),
  };
};

/** Moves the row at `index` one place up (-1) or down (1). */
function moved<T>(rows: T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (target < 0 || target >= rows.length) return rows;
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** The references of the book (C1, C2…) follow the order of the offers; one the appraiser named stays. */
const renumbered = (offers: OfferTexts[]) => offers.map((row, index) => (/^C\d+$/i.test(row.ref.trim()) ? { ...row, ref: `C${index + 1}` } : row));

/** A datum of an offer in its cell of the table of the dictamen: framed as a field, the appraiser's among the gray figures. */
const CAPTURE_TEXT_CELL = "border-input bg-background text-xs";
const shownNumber = (text: string, format: (value: number) => string) => {
  const value = parseDecimal(text);
  return value === null ? undefined : format(value);
};
const shownRate = (value: number) => `${(value * 100).toLocaleString("es-MX", { maximumFractionDigits: 2 })}%`;
const shownFactor = (value: number) => value.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** A new factor's key: «x» and a short id. */
const newFactorKey = () => `x${Date.now().toString(36)}`;

/**
 * Market approach of a machinery valuation, as the book's sheet «V. ENF.
 * MERCADO» and as the real estate markets since 26 Nov 2026 (every change
 * applies to every approach): everything is captured in the block of the
 * dictamen that prints it, in the book's order (offer level, summary of the
 * comparables, contact, technical characteristics, homologation, values and
 * statistics); what does not print sits right above the table it affects.
 */
export function MachineryMarketPanel(props: PanelProps) {
  const { calculation, setCalculation, loadError } = useMachineryCalculation(props.valuationId, props.readOnly, props.onCalculation);
  if (!calculation) return <PanelStatus loadError={loadError} />;
  return <MarketForm valuationId={props.valuationId} readOnly={props.readOnly || calculation.locked} calculation={calculation} onSaved={setCalculation} vehicle={props.vehicle} subjectLife={props.subjectLife} />;
}

function MarketForm({ valuationId, readOnly, calculation, onSaved, vehicle = false, subjectLife = null }: FormProps) {
  const use = machineryUseLabels({ vehicle });
  const [draft, setDraft] = useState(() => marketDraftOf(calculation.market));
  const { saving, saveError, enqueueSave } = useMachinerySave("market", valuationId, marketPayloadOf(marketOf(marketDraftOf(calculation.market))), onSaved);
  // The card open: of an offer (its place), or of a new one (null), maybe from a pasted listing.
  const [card, setCard] = useState<{ index: number | null; listing?: PastedListing | null } | null>(null);
  const confirmDelete = useConfirmDelete();
  // «Buscar comparables» open, and where it searches.
  const [searching, setSearching] = useState<MachinerySearchMode | null>(null);
  const aiEnabled = useAiAssist().enabled;

  const market = marketOf(draft);
  const input = toMachineryMarketEngineInput(market);
  const result = input.ok ? computeMachineryMarket(input.input) : null;
  const computed = new Map(result?.offers.map((row) => [row.id, row]) ?? []);

  const save = (next = market) => {
    if (!readOnly) void enqueueSave(marketPayloadOf(next));
  };
  // Undo and redo of the panel: every change of the capture, as in a real estate market.
  const history = useDraftHistory<MarketDraft>({
    apply: (target) => {
      setDraft(target);
      save(marketOf(target));
    },
    cellElement: () => null,
  });
  // The draft the latest render read: the columns' callbacks run after it.
  const latest = useRef(draft);
  useLayoutEffect(() => {
    latest.current = draft;
  });
  /** One change of the capture: shown, saved and a step of the panel's «Deshacer». */
  const change = (update: MarketDraft | ((current: MarketDraft) => MarketDraft)) => {
    const before = latest.current;
    const next = typeof update === "function" ? update(before) : update;
    if (next === before || JSON.stringify(next) === JSON.stringify(before)) return;
    history.record(before, null);
    latest.current = next;
    setDraft(next);
    save(marketOf(next));
  };
  const setOffer = (index: number, patch: Partial<OfferTexts>) =>
    change((current) => ({ ...current, offers: current.offers.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)) }));
  // A reference the save would refuse is not sent: the capture goes on saving and the cell keeps the one it had (QA, 16 Dec 2026).
  const setOfferRef = (index: number, typed: string) => {
    const problem = machineryRefProblem(typed, latest.current.offers.flatMap((row, rowIndex) => (rowIndex === index ? [] : [row.ref])));
    if (problem) {
      toast.error(problem, { id: "machinery-ref", duration: 12_000 });
      return;
    }
    setOffer(index, { ref: typed.trim() });
  };

  // The pages of the market as the capture holds them now: their tables are where it is captured (one table, 20 nov 2026).
  // Typing in a cell may wait for the heavy tables; an offer added, removed or moved may not: the row left on screen
  // after «Eliminar oferta» invited deleting another one by mistake (video 9.17, 04:11).
  const deferredDraft = useDeferredValue(draft);
  const pagesDraft = sameOfferRows(deferredDraft, draft) ? deferredDraft : draft;
  // The line of the additional amount just added to a box, until it has its amount.
  const [addingAmount, setAddingAmount] = useState(false);
  const capturePages = useMemo((): CapturePages => {
    const live = marketOf(pagesDraft);
    const liveInput = toMachineryMarketEngineInput(live);
    return {
      blocks: machineryMarketBlocks(live, subjectWithLife(calculation.cost.item, subjectLife), liveInput.ok ? computeMachineryMarket(liveInput.input) : null, { vehicle, capture: true, additionalAmount: addingAmount }),
      placeholderIds: MARKET_TEMPLATE_BLOCK_IDS,
      unprintedReason: live.offers.length ? "El dictamen lo imprime en cuanto se guarde una oferta." : "Este mercado no tiene ofertas: agrega la primera en «Datos de comparables» y el bloque entra al dictamen.",
      unprinted: pagesDraft.offerMark === null ? OFFER_UNPRINTED : undefined,
      rowsKey: offerRowsKey(pagesDraft),
    };
  }, [pagesDraft, calculation.cost.item, subjectLife, vehicle, addingAmount]);
  usePublishCapturePages(capturePages);

  const additionalAmountShown = addingAmount || (parseDecimal(draft.additionalAmount) ?? 0) !== 0;
  const statisticRows = () => statisticBoxRows({
    choice: machineryStatisticsOf(marketOf(draft)),
    rowKey: machineryStatisticRowKey,
    onChange: (printedStatistics) => change((current) => ({ ...current, printedStatistics })),
    current: () => machineryStatisticsOf(marketOf(latest.current)),
  });
  /*
   * The columns of the market's tables are the calculation's (videos 8.9 and 8.10): a factor of the homologation is
   * a column of its table (renamed, added among the factors or taken out there; the FRe multiplies them), and a
   * datum of the offer is a column whose name is the datum's everywhere: the column, the characteristics and the card.
   */
  const fieldOptions = { vehicle };
  const renameField = (key: string, label: string) =>
    change((current) => ({ ...current, fieldLabels: withMachineryFieldLabel(current.fieldLabels, key, label, fieldOptions) }));
  const toggleLinked = (table: MachineryLinkTable, key: string, on?: boolean) => change((current) => {
    const linked = current.linkedColumns[table] ?? [];
    return { ...current, linkedColumns: withMachineryLinkedColumn(current.linkedColumns, table, key, on ?? !linked.includes(key)) };
  });
  const factorsNow = () => machineryFactorColumns(latest.current);
  const factorAt = (columnId: string | null) => (columnId === null ? -1 : machineryFactorAt(factorsNow(), columnId));
  const fieldAt = (table: MachineryLinkTable, columnId: string) => machineryColumnField(latest.current, table, columnId);
  // A column added among the factors is a new factor (once, though the table tells it twice).
  const insertedFactors = useRef(new Set<string>());
  const addFactor = (after: string | null, name: string, columnId: string) => {
    if (insertedFactors.current.has(columnId)) return;
    insertedFactors.current.add(columnId);
    const factors = factorsNow();
    // Six factors with the FEd, the FRe not among them (video 8.13, 18:01); the column typed is not kept.
    if (factors.length >= MAX_MACHINERY_FACTORS) {
      toast.warning(MACHINERY_FACTOR_LIMIT_MESSAGE, { description: "La columna no se agregó: el FRe multiplica solo los factores de la homologación." });
      return;
    }
    const position = after && factorAt(after) >= 0 ? factorAt(after) + 1 : 0;
    const typed = /^(nueva )?columna( \d+)?$/i.test(name.trim()) ? "" : name.trim().slice(0, 40);
    const factor = { key: newFactorKey(), label: typed || `Factor ${factors.length + 1}` };
    change((current) => ({ ...current, factorColumns: [...factors.slice(0, position), factor, ...factors.slice(position)] }));
    toast.success(`Factor «${factor.label}» agregado a la homologación.`, { description: "Escribe el factor de cada oferta en su columna (vacío cuenta como 1); el FRe los multiplica." });
  };
  /** The FEd column taken out: it counts as 1 and an own age factor can be added as another column, with its name (video 9.11, 07:30). */
  const removeAgeFactor = () => {
    const before = latest.current;
    change((current) => ({ ...current, ageFormula: { method: "none" } }));
    toast.success("Factor de edad (FEd) quitado de la homologación.", {
      description: "Cuenta como 1. Inserta una columna entre los factores para poner el tuyo, o elige una fórmula en «Configuración de la sección» para regresarlo.",
      duration: 15000,
      action: { label: "Deshacer", onClick: () => change(before) },
    });
  };
  const removeFactor = (index: number) => {
    const factors = factorsNow();
    const factor = factors[index];
    if (!factor) return;
    change((current) => ({ ...current, factorColumns: factors.filter((_, at) => at !== index) }));
    toast.success(`Factor «${factor.label}» quitado de la homologación.`, { description: "Lo capturado se conserva: Ctrl+Z o «Deshacer en este cálculo» lo regresa." });
  };
  const resumenTable = machineryMarketTableId("resumen");
  useCaptureColumns(resumenTable, {
    handles: (columnId) => fieldAt("resumen", columnId) !== null,
    rename: (columnId, label) => {
      const field = fieldAt("resumen", columnId);
      if (field) renameField(field, label);
    },
    // The reference and the offer are what the market is made of; the rest may go.
    removable: (columnId) => !["col-1", "col-9"].includes(columnId.toLowerCase()),
    takesRemoval: (columnId) => isMachineryLinkedColumn(latest.current, "resumen", columnId),
    remove: (columnId) => {
      const field = fieldAt("resumen", columnId);
      if (field) toggleLinked("resumen", field, false);
    },
    linkable: () => machineryLinkableFields(latest.current, "resumen", fieldOptions),
    link: (key) => toggleLinked("resumen", key),
    // A row inserted in the summary is an offer (video 9.9, 11:50: he typed in rows that were not offers and nothing printed).
    takesRowInsert: () => !readOnly,
    insertRows: (inserted) => insertOfferRows(inserted),
  });
  const contactTable = machineryMarketTableId("contacto");
  useCaptureColumns(contactTable, {
    handles: (columnId) => fieldAt("contacto", columnId) !== null,
    rename: (columnId, label) => {
      const field = fieldAt("contacto", columnId);
      if (field) renameField(field, label);
    },
    removable: (columnId) => columnId.toLowerCase() !== "col-1",
    takesRemoval: (columnId) => isMachineryLinkedColumn(latest.current, "contacto", columnId),
    remove: (columnId) => {
      const field = fieldAt("contacto", columnId);
      if (field) toggleLinked("contacto", field, false);
    },
    linkable: () => machineryLinkableFields(latest.current, "contacto", fieldOptions),
    link: (key) => toggleLinked("contacto", key),
  });
  const homologationTable = machineryMarketTableId("homologacion");
  const withAge = draft.ageFormula?.method !== "none";
  const ratingShown = ageFormulaUsesRating(draft.ageFormula);
  const columns = MACHINERY_HOMOLOGATION_COLUMNS;
  useCaptureColumns(homologationTable, {
    handles: (columnId) => factorAt(columnId) >= 0 || fieldAt("homologacion", columnId) !== null,
    rename: (columnId, label) => {
      const index = factorAt(columnId);
      if (index >= 0) {
        const factors = factorsNow();
        change((current) => ({ ...current, factorColumns: factors.map((item, at) => (at === index ? { ...item, label: label.trim().slice(0, 40) || item.label } : item)) }));
        return;
      }
      const field = fieldAt("homologacion", columnId);
      if (field) renameField(field, label);
    },
    // The offer, what puts it on site, the FRe and the value are the homologation; the rest may go, the FEd too (video 9.11, 07:30).
    removable: (columnId) => factorAt(columnId) >= 0 || [columns.fees, columns.installation, columns.expenses, columns.age].includes(columnId.toLowerCase() as never)
      || isMachineryLinkedColumn(latest.current, "homologacion", columnId),
    takesRemoval: (columnId) => factorAt(columnId) >= 0 || columnId.toLowerCase() === columns.age || isMachineryLinkedColumn(latest.current, "homologacion", columnId),
    remove: (columnId) => {
      if (columnId.toLowerCase() === columns.age) {
        removeAgeFactor();
        return;
      }
      const index = factorAt(columnId);
      if (index >= 0) {
        removeFactor(index);
        return;
      }
      const field = fieldAt("homologacion", columnId);
      if (field) toggleLinked("homologacion", field, false);
    },
    // Without the FEd the factors start after the offer put on site.
    takesInsert: (after) => after !== null && (after.toLowerCase() === (withAge ? columns.age : columns.onSite) || factorAt(after) >= 0),
    insert: (after, name, columnId) => addFactor(after, name, columnId),
    // The statistics and the additional amount are rows of its boxes (video 9.2, 33:05).
    boxRowOptions: () => [
      ...(additionalAmountShown ? [] : [{
        key: "adicional",
        label: "Monto adicional a considerar",
        group: "Del cálculo",
        run: () => {
          setAddingAmount(true);
          return ADDITIONAL_AMOUNT_ROW;
        },
      }]),
      ...statisticRows().boxRowOptions(),
    ],
    boxRowRemove: (rowKey) => {
      if (rowKey !== ADDITIONAL_AMOUNT_ROW) return statisticRows().boxRowRemove(rowKey);
      const { additionalAmount } = latest.current;
      setAddingAmount(false);
      change((current) => ({ ...current, additionalAmount: "" }));
      return {
        message: "El monto adicional ya no entra al cálculo.",
        undo: () => {
          setAddingAmount(true);
          change((current) => ({ ...current, additionalAmount }));
        },
      };
    },
    linkable: () => machineryLinkableFields(latest.current, "homologacion", fieldOptions),
    link: (key) => toggleLinked("homologacion", key),
  });

  const rows = machineryCaptureRows(market);
  const tableId = machineryMarketTableId;
  const costSubject = subjectWithLife(calculation.cost.item, subjectLife);
  const setSubject = (patch: MachineryMarketSubject) => change((current) => ({ ...current, subject: { ...current.subject, ...patch } }));
  const factors = machineryFactorColumns(market);
  const choice = machineryStatisticsOf(market);
  const stats = machineryStatistics(market, result);
  const homologatedValues = result?.offers.map((row) => row.value) ?? [];
  const label = (key: string) => machineryFieldLabel(market, key, fieldOptions);

  /** A new offer at `at` (the end by default), with its data; the references C1, C2… follow the order, its values of the characteristics are empty. */
  const addOffer = (at?: number, patch: Partial<OfferTexts> = {}) => change((current) => {
    const place = Math.min(Math.max(at ?? current.offers.length, 0), current.offers.length);
    const offer = { ...offerTexts(emptyOffer(place)), ...patch };
    return {
      ...current,
      offers: renumbered([...current.offers.slice(0, place), offer, ...current.offers.slice(place)]),
      characteristics: current.characteristics.map((row) => ({ ...row, values: [...row.values.slice(0, place), "", ...row.values.slice(place)] })),
    };
  });
  // React may run the edit of the table twice; the rows are added once.
  const lastInsertedRows = useRef("");
  /** Rows «Insertar fila» put in the summary: offers in their place, with what was typed in them. */
  const insertOfferRows = (inserted: CaptureInsertedRow[]) => {
    const key = JSON.stringify(inserted.map(({ after, cells }) => [after, cells]));
    if (!inserted.length || key === lastInsertedRows.current) return;
    lastInsertedRows.current = key;
    window.setTimeout(() => { lastInsertedRows.current = ""; }, 0);
    const table = capturePages.blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables))
      .find((item) => item.id.toLowerCase() === resumenTable.toLowerCase()) as unknown as { columns: { id: string }[] } | undefined;
    const columnIds = table?.columns.map((column) => column.id) ?? [];
    for (const row of inserted) {
      // After the row of an offer; first, or last (after a row that is not an offer's too).
      const rowIds = machineryCaptureRows(marketOf(latest.current)).resumen.map((id) => id.toLowerCase());
      const after = row.after === null ? -1 : rowIds.indexOf(row.after.toLowerCase());
      const at = row.after === null && !row.last ? 0 : !row.last && after >= 0 ? after + 1 : latest.current.offers.length;
      const patch = Object.fromEntries(columnIds.flatMap((columnId, place) => {
        const field = machineryColumnField(latest.current, "resumen", columnId);
        const text = (row.cells[place] ?? "").trim();
        return field && field !== "folio" && text ? [[field, text]] : [];
      })) as Partial<OfferTexts>;
      addOffer(at, patch);
    }
    const added = inserted.length;
    toast.success(added === 1 ? "La fila nueva es una oferta del mercado." : `Las ${added} filas nuevas son ofertas del mercado.`, {
      description: "Captura sus datos en las tablas o en su ficha («Ver ficha»): entran al cálculo y al dictamen.",
    });
  };
  /** The offers of «Importar Excel» written in the tables: after the market's, or in their place once confirmed; «Deshacer» puts it back. */
  const importOffers = (offers: MachineryOfferDto[], mode: "append" | "replace") => {
    const apply = () => {
      const before = latest.current;
      change((current) => ({ ...current, ...withImportedOffers(current, offers.map(offerTexts), mode) }));
      toast.success(`${offers.length} oferta${offers.length === 1 ? "" : "s"} importada${offers.length === 1 ? "" : "s"} desde Excel.`, {
        description: mode === "replace" ? "Reemplazaron las del mercado. Captura en las tablas lo que falte." : "Quedaron al final del resumen. Captura en las tablas lo que falte.",
        duration: 15000,
        action: { label: "Deshacer", onClick: () => change(before) },
      });
    };
    if (mode === "append" || !latest.current.offers.length) {
      apply();
      return;
    }
    const count = latest.current.offers.length;
    confirmDelete({
      title: count === 1 ? "¿Reemplazar la oferta del mercado?" : `¿Reemplazar las ${count} ofertas del mercado?`,
      description: "Se quitan con sus factores, su contacto y sus características, y quedan las del archivo. Puedes regresarlas con «Deshacer» en el aviso o con Ctrl+Z en el cálculo.",
      confirmLabel: "Reemplazar ofertas",
      onConfirm: apply,
    });
  };
  /** What the card saved writes in its offer, or the new offer it makes. */
  const saveCard = (index: number | null, patch: OfferCardPatch) => {
    if (index === null) {
      addOffer(undefined, patch);
      return;
    }
    setOffer(index, patch);
  };
  const moveOffer = (index: number, by: -1 | 1) => change((current) => ({
    ...current,
    offers: renumbered(moved(current.offers, index, by)),
    // Each value goes with its offer.
    characteristics: current.characteristics.map((row) => ({ ...row, values: moved(current.offers.map((_, at) => row.values[at] ?? ""), index, by) })),
  }));
  const removeOffer = (index: number) => {
    const before = latest.current;
    const offer = before.offers[index];
    change((current) => ({
      ...current,
      offers: renumbered(current.offers.filter((_, rowIndex) => rowIndex !== index)),
      // Its values leave with the offer.
      characteristics: current.characteristics.map((row) => ({ ...row, values: row.values.filter((_, valueIndex) => valueIndex !== index) })),
    }));
    toast.success(`Oferta ${offer?.ref ?? ""} eliminada.`, {
      description: "Deshacer (o Ctrl+Z en el cálculo) la regresa a su lugar con sus factores.",
      duration: 15000,
      action: { label: "Deshacer", onClick: () => change(before) },
    });
  };
  const setCharacteristics = (update: (rows: MachineryCharacteristicDto[]) => MachineryCharacteristicDto[]) =>
    change((current) => ({ ...current, characteristics: update(current.characteristics) }));
  const editCharacteristic = (index: number, patch: Partial<MachineryCharacteristicDto>) =>
    setCharacteristics((list) => list.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  const offerField = (index: number, table: MachineryMarketTable, column: string, key: keyof OfferTexts & string, options: { numeric?: boolean; display?: (value: number) => string; placeholder?: string } = {}) => {
    const row = draft.offers[index];
    const rowId = (table === "resumen" ? rows.resumen : table === "contacto" ? rows.contacto : rows.homologacion)[index];
    const text = String(row[key] ?? "");
    return (
      <CaptureSlot key={`${table}:${column}`} at={{ table: tableId(table), row: rowId, column }}>
        <CommitCell
          ariaLabel={`${key === "ref" ? "Referencia" : label(key)}, oferta ${row.ref || index + 1}`}
          className={cn(CAPTURE_TEXT_CELL, options.numeric && "text-right")}
          disabled={readOnly}
          numeric={options.numeric}
          noFill={key === "ref"}
          value={text}
          display={options.numeric && options.display ? shownNumber(text, options.display) : undefined}
          placeholder={options.placeholder}
          onCommit={(typed) => (key === "ref" ? setOfferRef(index, typed) : setOffer(index, { [key]: options.numeric ? typed : typed.trim() } as Partial<OfferTexts>))}
        />
      </CaptureSlot>
    );
  };
  const summaryKeys = ["description", "brand", "model", "year", "hours", "attachments", "date"] as const;
  const contactKeys = ["contact", "company", "phone", "email", "link", "location", "notes"] as const;

  return (
    <PanelFrame
      titleId="machinery-market-title"
      inBlock
      title="Cálculo del enfoque de mercado de maquinaria y equipo"
      saving={saving}
      saveError={saveError}
      locked={calculation.locked}
      // What the capture holds now: a cell that commits as it is left changed it in this same event, after this render
      // (a «Monto adicional» or a «Valor homologado a utilizar» left with Tab went back to the value before it).
      onBlur={() => save(marketOf(latest.current))}
      onKeyDown={(event) => history.onKeyDown(event, latest.current)}
      actions={!readOnly ? (
        <span className="ml-auto inline-flex flex-wrap items-center gap-1" role="group" aria-label="Deshacer y rehacer del cálculo">
          <ConfigHint label="Cómo se captura este enfoque">
            <span data-machinery-strip-note="">
              Todo se captura abajo, en el bloque del enfoque de mercado y en el orden de tu formato: nivel de oferta, resumen de comparables, información de contacto,
              características técnicas, cálculo del V.N.R. homologado y valores. Las celdas en blanco son tuyas y las grises las calcula el sistema.
            </span>
          </ConfigHint>
          <Button type="button" size="sm" variant="ghost" disabled={!history.canUndo} title="Deshacer el último cambio del cálculo (Ctrl+Z)" onClick={() => history.undo(latest.current)}>
            <Undo2 data-icon="inline-start" /> {CALCULATION_UNDO_LABEL}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!history.canRedo} title="Rehacer (Ctrl+Y)" onClick={() => history.redo(latest.current)}>
            <Redo2 data-icon="inline-start" /> {CALCULATION_REDO_LABEL}
          </Button>
        </span>
      ) : null}
    >
      {/* Over the offer level of the page: the options and the one observed (the grid of the dictamen is not edited). */}
      <CaptureSlot at={{ table: tableId("oferta"), part: "before" }} fallback>
        <MarketOfferLevel
          labels={offerLabelsOf({ offerLabels: draft.offerLabels })}
          mark={draft.offerMark}
          intro={draft.offerIntro}
          defaultIntro={MACHINERY_OFFER_INTRO}
          readOnly={readOnly}
          onChange={(offer) => change((current) => ({ ...current, offerLabels: offer.offerLabels ?? null, offerMark: offer.offerMark ?? null, offerIntro: offer.offerIntro ?? null, offerLevel: null }))}
        />
      </CaptureSlot>

      {/* Over the summary of the comparables: adding them, by hand or with the AI search. */}
      <CaptureSlot at={{ table: resumenTable, part: "before" }} fallback>
        <div className="flex flex-wrap items-center gap-2" data-machinery-offers-bar="">
          {!readOnly ? (
            <>
              {/* «Buscar comparables» as in the markets of real estate (video 9.17, 04:23): the firm's base, or the AI search
                  (audio of 26 nov 2026), for sale and for rent; what is chosen comes in as offers. */}
              <MachinerySearchComparables
                valuationId={valuationId}
                readOnly={readOnly}
                vehicle={vehicle}
                open={searching !== null}
                mode={searching ?? "base"}
                onOpenChange={(open) => setSearching(open ? searching ?? "base" : null)}
                onModeChange={setSearching}
                inMarket={new Set(draft.offers.flatMap((offer) => (offer.comparableId?.trim() ? [offer.comparableId.trim()] : [])))}
                onBaseOffers={(patches) => { for (const patch of patches) addOffer(undefined, patch); }}
                onOffers={(chosen) => {
                  change((current) => {
                    // Each with the id of its card in the base, for «Ver ficha» (the mapping of the listing is the search's).
                    const offers = [...current.offers, ...chosen.map((choice, index) => ({
                      ...offerTexts(offerFromListing(choice.candidate, choice.item.folio, current.offers.length + index)),
                      comparableId: choice.item.comparableId,
                    }))];
                    return { ...current, offers, characteristics: current.characteristics.map((row) => ({ ...row, values: offers.map((_, at) => row.values[at] ?? "") })) };
                  });
                  toast.success(`${chosen.length} oferta${chosen.length === 1 ? "" : "s"} agregada${chosen.length === 1 ? "" : "s"}; sus fichas quedan en la base del despacho. Captura edad, V.U.T. y calificación.`);
                }}
              />
            </>
          ) : null}
          {/* 16 Dec 2026: the offers from Excel, the template or an exported file, as the real estate markets import theirs. */}
          {!readOnly ? <MachineryImportDialog valuationId={valuationId} offerCount={draft.offers.length} onImport={importOffers} /> : null}
          {/* V8.13 (05:31): the same functions as the real estate markets; the export appears once there are offers, as theirs. */}
          {draft.offers.length ? (
            <a className={cn(buttonVariants({ variant: "ghost", size: "sm" }))} href={`/api/avaluos/${valuationId}/maquinaria/exportar`} download data-machinery-export="">
              <FileDown data-icon="inline-start" /> Exportar Excel
            </a>
          ) : null}
          {!draft.offers.length ? (
            <p className="text-sm text-muted-foreground">Sin ofertas todavía: agrégalas con «Agregar oferta», al pie del resumen de comparables, o con «Buscar comparables» (en la base del despacho o con IA).</p>
          ) : null}
        </div>
      </CaptureSlot>
      {/* Under the summary, where the offers are (video 9.9, 11:50): adding one opens its card, as a comparable of real estate. */}
      {!readOnly ? (
        <CaptureSlot at={{ table: resumenTable, part: "footer" }} fallback>
          <span className="inline-flex flex-wrap items-center gap-2" data-machinery-add-offer="">
            <AddOfferMenu
              valuationId={valuationId}
              onCard={() => setCard({ index: null })}
              onListing={(listing) => setCard({ index: null, listing })}
              onRow={() => addOffer()}
              onSearch={() => setSearching("base")}
            />
            {/* AI annex 1.1, point 3: the comparables with AI of the valuation, «n de 25». */}
            {aiEnabled ? <AiQuotaCounter valuationId={valuationId} /> : null}
          </span>
        </CaptureSlot>
      ) : null}

      {/* Each offer in its rows of the tables of the dictamen: what it is, its contact and what homologates it are typed there. */}
      {draft.offers.map((row, index) => (
        <Fragment key={index}>
          {offerField(index, "resumen", "col-1", "ref")}
          {summaryKeys.map((key) => offerField(index, "resumen", MACHINERY_TABLE_FIELDS.resumen.find((column) => column.field === key)!.id, key))}
          {offerField(index, "resumen", "col-9", "price", { numeric: true, display: money })}
          <CaptureSlot at={{ table: resumenTable, row: rows.resumen[index] }}>
            <OfferRowActions
              reference={row.ref || String(index + 1)}
              first={index === 0}
              last={index === draft.offers.length - 1}
              readOnly={readOnly}
              onMove={(by) => moveOffer(index, by)}
              onOpen={() => setCard({ index })}
              onDelete={() => confirmDelete({
                title: `¿Eliminar la oferta ${row.ref || index + 1}?`,
                description: "Se quita del mercado con sus factores, su contacto y sus características. Puedes regresarla con «Deshacer» en el aviso o con Ctrl+Z en el cálculo.",
                confirmLabel: "Eliminar oferta",
                onConfirm: () => removeOffer(index),
              })}
            />
          </CaptureSlot>
          {contactKeys.map((key) => offerField(index, "contacto", MACHINERY_TABLE_FIELDS.contacto.find((column) => column.field === key)!.id, key))}
          {/* Edad and V.U.T. of each offer, in their rows of the technical characteristics, as the book (G72:AK73). */}
          <CaptureSlot at={{ table: tableId("caracteristicas"), row: rows.characteristics.age, column: machineryCharacteristicColumn.offer(index) }}>
            <CommitCell ariaLabel={`Edad, oferta ${row.ref || index + 1}`} className={cn(CAPTURE_TEXT_CELL, "text-right")} numeric disabled={readOnly} value={row.age} onCommit={(age) => setOffer(index, { age })} />
          </CaptureSlot>
          <CaptureSlot at={{ table: tableId("caracteristicas"), row: rows.characteristics.usefulLife, column: machineryCharacteristicColumn.offer(index) }}>
            <CommitCell
              ariaLabel={`V.U.T., oferta ${row.ref || index + 1}`}
              className={cn(CAPTURE_TEXT_CELL, "text-right")}
              numeric
              disabled={readOnly}
              value={row.usefulLife}
              placeholder={draft.usefulLife || undefined}
              title="Vacía, la vida útil total de las ofertas (arriba de esta tabla)"
              onCommit={(usefulLife) => setOffer(index, { usefulLife })}
            />
          </CaptureSlot>
          {offerField(index, "homologacion", columns.fees, "fees", { numeric: true, display: shownRate })}
          {offerField(index, "homologacion", columns.installation, "installation", { numeric: true, display: shownRate })}
          {/* The conservation rating gives the age factor (Ross-Heidecke, or an own formula with Fcal): chosen under its FEd. */}
          {withAge ? (
            <CaptureSlot at={{ table: homologationTable, row: rows.homologacion[index], column: columns.age }}>
              <span className="grid w-full gap-0.5">
                <span className="px-1 text-right text-xs tabular-nums text-muted-foreground italic">{computed.get(row.ref) ? shownFactor(computed.get(row.ref)!.ageFactor) : "—"}</span>
                {ratingShown ? (
                  <RatingSelect compact label={`Calificación de conservación, oferta ${row.ref || index + 1}`} value={row.rating} onChange={(rating) => setOffer(index, { rating })} />
                ) : null}
              </span>
            </CaptureSlot>
          ) : null}
          {/* What the homologation gives, with its formula, open to be written over (video 9.3, 25:08). */}
          {computed.get(row.ref) ? FIGURES.map((item) => {
            const given = computed.get(row.ref)![item.of];
            return (
              <CaptureSlot key={item.name} at={{ table: homologationTable, row: rows.homologacion[index], column: columns[item.name] }}>
                <CommitCell
                  ariaLabel={`${item.label}, oferta ${row.ref || index + 1}`}
                  className={cn(CAPTURE_TEXT_CELL, "text-right", row.figures[item.name] && "text-blue-700 dark:text-blue-300")}
                  numeric
                  pending
                  formulaKey={`maquinaria:${index}:${item.name}`}
                  disabled={readOnly}
                  noFill="computed"
                  value={row.figures[item.name] ?? ""}
                  display={item.name === "resultant" ? shownFactor(given) : money(given)}
                  title={row.figures[item.name] ? "Escrita por ti; vacíala para volver a la de la homologación." : "La calcula la homologación. Escribe un valor o una fórmula para sustituirla."}
                  onCommit={(typed) => {
                    const { [item.name]: _before, ...others } = row.figures;
                    setOffer(index, { figures: typed.trim() ? { ...others, [item.name]: typed } : others });
                  }}
                />
              </CaptureSlot>
            );
          }) : null}
          {factors.map((factor) => (
            <CaptureSlot key={factor.key} at={{ table: homologationTable, row: rows.homologacion[index], column: machineryFactorColumnId(factor.key) }}>
              <CommitCell
                ariaLabel={`${factor.label}, oferta ${row.ref || index + 1}`}
                className={CAPTURE_TEXT_CELL}
                numeric
                disabled={readOnly}
                value={isExtraFactor(factor.key) ? (row.extraFactors[factor.key] === undefined ? "" : String(row.extraFactors[factor.key])) : String(row[factor.key as keyof OfferTexts] ?? "")}
                display={shownFactor(machineryOfferFactor(offerOf(row, index), factor.key))}
                onCommit={(typed) => {
                  if (!isExtraFactor(factor.key)) {
                    setOffer(index, { [factor.key]: typed } as Partial<OfferTexts>);
                    return;
                  }
                  const value = parseDecimal(typed);
                  const { [factor.key]: _previous, ...others } = row.extraFactors;
                  setOffer(index, { extraFactors: value === null ? others : { ...others, [factor.key]: value } });
                }}
              />
            </CaptureSlot>
          ))}
        </Fragment>
      ))}

      {/*
        The subject's column (video 9.11, 00:00: «no me deja»): Marca, Modelo, Año, the use, Edad and V.U.T. are typed in
        their cells; empty, each shows the cost capture's (or the lives of «Datos») in gray, and V.U.R. follows them.
      */}
      {SUBJECT_TEXTS.map(({ key, row: rowOf }) => {
        const name = key === "hours" ? use.characteristic : label(key);
        const given = costSubject[key];
        return (
          <CaptureSlot key={key} at={{ table: tableId("caracteristicas"), row: rowOf(rows.characteristics), column: machineryCharacteristicColumn.subject }}>
            <CommitCell
              ariaLabel={`Sujeto: ${name}`}
              className={CAPTURE_TEXT_CELL}
              disabled={readOnly}
              value={draft.subject[key] ?? ""}
              placeholder={given || undefined}
              title={given ? `Vacía, la de Enf. Costos (${given}); escribe otra para este mercado.` : "Escribe el dato del sujeto."}
              onCommit={(text) => setSubject({ [key]: text.slice(0, key === "year" ? 20 : 120) })}
            />
          </CaptureSlot>
        );
      })}
      {(["age", "usefulLife"] as const).map((key) => {
        const given = costSubject[key];
        return (
          <CaptureSlot key={key} at={{ table: tableId("caracteristicas"), row: rows.characteristics[key], column: machineryCharacteristicColumn.subject }}>
            <CommitCell
              ariaLabel={key === "age" ? "Edad, sujeto" : "V.U.T., sujeto"}
              className={cn(CAPTURE_TEXT_CELL, "text-right")}
              numeric
              disabled={readOnly}
              value={draft.subject[key] === null || draft.subject[key] === undefined ? "" : String(draft.subject[key])}
              placeholder={given === null ? undefined : String(given)}
              title={given === null ? "Escribe los años del sujeto: la V.U.R. se calcula con la edad y la V.U.T." : `Vacía, la de Enf. Costos o Datos (${given}); escribe otra para este mercado.`}
              onCommit={(text) => setSubject({ [key]: parseDecimal(text) })}
            />
          </CaptureSlot>
        );
      })}

      {/* Over the technical characteristics: the useful life of the offers that do not carry their own. */}
      <CaptureSlot at={{ table: tableId("caracteristicas"), part: "before" }} fallback>
        <fieldset disabled={readOnly} className="grid gap-2 sm:grid-cols-[minmax(0,16rem)_1fr] sm:items-end" data-machinery-characteristics-bar="">
          <Field>
            <FieldLabel className="text-xs">Vida útil total de las ofertas, V.U.T. (años)</FieldLabel>
            <CommitCell
              ariaLabel="Vida útil total de las ofertas, V.U.T. (años)"
              className="border-input"
              numeric
              disabled={readOnly}
              value={draft.usefulLife}
              onCommit={(usefulLife) => change((current) => ({ ...current, usefulLife }))}
            />
          </Field>
          <p className="pb-1 text-xs text-muted-foreground">
            La de cada oferta que no lleve la suya en su renglón V.U.T. Los renglones propios ({vehicle ? "Color, Motor, Puertas, Llanta repuesto" : "Cabina, Kilómetros, Procedencia, Nivel de demanda"}…) son descriptivos:
            no entran al cálculo. {use.characteristic}, Marca, Modelo, Año y Ubicación vienen del resumen y de la información de contacto.
          </p>
        </fieldset>
      </CaptureSlot>
      {draft.characteristics.map((row, index) => {
        const rowId = rows.characteristics.free[index];
        const name = row.label.trim() || `característica ${index + 1}`;
        const at = (column: string) => ({ table: tableId("caracteristicas"), row: rowId, column });
        return (
          <Fragment key={index}>
            <CaptureSlot at={at(machineryCharacteristicColumn.label)}>
              <CommitCell ariaLabel="Concepto" className={CAPTURE_TEXT_CELL} disabled={readOnly} noFill value={row.label} placeholder="Cabina, Kilómetros…" onCommit={(text) => editCharacteristic(index, { label: text.slice(0, 80) })} />
            </CaptureSlot>
            <CaptureSlot at={at(machineryCharacteristicColumn.subject)}>
              <CommitCell ariaLabel={`Sujeto: ${name}`} className={CAPTURE_TEXT_CELL} disabled={readOnly} value={row.subject} onCommit={(text) => editCharacteristic(index, { subject: text.slice(0, 200) })} />
            </CaptureSlot>
            {draft.offers.map((offer, offerIndex) => (
              <CaptureSlot key={offerIndex} at={at(machineryCharacteristicColumn.offer(offerIndex))}>
                <CommitCell
                  ariaLabel={`Comparable ${offer.ref || offerIndex + 1}: ${name}`}
                  className={CAPTURE_TEXT_CELL}
                  disabled={readOnly}
                  value={row.values[offerIndex] ?? ""}
                  onCommit={(text) => editCharacteristic(index, { values: draft.offers.map((_, at) => (at === offerIndex ? text.slice(0, 200) : row.values[at] ?? "")) })}
                />
              </CaptureSlot>
            ))}
            {!readOnly ? (
              <CaptureSlot at={{ table: tableId("caracteristicas"), row: rowId }}>
                <span className="flex items-center gap-0.5">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Subir ${name}`} disabled={index === 0} onClick={() => setCharacteristics((list) => moved(list, index, -1))}><ArrowUp /></Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bajar ${name}`} disabled={index === draft.characteristics.length - 1} onClick={() => setCharacteristics((list) => moved(list, index, 1))}><ArrowDown /></Button>
                  <Button type="button" size="icon-sm" variant="ghost" className="text-destructive" aria-label={`Quitar ${name}`} onClick={() => setCharacteristics((list) => list.filter((_, at) => at !== index))}><Trash2 /></Button>
                </span>
              </CaptureSlot>
            ) : null}
          </Fragment>
        );
      })}
      {!readOnly && draft.characteristics.length < MACHINERY_CHARACTERISTICS_MAX ? (
        <CaptureSlot at={{ table: tableId("caracteristicas"), part: "footer" }}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-fit"
            onClick={() => setCharacteristics((list) => [...list, { label: "", subject: "", values: draft.offers.map(() => "") }])}
          >
            <Plus data-icon="inline-start" /> Agregar característica
          </Button>
        </CaptureSlot>
      ) : null}

      {/* Over the homologation: what its factors are (no «Homologar», no chips: the factors are its columns). */}
      <CaptureSlot at={{ table: homologationTable, part: "before" }} fallback>
        <p className="text-xs text-muted-foreground" data-homologation-in-table="">
          Gastos como fracción de la oferta (0.03 = 3 %). Bajo FEd eliges la calificación de conservación de cada oferta; si su edad alcanza la V.U.T., se calcula con edad + 1.
          Los factores son las columnas bajo «Factores de Homologación»: escribe sobre un encabezado para renombrarlo, inserta una columna entre ellos para agregar un
          factor o elimínala para quitarlo. El FRe es el producto de FEd y los factores.
        </p>
      </CaptureSlot>

      {/* How the FEd is worked out, in «Configuración de la sección»: it does not print there, only its note under the homologation. */}
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "before" }} fallback>
        <MachineryAgeFormulaConfig
          id="machinery-market-age-formula"
          value={draft.ageFormula}
          readOnly={readOnly}
          allowNone
          onChange={(ageFormula) => change((current) => ({ ...current, ageFormula: ageFormula.method === "rossHeidecke" ? null : ageFormula }))}
        />
      </CaptureSlot>

      {/* «Valor homologado a utilizar», typed in its row of the box, as a real estate market's (video 9.12, 01:01); empty, the median. */}
      <CaptureSlot at={{ table: homologationTable, box: "valor.adoptado" }}>
        <span className="grid justify-items-end gap-0.5" data-machinery-adopted="">
          <CommitCell
            ariaLabel="Valor homologado a utilizar ($)"
            className={cn(
              "h-8 w-36 min-w-32 border-2 border-highlight-strong bg-highlight/15 text-right font-semibold tabular-nums",
              result?.adoptedOutsideLimits && "border-destructive",
            )}
            numeric
            disabled={readOnly}
            value={draft.adoptedValue}
            display={shownNumber(draft.adoptedValue, money)}
            placeholder={result ? `Mediana: ${money(result.median)}` : "Mediana"}
            title="El valor con el que concluyes este mercado: el único que escribes entre los que calcula el sistema. Vacío, la mediana homologada."
            onCommit={(adoptedValue) => change((current) => ({ ...current, adoptedValue }))}
          />
          {result?.adoptedOutsideLimits ? (
            <span role="alert" className="max-w-64 text-right text-xs font-medium text-destructive" data-adopted-outside="">{ADOPTED_VALUE_OUTSIDE_MESSAGE}</span>
          ) : null}
        </span>
      </CaptureSlot>

      {/* In the boxes of the homologation: the value with its rounding, the statistics and the additional amount (video 9.2, 33:05). */}
      <CaptureSlot at={{ table: homologationTable, box: "valor.valor" }}>
        {result ? (
          <RoundingMenu label="valor de mercado" value={draft.rounding} readOnly={readOnly} onChange={(rounding) => change((current) => ({ ...current, rounding }))}>
            <span className="rounded-sm bg-muted/70 px-1.5 py-1 text-right font-semibold tabular-nums" data-market-value="">{money(result.value)}</span>
          </RoundingMenu>
        ) : null}
      </CaptureSlot>
      <StatisticFormulas
        choice={choice}
        table={homologationTable}
        rowKey={machineryStatisticRowKey}
        text={(key) => {
          const extra = choice.extra?.find((item) => item.id === key);
          return (extra && stats ? extraStatisticText(extra, stats, homologatedValues) : null) ?? "—";
        }}
        readOnly={readOnly}
        onChange={(printedStatistics) => change((current) => ({ ...current, printedStatistics }))}
      />
      <CaptureSlot at={{ table: homologationTable, box: ADDITIONAL_AMOUNT_ROW }}>
        <span data-additional-amount="">
          <CommitCell
            ariaLabel="Monto adicional a considerar ($)"
            className="w-32 border-input bg-background"
            numeric
            disabled={readOnly}
            value={draft.additionalAmount}
            display={shownNumber(draft.additionalAmount, money)}
            placeholder="0"
            title="Se suma a la mediana redondeada y se imprime sobre el valor comparativo de mercado cuando no es cero."
            onCommit={(additionalAmount) => change((current) => ({ ...current, additionalAmount }))}
          />
        </span>
      </CaptureSlot>
      {!result && !input.ok ? (
        <CaptureSlot at={{ table: homologationTable, part: "after" }} fallback>
          <p className="text-sm text-muted-foreground" data-machinery-values="">{input.reason}</p>
        </CaptureSlot>
      ) : null}

      {/* Right under the homologation table and its notes, before its values: where the dictamen prints it (video 8.13, 02:02). */}
      <CaptureSlot at={{ table: homologationTable, part: "notes" }} fallback>
        <FactorJustificationCapture
          memoryKey={`${valuationId}:MAQUINARIA`}
          readOnly={readOnly}
          filled={Boolean(draft.justification.trim())}
          shown={draft.showJustification}
          // The same box as in the real estate markets (video 9.10, 05:30): one control, everywhere.
          onShownChange={(showJustification) => change((current) => ({ ...current, showJustification }))}
        >
          <fieldset disabled={readOnly} className="grid gap-1">
            <FieldLabel htmlFor="machinery-market-justification" className="sr-only">Justificación de los factores utilizados</FieldLabel>
            <JustificationField
              key={draft.justification}
              id="machinery-market-justification"
              value={draft.justification}
              onCommit={(justification) => change((current) => ({ ...current, justification }))}
            />
          </fieldset>
        </FactorJustificationCapture>
      </CaptureSlot>

      {card && (card.index === null || draft.offers[card.index]) ? (
        <MachineryOfferFicha
          key={card.index ?? "nueva"}
          valuationId={valuationId}
          offer={card.index === null ? null : draft.offers[card.index]}
          vehicle={vehicle}
          readOnly={readOnly}
          listing={card.listing}
          fieldLabel={(key) => label(key)}
          onRename={renameField}
          onSaved={(patch) => saveCard(card.index, patch)}
          onClose={() => setCard(null)}
        />
      ) : null}
    </PanelFrame>
  );
}

/** The row of the boxes of the homologation that prints a statistic. */
const machineryStatisticRowKey = (key: string) => `valores.${key}`;

const isExtraFactor = (key: string) => EXTRA_FACTOR_KEY.test(key);

/** A text sent when the appraiser leaves it. */
function JustificationField(props: { id: string; value: string; onCommit: (text: string) => void }) {
  const [value, setValue] = useState(props.value);
  return (
    <Textarea
      id={props.id}
      rows={2}
      className="bg-background"
      maxLength={2000}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => {
        if (value.trim() !== props.value.trim()) props.onCommit(value.trim());
      }}
    />
  );
}

/** What an offer's row of the summary does, at its end: move it, open its card, delete it. */
function OfferRowActions(props: { reference: string; first: boolean; last: boolean; readOnly: boolean; onMove: (by: -1 | 1) => void; onOpen: () => void; onDelete: () => void }) {
  return (
    <span className="flex items-center gap-0.5" data-offer-actions={props.reference}>
      {!props.readOnly ? (
        <>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Subir la oferta ${props.reference}`} disabled={props.first} onClick={() => props.onMove(-1)}><ArrowUp /></Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bajar la oferta ${props.reference}`} disabled={props.last} onClick={() => props.onMove(1)}><ArrowDown /></Button>
        </>
      ) : null}
      <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs" aria-label={`Ver ficha de la oferta ${props.reference}`} onClick={props.onOpen}>
        <IdCard data-icon="inline-start" /> Ver ficha
      </Button>
      {!props.readOnly ? (
        <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs text-destructive" aria-label={`Eliminar la oferta ${props.reference}`} onClick={props.onDelete}>
          <Trash2 data-icon="inline-start" /> Eliminar
        </Button>
      ) : null}
    </span>
  );
}
