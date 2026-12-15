"use client";

import { AlertTriangle, ArrowDown, ArrowDownWideNarrow, ArrowUp, ArrowUpNarrowWide, EyeOff, FileDown, IdCard, Loader2, Plus, Redo2, Search, Trash2, Undo2 } from "lucide-react";
import { Fragment, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";

import { comparableTypeLabel, goodsMarketReason, isMovableGoods, movablePageWords, type ValuedGoods } from "@/features/valuations/calculation/goods-wording";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, SessionExpiredError, type ComparableFormValues } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAiAssist } from "@/features/ai/ai-assist-context";
import type { ListingReading } from "@/features/ai/listing-prefill";
import { DEFAULT_ENGINE_CONFIG } from "@/features/valuations/engine/config";
import { computeMarketApproach, type MarketApproachResult } from "@/features/valuations/engine/market";
import {
  FACTOR_TYPES,
  FACTOR_TYPE_LABELS,
  MARKET_LABELS,
  FACTOR_LIMIT_MESSAGE,
  MAX_FACTOR_SLOTS,
  MIN_COMPARABLES,
  SALE_COMPARABLE_TYPES,
  characteristicFieldsOf,
  isBuiltinCharacteristic,
  comparableFormValues,
  factorKey,
  factorSlotName,
  homologationBasisOf,
  homologatesAgainstLotOrSubject,
  isComparableComplete,
  isLandComparableType,
  isRentComparableType,
  marketEngineConfig,
  marketSurfaceFormula,
  surfaceFactorFormulas,
  offerLabelsOf,
  offerMarkOf,
  printedStatisticsOf,
  ADDITIONAL_AMOUNT_ROW,
  marketStatisticRowKey,
  printsAdditionalAmount,
  withMarketFigure,
  writesAdditionalAmount,
  toMarketEngineInput,
  type CharacteristicField,
  type ComparableDto,
  type ComparableType,
  type FactorSlotConfig,
  type HomologationBasis,
  type MarketCalculationDto,
  type MarketSettingsDto,
} from "@/features/valuations/calculation/market-types";
import { ADOPTED_VALUE_OUTSIDE_MESSAGE } from "@/features/valuations/calculation/adopted-value-check";
import {
  MARKET_TEMPLATE_BLOCK_IDS,
  RENT_TEMPLATE_BLOCK_IDS,
  SAME_FACTORS_AS_LAND_SALE,
  characteristicsLine,
  defaultOfferIntro,
  marketCaptureColumns,
  marketColumnField,
  marketFactorColumnId,
  marketHomologationTableId,
  marketPageLabels,
  marketDocumentBlocks,
  marketApartadoId,
  marketTableId,
  suggestedSubjectAreaFor,
} from "@/features/valuations/calculation/market-document";
import {
  SPEC_LABEL_KEYS,
  cardFieldLabels,
  linkableCardFields,
  linkedColumnId,
  specLabel,
  renamedCardField,
  withLinkedColumn,
  type MarketLinkTable,
} from "@/features/valuations/calculation/market-table-columns";
import { marketReportApproach } from "@/features/valuations/services/report-approaches";
import type { CapturePages } from "@/features/valuations/calculation/capture-display";
import { CaptureSlot, SECTION_CONFIG_SLOT, SECTION_TOP_SLOT, useCaptureColumns, usePublishCapturePages, type CaptureHeaderRename } from "../editor/capture-host";
import { CommitCell } from "./commit-cell";
import {
  COMPUTED_FACTORS,
  DIRECT_FACTORS,
  EMPTY_FACTOR_CATALOG,
  optionsFor,
  type FactorCatalog,
} from "@/features/valuations/calculation/factor-catalog";
import { parseDecimal } from "@/features/valuations/calculation/free-formula";
import { collectFormulas, withFormulaTexts } from "@/features/valuations/calculation/captured-formulas";
import { FormulaInput, LiveFormulaOwnerProvider } from "./formula-input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { formatComparableId, todayInMexico } from "@/features/valuations/calculation/comparable-card";
import { comparableWarnings, reviewStatusOf, type ReviewStatusItem } from "@/features/valuations/calculation/comparable-review";
import { builtAreaToleranceOf } from "@/features/valuations/calculation/comparable-review-checklist";
import { changesList, comparableListSteps } from "./market-comparable-undo";
import { marketMemoryKey, sessionStore, storeMarketScroll, storeMarketType, storedMarketScroll, storedMarketType } from "./market-tab-memory";
import { ComparableDialog, type PendingImages } from "./comparable-dialog";
import { ComparableReviewDialog } from "./comparable-review-dialog";
import { REVIEW_TONE_STYLES } from "./review-status-style";
import { SurfacePowerSelect } from "./calculation-controls";
import { RoundingMenu } from "./rounding-menu";
import { FormulaFigure } from "./formula-figure";
import { CalculationPrecisionSummary } from "./calculation-precision-control";
import { FactorJustificationCapture } from "./factor-justification-capture";
import { factorDecimals } from "@/features/valuations/calculation/calculation-precision";
import { ImportComparablesDialog } from "./import-comparables-dialog";
import { ComparableCharacteristicCell, MarketCharacteristicsTable, characteristicNumberText, newFieldKey, type FieldsUpdate, type SubjectUpdate } from "./market-characteristics-table";
import { HereTabs } from "./here-tabs";
import { MARKET_ACCENT } from "./market-accent";
import { MarketEditSession, rebaseDraft } from "./market-edit-session";
import { mirroredAttributes, sharedCharacteristics, unsharedAttributes } from "@/features/valuations/calculation/market-characteristic-sharing";
import type { SubjectFacts } from "@/features/valuations/calculation/market-subject-facts";
import { MarketHomologationCapture } from "./market-homologation-table";
import { extraStatisticText } from "@/features/valuations/calculation/market-statistics";
import { marketBoxFormula } from "@/features/valuations/calculation/box-formulas";
import { Trace } from "@/features/valuations/engine/trace";
import { StatisticFormulas, statisticBoxRows } from "./statistic-box-rows";

/** A datum of a comparable in its cell of the table of the dictamen: framed as a field, the appraiser's among the gray figures. */
const CAPTURE_TEXT_CELL = "border-input bg-background text-xs";
import { MarketOfferLevel, OFFER_UNMARKED_REASON } from "./market-offer-level";
import { AddComparableMenu } from "./add-comparable-menu";
import { AiQuotaCounter } from "./ai-quota";
import { SearchComparablesDialog } from "./search-comparables-dialog";
import type { GoogleMapsPageConfig } from "@/features/maps/components/location-panel";
import { CALCULATION_REDO_LABEL, CALCULATION_UNDO_LABEL, useDraftHistory } from "./use-draft-history";
import { useNumberPresentation } from "@/features/valuations/components/number-presentation-context";
import { useConfirmDelete } from "@/features/valuations/components/editor/delete-confirm";
import { ConfigHint } from "@/features/valuations/components/editor/editor-config-panel";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

/** What the panel's undo goes back to: the settings (chips and their order included) and the comparables as captured. */
export type MarketSnapshot = { settings: MarketSettingsDto; comparables: ComparableDto[] };

/** The comparables of `target` that differ from those of `current` in what the appraiser captures (by id; added or removed ones are not restored). */
export function changedComparables(current: ComparableDto[], target: ComparableDto[]): ComparableDto[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  return target.filter((item) => {
    const now = byId.get(item.id);
    return now !== undefined && JSON.stringify(comparableFormValues(now)) !== JSON.stringify(comparableFormValues(item));
  });
}

const money = (value: number) => value.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const text = (value: number | null) => (value === null ? "" : String(value));

function compute(calculation: Pick<MarketCalculationDto, "settings" | "comparables" | "precision">):
  { result: MarketApproachResult | null; reason: string | null } {
  const input = toMarketEngineInput(calculation);
  if (!input.ok) return { result: null, reason: input.reason };
  return { result: computeMarketApproach(input.input, marketEngineConfig(calculation.settings, calculation.precision)), reason: null };
}

type SettingsDraft = Record<
  "subjectArea" | "baseArea" | "adoptedUnitValue" | "additionalAmount" | "justification" | "typicalFrontage" | "typicalDepth", string>;

/** The settings' fields edited as text; a field typed as a formula reads back as typed. */
const draftFrom = (settings: MarketSettingsDto): SettingsDraft => withFormulaTexts(plainDraftFrom(settings), settings.formulas);

const plainDraftFrom = (settings: MarketSettingsDto): SettingsDraft => ({
  subjectArea: text(settings.subjectArea),
  baseArea: text(settings.baseArea),
  adoptedUnitValue: text(settings.adoptedUnitValue),
  additionalAmount: settings.additionalAmount ? String(settings.additionalAmount) : "",
  justification: settings.justification ?? "",
  typicalFrontage: text(settings.typicalFrontage ?? null),
  typicalDepth: text(settings.typicalDepth ?? null),
});

function settingsFrom(base: MarketSettingsDto, draft: SettingsDraft): MarketSettingsDto {
  const settings = {
    ...base,
    subjectArea: parseDecimal(draft.subjectArea),
    baseArea: parseDecimal(draft.baseArea),
    adoptedUnitValue: parseDecimal(draft.adoptedUnitValue),
    additionalAmount: parseDecimal(draft.additionalAmount) ?? 0,
    justification: draft.justification.trim() || null,
    typicalFrontage: parseDecimal(draft.typicalFrontage),
    typicalDepth: parseDecimal(draft.typicalDepth),
  };
  // The formulas of the fields of the draft follow what is typed; the others (the regression's scale) stay.
  const others = Object.entries(base.formulas ?? {}).filter(([path]) => !Object.hasOwn(draft, path));
  return { ...settings, formulas: { ...Object.fromEntries(others), ...collectFormulas(draft, settings) } };
}

/**
 * «Agregar mercado de venta de terrenos»: in the words of the section's switch
 * «Agregar al informe valuatorio» (video 10.3, 07:21: the switch and the
 * button named the same market in two ways); machinery keeps its goods' name.
 */
const MARKET_ADD_LABELS: Record<ComparableType, string> = {
  TERRENO_VENTA: "Agregar mercado de venta de terrenos",
  INMUEBLE_VENTA: "Agregar mercado de venta de inmuebles",
  INMUEBLE_RENTA: "Agregar mercado de renta de inmuebles",
  TERRENO_RENTA: "Agregar mercado de renta de terrenos",
};
export const addMarketLabel = (type: ComparableType, goods?: ValuedGoods) =>
  (goods && goods !== "inmueble" ? `Agregar mercado de ${comparableTypeLabel(type, goods).toLowerCase()}` : MARKET_ADD_LABELS[type]);

/**
 * The markets a section shows once its calculations are read: the ones with
 * comparables or settings; with none, the first, to start from (video 10.3,
 * 07:21). And the switches of «Agregar al informe valuatorio» that are on for
 * a market not shown, which no other market shown shares: put off, so the
 * switch and the buttons say the same.
 */
export function settledMarkets(types: readonly ComparableType[], found: readonly ComparableType[], included: (type: ComparableType) => boolean) {
  const shown = found.length ? types.filter((item) => found.includes(item)) : types.slice(0, 1);
  const off = types.filter((item) => !shown.includes(item) && included(item)
    && !shown.some((other) => marketReportApproach(other) === marketReportApproach(item)));
  return { shown, off };
}

/**
 * The markets of a section, one tab each: land and buildings for sale in the
 * market section, and for rent in the rent market. Each has its own
 * comparables, homologation, value and pages in the dictamen; a market not
 * captured yet is added with its button.
 */
export function MarketCalculationPanel(props: {
  valuationId: string;
  /** Comparable types this panel handles: sales in the market section, rents in the rent market. */
  types?: ComparableType[];
  readOnly: boolean;
  /** May save the review of the comparables, even when the rest is read-only (a reviewer). */
  canReview?: boolean;
  /** The subject's land and built areas captured in the document, to start each market from while none is captured. */
  suggestedSubjectAreas: { land: number | null; built: number | null };
  /** The browser key of Google Maps, for "Ver en mapa" of the search; no key, no map. */
  googleMaps?: GoogleMapsPageConfig;
  onCalculation: (calculation: MarketCalculationDto, result: MarketApproachResult | null) => void;
  /** The market shown changed: the editor shows only its pages (V7.2-01). */
  onActiveChange?: (type: ComparableType) => void;
  /** Titles of each market's pages hidden in the editor: they leave the dictamen (V7.4-07). */
  hiddenBlocks?: Partial<Record<ComparableType, string[]>>;
  /** Shows a market's hidden pages again. */
  onShowBlocks?: (type: ComparableType) => void;
  /** The subject's data already captured in the document, for the subject's column of the characteristics (V7.1-13). */
  subjectFacts?: SubjectFacts;
  /** The offers show the advertiser's name and phone as the dictamen prints them (the carátula's choice; off by default). */
  advertiserData?: boolean;
  /**
   * «Agregar al informe valuatorio» of each market, the section's switch:
   * «Quitar este mercado» turns it off and adding the market turns it on
   * (video 8.7, 06:40: «si se quita, debe estar vinculado con esto»).
   */
  report?: {
    included: (type: ComparableType) => boolean;
    onIncludedChange: (type: ComparableType, included: boolean) => void;
    /** Puts off the switch of a market not added, as the document was (no «Cambios pendientes»). */
    settle?: (type: ComparableType) => void;
  };
  /** What the valuation values: a machine or a vehicle names its market and rents units (video 9.11, 16:53). */
  goods?: ValuedGoods;
}) {
  const { valuationId } = props;
  const typeLabel = (item: ComparableType) => comparableTypeLabel(item, props.goods);
  const types = props.types ?? SALE_COMPARABLE_TYPES;
  // The market open last time (V8.2): changing the view or reloading mounts the panel again, on the same market.
  const memoryKey = marketMemoryKey(valuationId, types);
  const isClient = useSyncExternalStore(subscribeToNothing, () => true, () => false);
  const [type, setType] = useState<ComparableType>(() => (isClient ? storedMarketType(sessionStore(), memoryKey, types) : null) ?? types[0]);
  const [shown, setShown] = useState<ReadonlySet<ComparableType>>(() => new Set([types[0], type]));
  // Rendered on the server first: the kept market is read once on the client (adjusted during render, as the view mode is).
  const [restored, setRestored] = useState(isClient);
  if (isClient && !restored) {
    setRestored(true);
    const kept = storedMarketType(sessionStore(), memoryKey, types);
    if (kept && kept !== type) {
      setType(kept);
      setShown((current) => new Set([...current, kept]));
    }
  }
  useEffect(() => {
    if (restored) storeMarketType(sessionStore(), memoryKey, type);
  }, [memoryKey, restored, type]);
  const rootRef = useRef<HTMLDivElement>(null);
  useKeptEditorScroll(rootRef, memoryKey);
  const typesKey = types.join(",");
  const reportActive = useEffectEvent((item: ComparableType) => props.onActiveChange?.(item));
  useEffect(() => {
    reportActive(type);
  }, [type]);

  // A market with comparables or stored settings has its tab from the start; one without them is not added (video 10.3, 07:21),
  // unless it was added here meanwhile.
  const addedHere = useRef<Set<ComparableType>>(new Set());
  const settleSwitches = useEffectEvent((found: ComparableType[]) => {
    const all = typesKey.split(",") as ComparableType[];
    const settled = settledMarkets(all, [...found, ...addedHere.current], (item) => props.report?.included(item) ?? false);
    setShown(new Set(settled.shown));
    setType((current) => (settled.shown.includes(current) ? current : settled.shown[0] ?? current));
    if (!props.readOnly && props.report?.settle) for (const item of settled.off) props.report.settle(item);
  });
  useEffect(() => {
    let active = true;
    const all = typesKey.split(",") as ComparableType[];
    void Promise.all(all.map((item) => api.market.get(valuationId, item)
      .then((calculation) => (calculation.configured || calculation.comparables.length ? item : null))
      .catch(() => null)))
      .then((found) => {
        if (active) settleSwitches(found.filter((item): item is ComparableType => item !== null));
      });
    return () => { active = false; };
  }, [typesKey, valuationId]);

  const visible = types.filter((item) => shown.has(item));
  const missing = types.filter((item) => !shown.has(item));
  // "Quitar este mercado" (video 6.3, 06:35): any market, with or without comparables, while another stays. It asks with the
  // app's dialog and comes back with «Deshacer»: its comparables wait aside on the server and its settings are kept here.
  const confirmDelete = useConfirmDelete();
  const reportEmpty = async (item: ComparableType) => {
    // The market's pages leave the dictamen.
    const empty = await api.market.get(valuationId, item);
    props.onCalculation(empty, null);
  };
  // The section's switch of each market, the same as «Quitar este mercado» and «Agregar mercado» (video 8.7, 06:40).
  const includeInReport = (item: ComparableType, included: boolean) => {
    if (props.report && props.report.included(item) !== included) props.report.onIncludedChange(item, included);
  };
  // «Quitar este mercado» can be taken back with Ctrl+Z right after, as with «Deshacer» of its notice (V8.7: it went to Ingresos).
  const pendingRestore = useRef<(() => void) | null>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const restore = pendingRestore.current;
      if (!restore || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.key.toLowerCase() !== "z") return;
      // Typing in a field keeps its own undo.
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      event.stopPropagation();
      pendingRestore.current = null;
      restore();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
  const restoreMarket = async (item: ComparableType, snapshot: MarketCalculationDto, comparableIds: string[]) => {
    pendingRestore.current = null;
    try {
      if (comparableIds.length) await api.market.restoreMarket(valuationId, item, comparableIds);
      if (snapshot.configured) await api.market.saveSettings(valuationId, snapshot.settings);
      setShown((current) => new Set([...current, item]));
      setType(item);
      includeInReport(item, true);
      toast.success(`Mercado de ${typeLabel(item).toLowerCase()} restaurado.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo deshacer.");
    }
  };
  /**
   * Shows a market not captured yet, and puts it in the report. Its settings
   * are saved as they start, so the market is added for good: its tables and
   * value print with «—» until it has comparables (video 10.2, 05:00: «no me
   * oculten nada»), and it is there again on reloading.
   */
  const addMarket = (item: ComparableType) => {
    addedHere.current.add(item);
    setShown((current) => new Set([...current, item]));
    setType(item);
    includeInReport(item, true);
    if (props.readOnly) return;
    void api.market.get(valuationId, item)
      .then((calculation) => (calculation.configured ? calculation : api.market.saveSettings(valuationId, calculation.settings)))
      .then((saved) => props.onCalculation(saved, null))
      .catch((error) => toast.error(error instanceof Error ? error.message : "No se pudo agregar el mercado."));
  };
  // The section's «Agregar al informe valuatorio» turned on for a market not shown here: it asks first (video 8.7, 07:20).
  const [asking, setAsking] = useState<ComparableType | null>(null);
  const answered = useRef(false);
  const includedKey = types.map((item) => (props.report?.included(item) ? "1" : "0")).join("");
  const seenIncluded = useRef<string | null>(null);
  useEffect(() => {
    const before = seenIncluded.current;
    seenIncluded.current = includedKey;
    if (before === null || props.readOnly) return;
    const turnedOn = types.find((item, index) => before[index] === "0" && includedKey[index] === "1" && !shown.has(item));
    if (turnedOn) {
      answered.current = false;
      setAsking(turnedOn);
    }
    // Only a change of the switches asks; the markets shown follow them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [includedKey]);
  const removeMarket = (item: ComparableType, snapshot: MarketCalculationDto) => {
    const name = typeLabel(item).toLowerCase();
    const count = snapshot.comparables.length;
    confirmDelete({
      title: `¿Quitar el mercado de ${name}?`,
      description: `${count ? `Se quita con sus ${count} comparables, su homologación y` : "Se quitan sus especificaciones y"} sus páginas del dictamen. `
        + "Puedes deshacerlo con «Deshacer» en el aviso que aparece al quitarlo.",
      confirmLabel: "Quitar mercado",
      onConfirm: () => {
        void (async () => {
          try {
            const { comparableIds } = snapshot.configured || count ? await api.market.deleteMarket(valuationId, item) : { comparableIds: [] };
            setShown((current) => new Set([...current].filter((kept) => kept !== item)));
            if (type === item) setType(types.find((other) => other !== item && shown.has(other)) ?? types[0]);
            await reportEmpty(item);
            // Out of the report too, unless another market shown goes with the same switch (the rents of land and of buildings).
            const sameSwitch = types.filter((other) => other !== item && shown.has(other) && marketReportApproach(other) === marketReportApproach(item));
            if (!sameSwitch.length) includeInReport(item, false);
            const restore = () => void restoreMarket(item, snapshot, comparableIds);
            pendingRestore.current = restore;
            toast.success(`Mercado de ${name} quitado.`, {
              description: "Deshacer (o Ctrl+Z) lo regresa con sus comparables.",
              duration: 15000,
              action: { label: "Deshacer", onClick: restore },
              onAutoClose: () => { if (pendingRestore.current === restore) pendingRestore.current = null; },
            });
          } catch (error) {
            toast.error(error instanceof Error ? error.message : "No se pudo quitar el mercado.");
          }
        })();
      },
    });
  };

  const hiddenHere = props.hiddenBlocks?.[type] ?? [];
  return (
    // The market shown: the preview follows it to its pages (V6.2-10).
    <div ref={rootRef} className="grid gap-2" data-active-market={type}>
      {/* Which market is in front, in one place and in sight over the whole section while it scrolls (V7.2-02, videos 8.7 and 9.3, 19:51): its
          tabs say it and change it, filled with its pastel (V8.3). */}
      <CaptureSlot at={{ table: SECTION_TOP_SLOT, part: "before" }} fallback>
        <HereTabs
          label="Mercados del avalúo"
          asTabs={types.length > 1}
          tabs={visible.map((item) => ({
            key: item,
            label: typeLabel(item),
            dot: MARKET_ACCENT[item].dot,
            border: MARKET_ACCENT[item].border,
            mark: props.hiddenBlocks?.[item]?.length
              ? <EyeOff className="size-3.5 text-amber-700 dark:text-amber-400" aria-label="Tiene bloques ocultos en el dictamen" />
              : null,
          }))}
          active={type}
          onSelect={setType}
          border={MARKET_ACCENT[type].border}
          here={MARKET_ACCENT[type].here}
          data-market-here={type}
        >
          {types.length > 1 ? (
            <ConfigHint label="Los mercados del avalúo">
              Abajo ves solo las páginas de este mercado; el dictamen imprime todos los agregados al informe. Cada mercado lleva sus comparables, su homologación y su
              valor, y escribe sus propias páginas.
            </ConfigHint>
          ) : null}
          {props.report && !props.report.included(type) ? (
            <span className="rounded-sm bg-background/70 px-1.5 text-xs font-medium" data-market-out-of-report="">No se imprime: está fuera del informe</span>
          ) : null}
          {!props.readOnly && types.length > 1 ? missing.map((item) => (
            <Button key={item} type="button" size="xs" variant="outline" className="ml-auto" onClick={() => addMarket(item)}>
              <Plus data-icon="inline-start" /> {addMarketLabel(item, props.goods)}
            </Button>
          )) : null}
        </HereTabs>
      </CaptureSlot>
      <AlertDialog open={asking !== null} onOpenChange={(open) => { if (open) return; if (asking && !answered.current) includeInReport(asking, false); answered.current = false; setAsking(null); }}>
        <AlertDialogContent size="sm" data-add-market-question="">
          <AlertDialogHeader>
            <AlertDialogTitle>{asking ? `¿Deseas agregar un enfoque de mercado de ${typeLabel(asking).toLowerCase()}?` : ""}</AlertDialogTitle>
            <AlertDialogDescription>Se agrega su pestaña con sus especificaciones, sus comparables y su homologación, y sus páginas entran al dictamen.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={() => { answered.current = true; if (asking) addMarket(asking); setAsking(null); }}>Sí, agregarlo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {hiddenHere.length ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/40 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" data-market-hidden-blocks="">
          <EyeOff className="size-3.5 shrink-0" aria-hidden />
          <span className="flex-1">
            {hiddenHere.length === 1 ? "Este mercado tiene un bloque oculto" : `Este mercado tiene ${hiddenHere.length} bloques ocultos`} ({hiddenHere.map((title) => `«${title}»`).join(", ")}):
            no sale en el dictamen aunque el mercado esté agregado al informe.
          </span>
          {props.onShowBlocks && !props.readOnly ? (
            <Button type="button" size="sm" variant="outline" onClick={() => props.onShowBlocks?.(type)}>Mostrar en el dictamen</Button>
          ) : null}
        </div>
      ) : null}
      {/* Its fields belong to this market: what is circular for them depends on it, not on the section. */}
      <LiveFormulaOwnerProvider owner={`MERCADO:${type}`}>
        <MarketTypePanel key={type} {...props} type={type} onRemoveMarket={!props.readOnly ? removeMarket : undefined} removeLocked={visible.length <= 1} />
      </LiveFormulaOwnerProvider>
    </div>
  );
}

/**
 * Comparables and calculation of one market: the specifications of the
 * calculation, apart from the blocks of the dictamen below it that it writes
 * through `onCalculation`. In the order of the appraiser's Excel:
 * specifications, comparables, homologation, results, additional amount and
 * the justification of the factors.
 */
function MarketTypePanel(props: {
  valuationId: string;
  type: ComparableType;
  readOnly: boolean;
  canReview?: boolean;
  suggestedSubjectAreas: { land: number | null; built: number | null };
  googleMaps?: GoogleMapsPageConfig;
  onCalculation: (calculation: MarketCalculationDto, result: MarketApproachResult | null) => void;
  /** Takes this market out (it can be undone); absent while it is the only market, or for a reader. */
  onRemoveMarket?: (type: ComparableType, snapshot: MarketCalculationDto) => void;
  /** The only market added: «Quitar este mercado» shows, disabled (video 10.3, 07:21: the buttons say what the switch says). */
  removeLocked?: boolean;
  subjectFacts?: SubjectFacts;
  advertiserData?: boolean;
  goods?: ValuedGoods;
}) {
  const { valuationId, type, advertiserData = false, goods } = props;
  // A machine or a vehicle rents units: its subject's quantity and its rent are named so (video 9.11, 16:53).
  const movable = isMovableGoods(goods) ? movablePageWords(type, goods) : null;
  const labels = movable
    ? { ...MARKET_LABELS[type], subjectArea: movable.subjectArea, adopted: `${MARKET_LABELS[type].unitValue} adoptada (${movable.unit})` }
    : MARKET_LABELS[type];
  const { thousandsSeparator } = useNumberPresentation();
  const rent = isRentComparableType(type);
  const perUnit = movable ? movable.unit.slice(1) : rent ? "/m²/mes" : "/m²";
  const priceLabel = rent ? "Renta mensual ($)" : "Precio de oferta ($)";
  // What the panel shows: what the server stored, with the changes still on their way on top (MarketEditSession).
  const [calculation, setCalculation] = useState<MarketCalculationDto | null>(null);
  // What the server stored: the dictamen follows it.
  const [stored, setStored] = useState<MarketCalculationDto | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [editing, setEditing] = useState<ComparableDto | "nuevo" | null>(null);
  /** «Buscar comparables» is opened from over the table and lives outside it: a table written again does not close it (video 9.4, 00:37). */
  const [searchOpen, setSearchOpen] = useState(false);
  /** The order before a run of moves with the arrows: one notice for the run, whose «Deshacer» puts it all back (video 9.5, 15:50). */
  const orderRun = useRef<{ before: string[]; timer: number } | null>(null);
  // Data read from a pasted listing, waiting in the form of a new comparable.
  const [prefill, setPrefill] = useState<{ reading: ListingReading; listingText: string; images: PendingImages } | null>(null);
  const ai = useAiAssist();
  const [catalog, setCatalog] = useState<FactorCatalog>(EMPTY_FACTOR_CATALOG);
  const [reviewThresholds, setReviewThresholds] = useState<{ builtAreaTolerance?: number; offerMaxAgeMonths?: number; statuses?: ReviewStatusItem[] }>({});
  // Every change of the panel goes through the session: shown at once, saved in order (V7.2-11, -13, -15).
  const session = useRef<MarketEditSession | null>(null);
  // The settings the fields being typed were read from.
  const shownSettings = useRef<MarketSettingsDto | null>(null);
  // Undo and redo of the panel: settings (chips and their order included) and comparables, as captured, go back together.
  const restoreRef = useRef<(snapshot: MarketSnapshot) => void>(() => undefined);
  const history = useDraftHistory<MarketSnapshot>({
    apply: (snapshot) => restoreRef.current(snapshot),
    cellElement: () => null,
  });
  const resetHistory = useEffectEvent(() => history.reset());

  // The firm's own factor catalog and factors, if it keeps them; without a catalog every factor is typed.
  useEffect(() => {
    let active = true;
    api.firm.factors()
      .then((next) => { if (active) setCatalog(next.catalog); })
      .catch(() => undefined);
    // The warnings of the list use the firm's thresholds, as the review does (Despacho → Revisión de comparables).
    api.firm.reviewChecklist()
      .then((next) => { if (active) setReviewThresholds({ builtAreaTolerance: builtAreaToleranceOf(next), offerMaxAgeMonths: next.validityMonths, statuses: next.statuses }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  const readOnly = props.readOnly || Boolean(calculation?.locked);

  // The subject's area this market starts from: the land's for land, the built one for buildings (the construction types' sum when the document has none).
  const [typesBuiltArea, setTypesBuiltArea] = useState<number | null>(null);
  const documentArea = suggestedSubjectAreaFor(type, props.suggestedSubjectAreas);
  useEffect(() => {
    if (isLandComparableType(type) || documentArea) return;
    let active = true;
    api.constructionTypes.get(valuationId)
      .then((next) => {
        const total = next.types.reduce((sum, item) => sum + (item.area ?? 0), 0);
        if (active && total > 0) setTypesBuiltArea(Math.round(total * 100) / 100);
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [documentArea, type, valuationId]);
  const suggestedArea = documentArea ?? (isLandComparableType(type) ? null : typesBuiltArea);

  // Only an editor writes the result into the dictamen; a reader would leave unsaved changes.
  const reportCalculation = useEffectEvent((next: MarketCalculationDto) => {
    if (!props.readOnly && !next.locked) props.onCalculation(next, compute(next).result);
  });

  const failed = (error: unknown) => toast.error(error instanceof SessionExpiredError
    ? "Tu sesión expiró. Vuelve a iniciar sesión."
    : error instanceof Error ? error.message : "No se pudo guardar.");

  /** Shows what the session holds; the fields not being typed follow the settings when they change (an undo, the server). */
  const show = (current: MarketEditSession) => {
    const view = current.view;
    const before = shownSettings.current;
    if (before && view.settings !== before) {
      const from = draftFrom(before);
      const to = draftFrom(view.settings);
      setDraft((typed) => (typed ? rebaseDraft(typed, from, to) : to));
    }
    shownSettings.current = view.settings;
    setCalculation(view);
    setStored(current.server);
    setSavingSettings(current.busy);
  };

  useEffect(() => {
    let active = true;
    let unsubscribe: () => void = () => undefined;
    api.market.get(valuationId, type, "panel")
      .then((next) => {
        if (!active) return;
        const created: MarketEditSession = new MarketEditSession(next, {
          saveSettings: (settings) => api.market.saveSettings(valuationId, settings),
          // The market's added characteristics stay attributes of the comparable in the firm's base, to filter by them.
          saveComparable: (comparable): Promise<MarketCalculationDto> => api.market.updateComparable(valuationId, type, comparable.id, comparableFormValues({
            ...comparable,
            attributes: mirroredAttributes(characteristicFieldsOf(created.view.settings), comparable),
          })),
        }, failed);
        session.current = created;
        unsubscribe = created.subscribe(() => show(created));
        setLoadError(null);
        shownSettings.current = next.settings;
        setDraft(draftFrom(next.settings));
        setCalculation(next);
        setStored(next);
        resetHistory();
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "No se pudo cargar el enfoque de mercado.");
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [type, valuationId]);

  // The dictamen follows what the server stored, never an unsaved draft.
  useEffect(() => {
    if (stored) reportCalculation(stored);
  }, [stored]);

  /** An action that answers the market (add, delete, import…), in turn with the edits on their way. */
  const run = async (action: () => Promise<MarketCalculationDto>, success?: string) => {
    if (!session.current) return false;
    const ok = await session.current.perform(action);
    if (ok && success) toast.success(success);
    return ok;
  };
  const applyServerState = (next: MarketCalculationDto) => void run(async () => next);

  // Prefilled with the subject's real area (video 6.3): a value, not a hint, so $/m², the surface factor and FRe are computed; it stays editable.
  const prefilled = Boolean(calculation && draft && !readOnly && !draft.subjectArea && calculation.settings.subjectArea === null && suggestedArea);
  const effectiveDraft = draft && prefilled ? { ...draft, subjectArea: String(suggestedArea) } : draft;
  const liveSettings = calculation && effectiveDraft ? settingsFrom(calculation.settings, effectiveDraft) : null;
  // Recomputed on every render: a handful of comparables, and it follows every keystroke.
  const live = calculation && liveSettings ? compute({ settings: liveSettings, comparables: calculation.comparables, precision: calculation.precision }) : null;
  // The pages of this market as the capture holds them right now: their tables are where it is captured (one table, 20 nov 2026).
  // Built a moment after each key, not within it: typing in a field of the panel stays as quick as before.
  const pagesDraft = useDeferredValue(draft);
  const capturePages = useMemo<CapturePages | null>(() => {
    if (!calculation || !pagesDraft) return null;
    const settings = settingsFrom(calculation.settings, prefilled ? { ...pagesDraft, subjectArea: String(suggestedArea) } : pagesDraft);
    const computed = compute({ settings, comparables: calculation.comparables, precision: calculation.precision });
    return {
      blocks: marketDocumentBlocks({ ...calculation, settings }, computed.result, { capture: true, advertiserData, goods }),
      unprintedReason: calculation.comparables.length ? null : "Este mercado no tiene comparables: agrega el primero en «Datos de comparables» y el bloque entra al dictamen.",
      unprinted: {
        ...(offerMarkOf(settings) === null ? { [marketApartadoId(settings.comparableType, "oferta")]: OFFER_UNMARKED_REASON } : {}),
        ...(settings.showHomologationTable === false ? { [marketApartadoId(settings.comparableType, "homologacion")]: "«Imprimir la tabla de homologación en el dictamen» está apagado en «Configuración de la sección»." } : {}),
      },
      placeholderIds: isRentComparableType(calculation.settings.comparableType) ? RENT_TEMPLATE_BLOCK_IDS : MARKET_TEMPLATE_BLOCK_IDS,
    };
  }, [calculation, pagesDraft, prefilled, suggestedArea, advertiserData, goods]);
  usePublishCapturePages(capturePages);

  const snapshotOf = (view: MarketCalculationDto): MarketSnapshot => ({ settings: view.settings, comparables: view.comparables });
  /**
   * Saves the settings, whole: shown at once and sent after what is on its
   * way. Without settings, those of the fields as typed over what the panel
   * shows now (not over an earlier render).
   */
  const saveSettings = (settings?: MarketSettingsDto | null, options: { record?: boolean } = {}) => {
    const current = session.current;
    if (!current || readOnly || !draft) return;
    const next = settings ?? settingsFrom(current.view.settings, effectiveDraft ?? draft);
    if (JSON.stringify(next) === JSON.stringify(current.view.settings)) return;
    if (options.record !== false) history.record(snapshotOf(current.view), null);
    void current.setSettings(next);
  };
  /** One change of the settings, over the settings as the panel shows them now (with the fields as typed). */
  const patchSettings = (patch: Partial<MarketSettingsDto> | ((settings: MarketSettingsDto) => Partial<MarketSettingsDto>)) => {
    const current = session.current;
    if (!current || !draft) return;
    const base = settingsFrom(current.view.settings, effectiveDraft ?? draft);
    saveSettings({ ...base, ...(typeof patch === "function" ? patch(base) : patch) });
  };
  // With comparables captured, the prefilled area is saved at once, so the dictamen is calculated too.
  const persistPrefilled = useEffectEvent(() => {
    if (prefilled && calculation?.comparables.length && liveSettings) saveSettings(liveSettings, { record: false });
  });
  useEffect(() => {
    persistPrefilled();
  }, [calculation?.comparables.length, prefilled]);
  /**
   * Changes one comparable from a cell of a table: shown at once, and sent
   * after any change still on its way, applied to what the server stores then.
   * Each change is its own step of the undo.
   */
  const changeComparable = (comparable: ComparableDto, change: (current: ComparableDto) => ComparableDto, options: { record?: boolean } = {}) => {
    const current = session.current;
    if (readOnly || !current) return;
    if (options.record !== false) history.record(snapshotOf(current.view), null);
    void current.changeComparable(comparable.id, change);
  };

  // Comparables deleted in this panel: they wait aside on the server, and an undo brings them back (V8.3).
  const deletedInPanel = useRef(new Set<string>());
  /** Brings back the comparables deleted that `target` has, or deletes again those it does not, and leaves its order. */
  const applyComparableList = async (target: Pick<MarketSnapshot, "comparables">) => {
    const ids = () => session.current?.view.comparables.map((item) => item.id) ?? [];
    const steps = comparableListSteps(ids(), target.comparables.map((item) => item.id), deletedInPanel.current);
    if (!changesList(steps)) return;
    for (const id of steps.remove) if (!(await run(() => api.market.deleteComparable(valuationId, type, id)))) return;
    if (steps.restore.length && !(await run(() => api.market.restoreMarket(valuationId, type, steps.restore)))) return;
    if (steps.order.join(",") !== ids().join(",")) await run(() => api.market.reorderComparables(valuationId, type, steps.order));
    if (steps.restore.length) {
      toast.success(steps.restore.length === 1 ? "Comparable restaurado en su lugar, con sus factores y fotos." : `${steps.restore.length} comparables restaurados en su lugar.`);
    }
  };
  // What an undo or a redo puts back: the settings as they were, each comparable whose capture changed, and those deleted or brought back.
  useEffect(() => {
    restoreRef.current = (snapshot) => {
      const current = session.current;
      if (!current || readOnly) return;
      if (JSON.stringify(snapshot.settings) !== JSON.stringify(current.view.settings)) void current.setSettings(snapshot.settings);
      for (const target of changedComparables(current.view.comparables, snapshot.comparables)) {
        void current.changeComparable(target.id, () => target);
      }
      void applyComparableList(snapshot);
    };
  });
  const snapshot = (): MarketSnapshot | null => (session.current ? snapshotOf(session.current.view) : null);

  /**
   * The comparables in a new order (dragged, sorted or moved with the arrows):
   * references 1..n follow it; «Deshacer» puts the order back. One notice,
   * replaced at each move, short and with a close button, so a run of moves
   * does not stack notices over the rows (video 9.5, 15:50); the row moved is
   * marked a moment and kept in view (video 9.6, 00:00).
   */
  const reorderComparables = async (ids: string[], message: string, moved?: string) => {
    const current = session.current;
    if (!current || readOnly) return;
    const now = current.view.comparables.map((item) => item.id);
    if (ids.join(",") === now.join(",")) return;
    const before = orderRun.current?.before ?? now;
    const byId = new Map(current.view.comparables.map((item) => [item.id, item]));
    setCalculation((view) => (view ? { ...view, comparables: ids.flatMap((id, index) => (byId.has(id) ? [{ ...byId.get(id)!, reference: index + 1 }] : [])) } : view));
    if (moved) markMovedRow(moved);
    const ok = await run(() => api.market.reorderComparables(valuationId, type, ids));
    if (!ok) return;
    if (orderRun.current) window.clearTimeout(orderRun.current.timer);
    const duration = 6000;
    orderRun.current = { before, timer: window.setTimeout(() => { orderRun.current = null; }, duration) };
    toast.success(message, {
      id: `orden-comparables-${type}`,
      description: "El dictamen los numera en este orden; lo que escribiste en sus renglones se mueve con cada comparable.",
      duration,
      closeButton: true,
      // At the top: in its corner below it covered «Ver ficha» and «Eliminar» of the last rows while he kept moving them (QA of video 9.5).
      position: "top-center",
      action: {
        label: "Deshacer",
        onClick: () => {
          if (orderRun.current) window.clearTimeout(orderRun.current.timer);
          orderRun.current = null;
          void reorderComparables(before, "Orden anterior restaurado.");
        },
      },
    });
  };

  /** The row of the table of comparables a comparable moved to: marked a moment and scrolled into view when it left it. */
  const markMovedRow = (comparableId: string) => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      const row = panelRef.current?.ownerDocument.querySelector(`[data-comparable-row-id="${CSS.escape(comparableId)}"]`)?.closest("tr");
      if (!row) return;
      // Only the last one moved is lit: a run of moves follows one row.
      for (const lit of row.ownerDocument.querySelectorAll("tr[data-row-moved]")) lit.removeAttribute("data-row-moved");
      row.scrollIntoView({ block: "nearest" });
      row.setAttribute("data-row-moved", "");
      window.setTimeout(() => row.removeAttribute("data-row-moved"), 2200);
    }));
  };

  /**
   * "Eliminar comparable": the server sets it aside, so «Deshacer» of the
   * notice, the panel's «Deshacer» and Ctrl+Z bring it back in its place, with
   * its factors, photos and what was written in its rows of the dictamen (they
   * follow its id). The focus stays in the panel, so Ctrl+Z is the panel's and
   * not the document's (V8.3: «ya está cambiando otras cosas pero no eso»).
   */
  const removeComparable = async (comparable: ComparableDto) => {
    const current = session.current;
    if (!current || readOnly) return;
    const before = snapshotOf(current.view);
    history.record(before, null);
    deletedInPanel.current.add(comparable.id);
    const ok = await run(() => api.market.deleteComparable(valuationId, type, comparable.id));
    if (!ok) return;
    // After the confirmation closes (it hands the focus back to the deleted row's button, which is gone, or keeps it).
    window.setTimeout(() => {
      const panel = panelRef.current;
      const active = document.activeElement;
      if (panel && (!active || !active.isConnected || !panel.contains(active))) panel.focus({ preventScroll: true });
    }, 300);
    toast.success(`Comparable ${comparable.reference} eliminado.`, {
      description: "Deshacer (o Ctrl+Z en el panel) lo regresa a su lugar con sus factores y fotos.",
      duration: 15000,
      action: { label: "Deshacer", onClick: () => void applyComparableList(before) },
    });
  };
  const confirmDeleteComparable = useConfirmDelete();

  /**
   * An added characteristic deleted from the table and from the cards (video
   * 8.10, 13:40: «no es quitar, es eliminar la característica y también de la
   * ficha»): it asks, takes it out of the list and what each comparable had in
   * it; one step of the panel's «Deshacer».
   */
  const removeCharacteristicEverywhere = (field: CharacteristicField) => {
    const current = session.current;
    if (!current || readOnly) return;
    const name = field.label.trim().toLocaleLowerCase("es-MX");
    const holds = (comparable: ComparableDto) =>
      comparable.extra?.[field.key] !== undefined || (comparable.attributes ?? []).some((attribute) => attribute.name.trim().toLocaleLowerCase("es-MX") === name);
    const holding = current.view.comparables.filter(holds);
    confirmDeleteComparable({
      title: `¿Eliminar «${field.label}» de la tabla y de las fichas?`,
      description: holding.length
        ? `Se borra también lo capturado en ${holding.length === 1 ? "1 comparable" : `${holding.length} comparables`}. Puedes regresarlo con «Deshacer» del cálculo o Ctrl+Z.`
        : "Ningún comparable tiene capturado este dato. Puedes regresarlo con «Deshacer» del cálculo o Ctrl+Z.",
      confirmLabel: "Eliminar característica",
      onConfirm: () => {
        const now = session.current;
        if (!now) return;
        history.record(snapshotOf(now.view), null);
        const base = settingsFrom(now.view.settings, effectiveDraft ?? draftFrom(now.view.settings));
        const fields = characteristicFieldsOf(base).filter((item) => item.key !== field.key);
        saveSettings({
          ...base,
          characteristicFields: fields,
          subjectCharacteristics: Object.fromEntries(Object.entries(base.subjectCharacteristics ?? {}).filter(([key]) => key !== field.key)),
        }, { record: false });
        for (const comparable of now.view.comparables.filter(holds)) {
          changeComparable(comparable, (item) => {
            const { [field.key]: _removed, ...extra } = item.extra ?? {};
            return { ...item, extra, attributes: (item.attributes ?? []).filter((attribute) => attribute.name.trim().toLocaleLowerCase("es-MX") !== name) };
          }, { record: false });
        }
        toast.success(`«${field.label}» eliminada de la tabla y de las fichas.`);
      },
    });
  };
  const panelRef = useRef<HTMLElement>(null);

  /**
   * «Características agregadas» of a card, inside a valuation, become
   * characteristics of the market (V7.2-10): in every card and in the table 2.1.
   */
  const withSharedCharacteristics = (values: ComparableFormValues): ComparableFormValues => {
    const current = session.current;
    if (!current || !values.attributes?.length) return values;
    const shared = sharedCharacteristics(characteristicFieldsOf(current.view.settings), values, newFieldKey);
    if (shared.added.length) {
      patchSettings({ characteristicFields: shared.fields });
      toast.info(`${shared.added.length === 1 ? "Característica agregada" : "Características agregadas"} al mercado: ${shared.added.map((field) => `«${field.label}»`).join(", ")}.`, {
        description: "Se ven en todas las fichas de este mercado y en la tabla 2.1, y se imprimen en la línea de características.",
      });
    }
    // In the firm's base they stay attributes of the comparable, to filter by them in Comparables.
    return { ...shared.comparable, attributes: mirroredAttributes(shared.fields, shared.comparable) };
  };

  const submitComparable = async (current: ComparableDto | null, typed: ComparableFormValues, pending: PendingImages, mergeInto?: string) => {
    // What the card saves is a step of the panel's undo, as a change in a cell.
    if (current && session.current) history.record(snapshotOf(session.current.view), null);
    const values = withSharedCharacteristics(typed);
    if (current) return run(() => api.market.updateComparable(valuationId, type, current.id, values), "Comparable guardado");
    const before = new Set(calculation?.comparables.map((item) => item.id) ?? []);
    return run(async () => {
      const created = await api.market.createComparable(valuationId, type, values, mergeInto);
      // The screenshot and the photos chosen before saving go up once the comparable exists, the photos in their order.
      const added = created.comparables.find((item) => !before.has(item.id));
      if (!added) return created;
      let latestCalculation = created;
      const uploads = [
        ...(pending.screenshot ? [() => api.market.uploadScreenshot(valuationId, type, added.id, pending.screenshot as File)] : []),
        ...pending.photos.map((photo) => () => api.market.uploadPhoto(valuationId, type, added.id, photo)),
      ];
      for (const upload of uploads) {
        try {
          latestCalculation = await upload();
        } catch (error) {
          failed(error);
        }
      }
      return latestCalculation;
    }, mergeInto ? "Comparable unificado con el de la base: conserva su número." : "Comparable agregado");
  };

  const createFactor = async (label: string) => {
    try {
      const next = await api.firm.addCustomFactor(label);
      return next.factor;
    } catch (error) {
      failed(error);
      return null;
    }
  };

  /*
   * The columns of the market's tables are the calculation's (videos 8.9 and 8.10): a factor of the homologation is
   * a column of its table (renamed, added among the factors or taken out there; the FRe multiplies them), and a
   * datum of the card is a column whose name is the card's in both directions. The panel tells each table so.
   */
  const slotsNow = () => session.current?.view.settings.factorSlots ?? liveSettings?.factorSlots ?? [];
  const factorAt = (columnId: string | null) => (columnId === null ? -1 : slotsNow().findIndex((_, index) => marketFactorColumnId(index) === columnId.toLowerCase()));
  const fieldAt = (table: string, columnId: string) => {
    const settings = session.current?.view.settings ?? liveSettings;
    return settings ? marketColumnField(settings, table, columnId) : null;
  };
  /** A datum of the card renamed from its column or from the card: one name in both (market-table-columns.ts). */
  const renameField = (key: string, label: string) => patchSettings((current) => renamedCardField(current, key, label));
  const toggleLinked = (table: MarketLinkTable, key: string, on?: boolean) => patchSettings((current) => {
    const linked = current.linkedColumns?.[table] ?? [];
    return { linkedColumns: withLinkedColumn(current.linkedColumns, table, key, on ?? !linked.includes(key)) };
  });
  const linkableFields = (table: MarketLinkTable) => {
    const settings = session.current?.view.settings ?? liveSettings;
    if (!settings) return [];
    const linked = new Set(settings.linkedColumns?.[table] ?? []);
    return linkableCardFields(settings).map((field) => ({ key: field.key, label: field.label, linked: linked.has(field.key) }));
  };
  // A column added among the factors is a new factor (once, though the table tells it twice).
  const insertedFactors = useRef(new Set<string>());
  const addFactor = async (after: string | null, name: string, columnId: string) => {
    if (insertedFactors.current.has(columnId)) return;
    insertedFactors.current.add(columnId);
    const slots = slotsNow();
    // Six factors, the FRe not among them (video 8.13, 18:01); the column typed is not kept.
    if (slots.length >= MAX_FACTOR_SLOTS) {
      toast.warning(FACTOR_LIMIT_MESSAGE, { description: "La columna no se agregó: el FRe multiplica solo los factores de la homologación." });
      return;
    }
    const position = after && factorAt(after) >= 0 ? factorAt(after) + 1 : 0;
    const typed = /^(nueva )?columna( \d+)?$/i.test(name.trim()) ? "" : name.trim();
    const plain = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const used = new Set(slots.filter((slot) => !slot.key).map((slot) => slot.type));
    const ofCatalog = FACTOR_TYPES.find((factorType) => typed && plain(FACTOR_TYPE_LABELS[factorType]) === plain(typed) && !used.has(factorType));
    let slot: FactorSlotConfig;
    if (ofCatalog) slot = { type: ofCatalog, label: FACTOR_TYPE_LABELS[ofCatalog] };
    else if (!used.has("OTRO")) slot = { type: "OTRO", label: typed || FACTOR_TYPE_LABELS.OTRO };
    else {
      const created = await createFactor(typed || `Factor ${slots.length + 1}`);
      if (!created) return;
      slot = { type: "OTRO", key: created.key, label: created.label };
    }
    patchSettings((current) => ({ factorSlots: [...current.factorSlots.slice(0, position), slot, ...current.factorSlots.slice(position)] }));
    toast.success(`Factor «${slot.label}» agregado a la homologación.`, { description: "Escribe el factor de cada comparable en su columna; el FRe los multiplica." });
  };
  const removeFactor = (index: number) => {
    const slot = slotsNow()[index];
    if (!slot || slot.type === "SUPERFICIE") return;
    patchSettings((current) => ({ factorSlots: current.factorSlots.filter((item) => factorKey(item) !== factorKey(slot)) }));
    toast.success(`Factor «${slot.label}» quitado de la homologación.`, { description: "Lo capturado se conserva: Ctrl+Z o «Deshacer» del cálculo lo regresa." });
  };
  const homologationTable = marketHomologationTableId(type);
  // Read as they are when a row of the boxes is added or taken out.
  const boxSettings = () => session.current?.view.settings ?? liveSettings;
  const statisticRows = () => {
    const settings = boxSettings();
    return settings ? statisticBoxRows({
      choice: printedStatisticsOf(settings),
      rowKey: marketStatisticRowKey,
      onChange: (printedStatistics) => patchSettings({ printedStatistics }),
      current: () => printedStatisticsOf(boxSettings() ?? settings),
    }) : null;
  };
  const marketBoxRows: Partial<CaptureHeaderRename> = {
    // Its figures say their formula when entered, as Ingresos' do (video 9.3, 25:08), with the market as it is then.
    boxFormula: (rowKey) => {
      const settings = boxSettings();
      if (!calculation || !settings) return null;
      const input = toMarketEngineInput({ settings, comparables: calculation.comparables });
      const trace = new Trace();
      if (input.ok) computeMarketApproach(input.input, marketEngineConfig(settings, calculation.precision), trace);
      const choice = printedStatisticsOf(settings);
      return marketBoxFormula(rowKey, input.ok ? trace : null, {
        ...marketPageLabels(settings.comparableType, goods),
        extra: (key) => choice.extra?.find((item) => item.id === key)?.label ?? null,
      });
    },
    boxRowOptions: () => {
      const settings = boxSettings();
      return [
        ...(!settings || writesAdditionalAmount(settings) ? [] : [{
          key: "adicional",
          label: "Monto adicional a considerar",
          group: "Del cálculo",
          run: () => {
            patchSettings({ additionalAmountInCalculation: true, showAdditionalAmount: true });
            return ADDITIONAL_AMOUNT_ROW;
          },
        }]),
        ...(statisticRows()?.boxRowOptions() ?? []),
      ];
    },
    boxRowRemove: (rowKey) => {
      const settings = boxSettings();
      if (rowKey !== ADDITIONAL_AMOUNT_ROW || !settings) return statisticRows()?.boxRowRemove(rowKey) ?? null;
      const { additionalAmountInCalculation, showAdditionalAmount } = settings;
      patchSettings({ additionalAmountInCalculation: false, showAdditionalAmount: false });
      return {
        message: "El monto adicional ya no entra al cálculo.",
        undo: () => patchSettings({ additionalAmountInCalculation: additionalAmountInCalculation ?? true, showAdditionalAmount: showAdditionalAmount ?? true }),
      };
    },
    // As the panel shows them now: the eye of the row says whether it prints.
    boxRowShown: (rowKey) => (rowKey === ADDITIONAL_AMOUNT_ROW && liveSettings
      ? { shown: printsAdditionalAmount(liveSettings), set: (shown) => patchSettings({ showAdditionalAmount: shown }) }
      : null),
  };
  useCaptureColumns(homologationTable, {
    handles: (columnId) => factorAt(columnId) >= 0 || fieldAt(homologationTable, columnId) !== null,
    rename: (columnId, label) => {
      const index = factorAt(columnId);
      if (index >= 0) patchSettings((current) => ({ factorSlots: current.factorSlots.map((item, position) => (position === index ? { ...item, label } : item)) }));
      const field = fieldAt(homologationTable, columnId);
      if (field) renameField(field, label);
    },
    // The surface factor, the FRe and the homologated value are the homologation; the rest may go.
    removable: (columnId) => {
      const index = factorAt(columnId);
      if (index >= 0) return slotsNow()[index].type !== "SUPERFICIE";
      return ["col-2", "col-3", "col-4"].includes(columnId.toLowerCase()) || fieldAt(homologationTable, columnId) !== null;
    },
    takesRemoval: (columnId) => factorAt(columnId) >= 0 || fieldAt(homologationTable, columnId) !== null,
    remove: (columnId) => {
      const index = factorAt(columnId);
      if (index >= 0) removeFactor(index);
      const field = fieldAt(homologationTable, columnId);
      if (field) toggleLinked("homologacion", field, false);
    },
    takesInsert: (after) => after !== null && (after.toLowerCase() === "col-4" || factorAt(after) >= 0),
    insert: (after, name, columnId) => void addFactor(after, name, columnId),
    // The statistics and the additional amount are rows of its boxes (video 9.2, 33:05).
    ...marketBoxRows,
    linkable: () => linkableFields("homologacion"),
    link: (key) => toggleLinked("homologacion", key),
  });
  const comparablesTable = marketTableId(type, "caracteristicas");
  useCaptureColumns(comparablesTable, {
    handles: (columnId) => fieldAt(comparablesTable, columnId) !== null,
    rename: (columnId, label) => {
      const field = fieldAt(comparablesTable, columnId);
      if (field) renameField(field, label);
    },
    // The reference and the location name the comparable; the rest may go.
    removable: (columnId) => !["col-1", "col-2"].includes(columnId.toLowerCase()),
    takesRemoval: (columnId) => fieldAt(comparablesTable, columnId) !== null,
    remove: (columnId) => {
      const field = fieldAt(comparablesTable, columnId);
      if (field) toggleLinked("caracteristicas", field, false);
    },
    linkable: () => linkableFields("caracteristicas"),
    link: (key) => toggleLinked("caracteristicas", key),
  });
  const offersTable = marketTableId(type, "ofertas");
  useCaptureColumns(offersTable, {
    handles: (columnId) => fieldAt(offersTable, columnId) !== null,
    rename: (columnId, label) => {
      const field = fieldAt(offersTable, columnId);
      if (field) renameField(field, label);
    },
    // The reference, the area and the offer are captured here; the rest may go.
    removable: (columnId) => !["col-1", "col-5", "col-6"].includes(columnId.toLowerCase()),
    takesRemoval: (columnId) => (liveSettings?.linkedColumns?.ofertas ?? []).some((key) => linkedColumnId(key) === columnId.toLowerCase()),
    remove: (columnId) => {
      const field = fieldAt(offersTable, columnId);
      if (field) toggleLinked("ofertas", field, false);
    },
    linkable: () => linkableFields("ofertas"),
    link: (key) => toggleLinked("ofertas", key),
  });

  if (loadError) {
    return <p className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">{loadError}</p>;
  }
  if (!calculation || !draft || !liveSettings) {
    return (
      <div className="flex items-center gap-2 rounded-lg border p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Cargando el enfoque de mercado…
      </div>
    );
  }

  const { comparables } = calculation;
  const result = live?.result ?? null;
  const stats = result?.homologation.stats;
  const complete = comparables.filter(isComparableComplete).length;
  const setDraftField = (key: keyof SettingsDraft) => (event: { target: { value: string } }) =>
    setDraft((current) => (current ? { ...current, [key]: event.target.value } : current));
  const editingComparable = editing === "nuevo" ? null : editing;
  const today = todayInMexico();
  const basis = homologationBasisOf(liveSettings);
  const againstBase = basis === "LOTE_TIPO";
  const fields = characteristicFieldsOf(liveSettings);
  // The characteristics the appraiser added to the market: a pasted listing fills them too (A7).
  const ownColumns = fields.filter((field) => !isBuiltinCharacteristic(field.key) && !field.hidden).map((field) => ({ key: field.key, label: field.label }));
  // Where each datum sits in the tables of the page (market-document.ts): it is typed there.
  const captureAt = marketCaptureColumns({ settings: liveSettings, comparables });
  // The value's bar under the table of the adopted value: «Valor comparativo» with its rounding as an option of its own.
  const valueAt = { table: captureAt.adopted.table, box: "valor.valor" };
  // Its formula, read in the bar when it is entered (video 9.3, 25:08), from the market as it shows now.
  const valueTrace = new Trace();
  const valueInput = toMarketEngineInput({ settings: liveSettings, comparables });
  if (valueInput.ok) computeMarketApproach(valueInput.input, marketEngineConfig(liveSettings, calculation.precision), valueTrace);
  const valueFormula = marketBoxFormula("valor.valor", valueInput.ok ? valueTrace : null, marketPageLabels(liveSettings.comparableType, goods));
  const valueWithRounding = (
    <RoundingMenu
      label="valor de mercado"
      value={liveSettings.rounding === undefined ? DEFAULT_ENGINE_CONFIG.rounding.market.comparativeValue : liveSettings.rounding}
      readOnly={readOnly}
      onChange={(rounding) => patchSettings({ rounding })}
    >
      <FormulaFigure formula={valueFormula} label={marketPageLabels(liveSettings.comparableType, goods).value} className="rounded-sm bg-muted/70 px-1.5 py-1 text-right font-semibold tabular-nums" data-market-value="">{result ? money(result.value) : ""}</FormulaFigure>
    </RoundingMenu>
  );
  // Factors rated from the catalog, whose subject rating is chosen once for all comparables.
  const ratedSlots = calculation.settings.factorSlots.filter((slot) =>
    !slot.key && !COMPUTED_FACTORS.has(slot.type) && !DIRECT_FACTORS.has(slot.type) && optionsFor(catalog, slot.type).length > 0);
  // The subject's column of the characteristics starts from what the valuation has (V7.1-13): its area and, against the subject, its front and depth from here.
  const subjectDefaults: Record<string, { value: string; source: string }> = { ...props.subjectFacts };
  if (liveSettings.subjectArea) subjectDefaults.area = { value: String(liveSettings.subjectArea), source: `1. Especificaciones › ${labels.subjectArea}` };
  if (!againstBase && liveSettings.typicalFrontage) subjectDefaults.frontage = { value: String(liveSettings.typicalFrontage), source: "1. Especificaciones › Frente del sujeto" };
  if (!againstBase && liveSettings.typicalDepth) subjectDefaults.depth = { value: String(liveSettings.typicalDepth), source: "1. Especificaciones › Fondo del sujeto" };
  const unitValueOf = (comparable: ComparableDto) => (comparable.area && comparable.price ? comparable.price / comparable.area : null);
  const sortByUnitValue = (direction: 1 | -1) => {
    const sorted = [...comparables].sort((a, b) => {
      const left = unitValueOf(a);
      const right = unitValueOf(b);
      // Those without a unit value go last, in their order.
      if (left === null || right === null) return left === null ? (right === null ? 0 : 1) : -1;
      return (left - right) * direction;
    });
    void reorderComparables(sorted.map((item) => item.id), `Comparables ordenados por $${perUnit} de ${direction === 1 ? "menor a mayor" : "mayor a menor"}.`);
  };
  // Characteristics added in the cards before they were shared with the market: the appraiser brings them into the table.
  const notShared = comparables.reduce((sum, comparable) => sum + unsharedAttributes(fields, comparable.attributes).length, 0);
  // The card shows under «Características agregadas» only what is not a characteristic of the market: the rest is in its list.
  const cardOf = (comparable: ComparableDto): ComparableDto => ({ ...comparable, attributes: unsharedAttributes(fields, comparable.attributes) });
  const shareAttributes = () => {
    const current = session.current;
    if (!current) return;
    let list = characteristicFieldsOf(current.view.settings);
    let count = 0;
    const changed: ComparableDto[] = [];
    for (const comparable of current.view.comparables.filter((item) => unsharedAttributes(list, item.attributes).length)) {
      const shared = sharedCharacteristics(list, comparable, () => newFieldKey(++count));
      list = shared.fields;
      changed.push(shared.comparable);
    }
    patchSettings({ characteristicFields: list });
    for (const target of changed) changeComparable(target, () => target, { record: false });
  };

  // Where each part of the capture sits: right above the table it sets, in the order of the appraiser's Excel (video 8.10).
  const tableOf = (name: "oferta" | MarketLinkTable) => marketTableId(type, name);
  const statisticsChoice = printedStatisticsOf(liveSettings);
  const homologatedValues = result?.homologation.comparables.map((row) => row.homologatedUnitValue) ?? [];
  const specLabelOf = (key: keyof typeof SPEC_LABEL_KEYS, fallback: string) => specLabel(liveSettings, key, fallback);
  const renameSpec = (key: keyof typeof SPEC_LABEL_KEYS, label: string) =>
    patchSettings((current) => {
      const { [SPEC_LABEL_KEYS[key]]: _previous, ...rest } = current.fieldLabels ?? {};
      return { fieldLabels: label.trim() ? { ...rest, [SPEC_LABEL_KEYS[key]]: label.trim() } : rest };
    });

  return (
    <section
      ref={panelRef}
      // Focusable from code only: after a deletion the focus waits here, so Ctrl+Z is the panel's.
      tabIndex={-1}
      className="grid gap-3 outline-none empty:hidden"
      aria-label={`${labels.title} · ${comparableTypeLabel(type, goods)}`}
      data-comparable-type={type}
      onKeyDown={(event) => {
        const current = snapshot();
        if (current) history.onKeyDown(event, current);
      }}
    >
      {/* On «Configuración de la sección»: what is done with the calculation, and what it configures that is not a table of the dictamen. */}
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "after" }} fallback>
        <span className="inline-flex flex-wrap items-center gap-1">
          {savingSettings ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Guardando" /> : null}
          <ConfigHint label="Cómo se captura este mercado">
            <span data-market-strip-note="">
              Todo se captura abajo, en el bloque de este mercado y en el orden de tu formato: nivel de oferta, comparables, características, datos de la oferta,
              datos del sujeto, homologación y valores. Las celdas en blanco son tuyas y las grises las calcula el sistema.
              {type === "TERRENO_VENTA" ? " El enfoque de costos toma el valor de este mercado de terrenos para el terreno." : null}
            </span>
          </ConfigHint>
          {!readOnly ? (
            <span className="inline-flex flex-wrap items-center gap-1" role="group" aria-label="Deshacer y rehacer del cálculo">
              <Button type="button" size="xs" variant="ghost" disabled={!history.canUndo} title="Deshacer el último cambio del cálculo (Ctrl+Z)" onClick={() => { const current = snapshot(); if (current) history.undo(current); }}>
                <Undo2 data-icon="inline-start" /> {CALCULATION_UNDO_LABEL}
              </Button>
              <Button type="button" size="xs" variant="ghost" disabled={!history.canRedo} title="Rehacer (Ctrl+Y)" onClick={() => { const current = snapshot(); if (current) history.redo(current); }}>
                <Redo2 data-icon="inline-start" /> {CALCULATION_REDO_LABEL}
              </Button>
              {props.onRemoveMarket ? (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="text-destructive"
                  disabled={props.removeLocked}
                  title={props.removeLocked ? "Es el único mercado de la sección: agrega otro para poder quitar este, o apaga «Agregar al informe valuatorio»." : undefined}
                  data-remove-market=""
                  onClick={() => props.onRemoveMarket?.(type, calculation)}
                >
                  <Trash2 data-icon="inline-start" /> Quitar este mercado
                </Button>
              ) : null}
            </span>
          ) : null}
        </span>
      </CaptureSlot>
      <CaptureSlot at={{ table: SECTION_CONFIG_SLOT, part: "before" }} fallback>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs" data-market-config="">
          {/* The precision is chosen in Carátula › Configuración del avalúo; here it is only said (video 7.4, 00:00). */}
          <CalculationPrecisionSummary precision={calculation.precision} />
          <label className="flex items-center gap-1.5">
            <Checkbox
              checked={liveSettings.showHomologationTable !== false}
              disabled={readOnly}
              onCheckedChange={(checked) => patchSettings({ showHomologationTable: checked === true })}
            />
            Imprimir la tabla de homologación en el dictamen
            <ConfigHint label="Qué pasa al no imprimir la homologación">
              Sin ella, los datos de los comparables, las estadísticas y el valor sí se imprimen, y la memoria de cálculo la conserva.
            </ConfigHint>
          </label>
        </div>
      </CaptureSlot>

      {calculation.locked ? (
        <p className="text-sm text-muted-foreground">El avalúo está concluido: el cálculo es de solo lectura.</p>
      ) : null}

      {/* 1. The offer level, a subbloque of the dictamen of its own (video 9.3, 17:28): what is configured is not in it. */}
      <CaptureSlot at={{ table: tableOf("oferta"), part: "before" }} fallback>
        <MarketOfferLevel
          labels={offerLabelsOf(liveSettings)}
          mark={offerMarkOf(liveSettings)}
          intro={liveSettings.offerIntro ?? null}
          defaultIntro={defaultOfferIntro(type, goods)}
          readOnly={readOnly}
          onChange={(offer) => patchSettings({ ...offer, offerLevel: null })}
        />
      </CaptureSlot>

      {/* Over the table of the comparables: adding, importing, searching and ordering them (video 8.10, 07:54). */}
      <CaptureSlot at={{ table: tableOf("caracteristicas"), part: "before" }} fallback>
        <div className="grid gap-2" data-market-comparables-bar="">
          <div className="flex flex-wrap items-center gap-2">
            {!readOnly ? (
              <>
                {/* V8.12: «Pegar anuncio» is one way to add a comparable, inside «Agregar comparable». */}
                <AddComparableMenu
                  key={type}
                  valuationId={valuationId}
                  type={type}
                  priceLabel={priceLabel}
                  pasteListing={ai.enabled}
                  columns={ownColumns}
                  onByHand={() => { setPrefill(null); setEditing("nuevo"); }}
                  onListing={(reading, listingText, images) => { setPrefill({ reading, listingText, images }); setEditing("nuevo"); }}
                />
                <ImportComparablesDialog scope={{ kind: "valuation", valuationId, type, onImported: applyServerState }} />
              </>
            ) : null}
            {/* AI annex 1.1, point 3: the comparables with AI of the valuation, «n de 25», in sight where they are added. */}
            {ai.enabled ? <AiQuotaCounter valuationId={valuationId} /> : null}
            {/* Searching only reads: a concluded valuation can still look, but not add. */}
            <Button type="button" size="sm" variant="outline" onClick={() => setSearchOpen(true)} data-search-open="">
              <Search data-icon="inline-start" /> Buscar comparables
            </Button>
            {comparables.length ? (
              <a className={cn(buttonVariants({ variant: "ghost", size: "sm" }))} href={`/api/avaluos/${valuationId}/mercado/comparables/exportar?tipo=${type}`} download>
                <FileDown data-icon="inline-start" /> Exportar Excel
              </a>
            ) : null}
            {comparables.length ? (
              <ComparableReviewDialog
                valuationId={valuationId}
                // V8.13 (13:04): the market it is opened from goes first.
                type={type}
                onStatuses={(statuses) => setReviewThresholds((current) => ({ ...current, statuses }))}
                // A reviewer saves the review though the rest is read-only; a concluded valuation keeps it as it was.
                readOnly={!(props.canReview ?? !props.readOnly) || Boolean(calculation.locked)}
                // The review changes no calculation; the panel only shows the new state.
                onReviewed={(comparableId, review) => {
                  const patch = (state: MarketCalculationDto) => ({
                    ...state,
                    comparables: state.comparables.map((item) => (item.id === comparableId ? { ...item, review } : item)),
                  });
                  session.current?.patchStored(patch);
                }}
              />
            ) : null}
            {!readOnly && comparables.length > 1 ? (
              <span className="ml-auto flex flex-wrap items-center gap-1 text-xs">
                <Button type="button" size="sm" variant="ghost" title="Ordenar los comparables por su valor unitario, de menor a mayor" onClick={() => sortByUnitValue(1)}>
                  <ArrowUpNarrowWide data-icon="inline-start" /> Ordenar por ${perUnit} ↑
                </Button>
                <Button type="button" size="sm" variant="ghost" title="Ordenar los comparables por su valor unitario, de mayor a menor" onClick={() => sortByUnitValue(-1)}>
                  <ArrowDownWideNarrow data-icon="inline-start" /> Ordenar por ${perUnit} ↓
                </Button>
              </span>
            ) : null}
          </div>
          {complete < MIN_COMPARABLES ? (
            <span className="flex items-center gap-1 text-xs text-highlight-strong">
              <AlertTriangle className="size-3.5" /> El dictamen lleva al menos {MIN_COMPARABLES} comparables completos ({complete} de {MIN_COMPARABLES}).
            </span>
          ) : null}
          {!comparables.length ? (
            <p className="text-sm text-muted-foreground">Sin comparables todavía: agrégalos aquí y sus datos aparecen en las tablas de abajo.</p>
          ) : null}
        </div>
      </CaptureSlot>

      {/* «Ver ficha» and «Eliminar» at the end of each comparable's row, with its warnings (video 8.10, 11:13). */}
      {comparables.map((comparable, index) => {
        const row = captureAt.characteristics.rows[index];
        if (!row) return null;
        // Warnings only: the appraiser's judgement decides whether the comparable stays.
        const warnings = comparableWarnings(
          { ...comparable, hasScreenshot: Boolean(comparable.screenshot) },
          {
            type, subjectArea: liveSettings.subjectArea, today,
            builtAreaTolerance: reviewThresholds.builtAreaTolerance,
            offerMaxAgeMonths: comparable.validityMonths ?? reviewThresholds.offerMaxAgeMonths,
          },
        );
        return (
          <CaptureSlot key={comparable.id} at={{ table: captureAt.characteristics.table, row }}>
            <ComparableRowActions
              comparable={comparable}
              first={index === 0}
              last={index === comparables.length - 1}
              warnings={warnings.map((warning) => warning.message)}
              status={reviewStatusOf(comparable.review?.status ?? "POR_REVISAR", reviewThresholds.statuses, comparable.review)}
              readOnly={readOnly}
              onOpen={() => setEditing(comparable)}
              onMove={(by) => {
                const ids = comparables.map((item) => item.id);
                const [moved] = ids.splice(index, 1);
                ids.splice(index + by, 0, moved);
                void reorderComparables(ids, "Orden de los comparables guardado.", comparable.id);
              }}
              onDelete={() => confirmDeleteComparable({
                title: `¿Eliminar el comparable ${comparable.reference}?`,
                description: "Se quita de este mercado con sus factores y sus renglones del dictamen. Puedes regresarlo con «Deshacer» en el aviso, "
                  + "con «Deshacer» del cálculo o con Ctrl+Z.",
                confirmLabel: "Eliminar comparable",
                onConfirm: () => void removeComparable(comparable),
              })}
            />
          </CaptureSlot>
        );
      })}

      {/* The sheet of characteristics of the subject and the comparables, between the comparables and their offers (video 8.10, 11:40). */}
      <CaptureSlot at={{ table: tableOf("ofertas"), part: "before" }} fallback>
        <details className="group grid gap-2 rounded-md border bg-background p-2" open={comparables.length > 0} data-characteristics-sheet="">
          <summary className="cursor-pointer text-sm font-semibold" data-characteristics-title="">
            <DisclosureChevron className="mr-1.5 inline-block align-[-3px]" />
            Características del sujeto y los comparables
            <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
              No se imprime como tabla.
              <ConfigHint label="Para qué es esta tabla">
                El dictamen imprime la línea de cada comparable en «Características» de la tabla de comparables. Es la lista de datos de sus fichas.
              </ConfigHint>
            </span>
          </summary>
          {comparables.length && notShared && !readOnly ? (
            <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-unshared-attributes="">
              Hay {notShared} {notShared === 1 ? "característica agregada" : "características agregadas"} solo en las fichas.
              <Button type="button" size="sm" variant="outline" onClick={shareAttributes}>Pasarlas a esta tabla</Button>
            </p>
          ) : null}
          <MarketCharacteristicsTable
            fields={fields}
            defaults={!liveSettings.characteristicFields}
            comparables={comparables}
            subject={liveSettings.subjectCharacteristics ?? {}}
            readOnly={readOnly}
            subjectDefaults={subjectDefaults}
            formulaScope={type}
            onFields={(update: FieldsUpdate) => patchSettings((current) => ({ characteristicFields: update(characteristicFieldsOf(current)) }))}
            onSubject={(update: SubjectUpdate) => patchSettings((current) => ({ subjectCharacteristics: update(current.subjectCharacteristics ?? {}) }))}
            onComparable={changeComparable}
            onRemoveEverywhere={removeCharacteristicEverywhere}
          />
        </details>
      </CaptureSlot>

      {/* Over the homologation: what its factors need that does not print (no «Homologar», no chips: the factors are its columns). */}
      <CaptureSlot at={{ table: homologationTable, part: "before" }} fallback>
        <div className="grid gap-2" data-market-homologation-bar="">
          {type === "TERRENO_RENTA" ? <p className="text-sm font-medium" data-same-factors="">{SAME_FACTORS_AS_LAND_SALE}</p> : null}
          {/* The subject's data in one line, over the homologation they enter and whose boxes print them (video 9.3, 15:44: «la potencia… me la pueden poner acá»). */}
          <fieldset disabled={readOnly} className="flex flex-wrap items-end gap-x-3 gap-y-2 rounded-md border bg-background p-2 [&>[data-slot=field]]:w-48" onBlur={() => saveSettings()} data-market-specs="">
          {homologatesAgainstLotOrSubject(type) ? (
            <Field data-homologation-basis="">
              <FieldLabel htmlFor="market-basis" className="h-6">Homologación de acuerdo a</FieldLabel>
              <NativeSelect
                id="market-basis"
                aria-label="Homologación de acuerdo a"
                className="w-full"
                value={basis}
                onChange={(event) => patchSettings({ homologationBasis: event.target.value as HomologationBasis })}
              >
                <NativeSelectOption value="LOTE_TIPO">{PAGE_BASE_LABEL}</NativeSelectOption>
                <NativeSelectOption value="SUJETO">Sujeto</NativeSelectOption>
              </NativeSelect>
            </Field>
          ) : null}
          <SpecField label={specLabelOf("subjectArea", labels.subjectArea)} defaultLabel={labels.subjectArea} readOnly={readOnly} onRename={(label) => renameSpec("subjectArea", label)} htmlFor="market-subject-area">
            <FormulaInput id="market-subject-area" grouping value={effectiveDraft?.subjectArea ?? ""} onChange={setDraftField("subjectArea")} />
          </SpecField>
          {againstBase ? (
            <SpecField label={specLabelOf("baseArea", "Lote tipo (m²)")} defaultLabel="Lote tipo (m²)" readOnly={readOnly} onRename={(label) => renameSpec("baseArea", label)} htmlFor="market-base-area">
              <FormulaInput id="market-base-area" grouping value={draft.baseArea} onChange={setDraftField("baseArea")} />
            </SpecField>
          ) : null}
          {/* A machine has no frente nor fondo: they show only where one was already captured. */}
          {!movable || draft.typicalFrontage.trim() ? (
          <SpecField
            label={specLabelOf("frontage", againstBase ? "Frente tipo en la zona" : "Frente del sujeto")}
            defaultLabel={againstBase ? "Frente tipo en la zona" : "Frente del sujeto"}
            unit="m"
            readOnly={readOnly}
            onRename={(label) => renameSpec("frontage", label)}
            htmlFor="market-typical-frontage"
          >
            <FormulaInput id="market-typical-frontage" value={draft.typicalFrontage} onChange={setDraftField("typicalFrontage")} />
          </SpecField>
          ) : null}
          {!movable || draft.typicalDepth.trim() ? (
          <SpecField
            label={specLabelOf("depth", againstBase ? "Fondo tipo en la zona" : "Fondo del sujeto")}
            defaultLabel={againstBase ? "Fondo tipo en la zona" : "Fondo del sujeto"}
            unit="m"
            readOnly={readOnly}
            onRename={(label) => renameSpec("depth", label)}
            htmlFor="market-typical-depth"
          >
            <FormulaInput id="market-typical-depth" value={draft.typicalDepth} onChange={setDraftField("typicalDepth")} />
          </SpecField>
          ) : null}
            <Field data-surface-power="">
              <FieldLabel htmlFor="market-power" className="h-6">Potencia n</FieldLabel>
              <SurfacePowerSelect id="market-power" value={liveSettings.surfacePower} onChange={(surfacePower) => patchSettings({ surfacePower })} />
            </Field>
            <span className="pb-2">
              <ConfigHint label="Cómo entran los datos del sujeto y los factores">
                <span className="grid gap-1.5">
                  <span data-surface-formula="">{marketSurfaceFormula(liveSettings)}. La potencia n es la del cálculo del factor de superficie; en cada comparable puedes escribir otro factor en su celda.</span>
                  {homologatesAgainstLotOrSubject(type) ? <span>Homologación de acuerdo a: sujeto, directa; lote tipo, indirecta. Aplica a todos los factores.</span> : null}
                  <span>El dictamen imprime la superficie, el {againstBase ? "lote tipo" : "sujeto"}, el frente y el fondo en los recuadros de la homologación, con los nombres que les des aquí. La potencia n no se imprime.</span>
                  <span>Los campos numéricos aceptan cálculos: =5*10000.</span>
                  <span data-homologation-in-table="">
                    Los factores son las columnas bajo «Factores de homologación»: escribe sobre un encabezado para renombrarlo, inserta una columna entre ellos para agregar
                    un factor o elimínala para quitarlo. El FRe es el producto de los factores y el anexo y la memoria toman los mismos nombres.
                  </span>
                </span>
              </ConfigHint>
            </span>
            {prefilled ? (
              <p className="basis-full text-xs text-muted-foreground" data-subject-area-prefilled="">
                Superficie tomada de la superficie {isLandComparableType(type) ? "de terreno" : "construida"} del avalúo; puedes cambiarla.
              </p>
            ) : null}
            {againstBase && !draft.baseArea ? <p className="basis-full text-xs text-highlight-strong">Sin lote tipo, el factor de superficie usa el sujeto.</p> : null}
          </fieldset>
          {ratedSlots.length ? (
            <div className="grid gap-2 rounded-md border bg-background p-2">
              <p className="text-xs text-muted-foreground">Calificación del sujeto: se elige una vez y cada comparable elige la suya en la tabla; el factor se calcula solo.</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {ratedSlots.map((slot) => (
                  <Field key={slot.type}>
                    <FieldLabel htmlFor={`subject-rating-${slot.type}`} className="text-xs">{slot.label}</FieldLabel>
                    <NativeSelect
                      id={`subject-rating-${slot.type}`}
                      className="w-full"
                      disabled={readOnly}
                      value={slot.subjectOption ?? ""}
                      onChange={(event) => patchSettings({ factorSlots: liveSettings.factorSlots.map((item) =>
                        !item.key && item.type === slot.type ? { ...item, subjectOption: event.target.value || null } : item),
                      })}
                    >
                      <NativeSelectOption value="">Sin elegir</NativeSelectOption>
                      {optionsFor(catalog, slot.type).map((option) => (
                        <NativeSelectOption key={option.label} value={option.label}>{option.label} ({option.value})</NativeSelectOption>
                      ))}
                    </NativeSelect>
                  </Field>
                ))}
              </div>
            </div>
          ) : null}
          {liveSettings.showHomologationTable === false ? (
            <p className="text-xs text-muted-foreground" data-homologation-hidden="">
              La tabla de homologación no se imprime en el dictamen; los datos de los comparables, las estadísticas y el valor sí. La memoria de cálculo la conserva.
            </p>
          ) : null}
        </div>
      </CaptureSlot>
      <MarketHomologationCapture
        at={captureAt.homologation}
        comparables={comparables}
        slots={calculation.settings.factorSlots}
        result={result}
        catalog={catalog}
        readOnly={readOnly}
        settings={liveSettings ?? calculation.settings}
        onFigure={(comparable, figure, typed) => patchSettings((current) => withMarketFigure(current, comparable.id, figure, typed))}
        onFactors={changeComparable}
        onInvalid={(message) => toast.error(message)}
        decimals={factorDecimals(calculation.precision)}
        surfaceFormulas={surfaceFactorFormulas({ settings: liveSettings, comparables }, calculation.precision)}
      />

      {/* Under the boxes of the homologation: the range of the adopted value and what it warns. Its statistics, the value
          and the additional amount are rows of those boxes (video 9.2, 33:05). */}
      <CaptureSlot at={valueAt}>{result ? valueWithRounding : null}</CaptureSlot>
      <StatisticFormulas
        choice={statisticsChoice}
        table={homologationTable}
        rowKey={marketStatisticRowKey}
        text={(key) => {
          const extra = statisticsChoice.extra?.find((item) => item.id === key);
          return (extra && stats ? extraStatisticText(extra, stats, homologatedValues) : null) ?? "—";
        }}
        readOnly={readOnly}
        onChange={(printedStatistics) => patchSettings({ printedStatistics })}
      />
      <CaptureSlot at={{ table: homologationTable, box: ADDITIONAL_AMOUNT_ROW }}>
        <fieldset disabled={readOnly} onBlur={() => saveSettings()} data-additional-amount="">
          <FormulaInput
            id="market-additional"
            grouping
            aria-label="Monto adicional a considerar ($)"
            className="h-6 w-32 text-right tabular-nums"
            value={draft.additionalAmount}
            placeholder="0"
            onChange={setDraftField("additionalAmount")}
          />
        </fieldset>
      </CaptureSlot>
      <CaptureSlot at={{ table: homologationTable, part: "after" }} fallback>
        <div className="grid gap-1 empty:hidden" data-market-values="">
          {result && stats ? (
            <p className="text-sm">
              <span className="text-muted-foreground">Rango permitido para el valor adoptado (±30 % del promedio y la mediana): </span>
              <span className="tabular-nums">{money(result.adoptedLimits.min)} – {money(result.adoptedLimits.max)}</span>
              {stats.dispersion > 1.25 ? (
                <span className="ml-3 text-highlight-strong" data-dispersion="final">Dispersión final {stats.dispersion.toFixed(2)} (los libros recomiendan menos de 1.25)</span>
              ) : null}
            </p>
          ) : live?.reason ? (
            <p className="text-sm text-muted-foreground">{goodsMarketReason(live.reason, type, goods)}</p>
          ) : null}
          {result?.adoptedOutsideLimits ? (
            <p role="alert" className="flex items-center gap-1 text-sm font-medium text-destructive" data-adopted-outside="">
              <AlertTriangle className="size-3.5 shrink-0" /> {ADOPTED_VALUE_OUTSIDE_MESSAGE}
            </p>
          ) : null}
          {/* The adopted value is typed in its box under the table; while that box is not there (no result yet), here. */}
          <fieldset disabled={readOnly} onBlur={() => saveSettings()}>
            <CaptureSlot at={captureAt.adopted} fallback>
              <Field className="max-w-xs" data-adopted-field="">
                <FieldLabel htmlFor="market-adopted" className="sr-only">{labels.adopted}</FieldLabel>
                <FormulaInput
                  id="market-adopted"
                  grouping
                  disabled={readOnly}
                  aria-label={labels.adopted}
                  title={`${labels.adopted}: el único valor que escribes tú entre los que calcula el sistema. Vacío, el promedio homologado.`}
                  value={draft.adoptedUnitValue}
                  placeholder={stats ? `Promedio: ${money(stats.mean)}` : labels.adopted}
                  data-adopted-input=""
                  // Saved as typed: the field is always free to be retyped or cleared; only concluding waits for a value within the range.
                  // The one cell typed among the automated ones, in a colour of its own and wide enough for the whole figure
                  // (video 8.13, 04:14: «no aparece el dato completo… resálteme dónde se pone el valor a utilizar»).
                  className={cn(
                    "h-8 w-36 min-w-32 border-2 border-highlight-strong bg-highlight/15 text-right font-semibold tabular-nums",
                    result?.adoptedOutsideLimits && "border-destructive focus-visible:ring-destructive/30",
                  )}
                  onChange={setDraftField("adoptedUnitValue")}
                  onBlur={() => saveSettings()}
                />
              </Field>
            </CaptureSlot>
          </fieldset>
        </div>
      </CaptureSlot>

      {/* Right under the homologation table and its notes, before its values: where the dictamen prints it (video 8.13, 02:02). */}
      <CaptureSlot at={{ table: captureAt.adopted.table, part: "notes" }} fallback>
        <FactorJustificationCapture
          key={liveSettings.comparableType}
          memoryKey={`${valuationId}:${liveSettings.comparableType}`}
          readOnly={readOnly}
          filled={Boolean(draft.justification.trim()) || comparables.some((comparable) => comparable.factorJustification?.trim())
            || Object.values(liveSettings.factorJustifications ?? {}).some((text) => text.trim())}
          shown={liveSettings.showFactorJustification !== false}
          onShownChange={(shown) => patchSettings({ showFactorJustification: shown })}
        >
          <fieldset disabled={readOnly} className="grid gap-3" onBlur={() => saveSettings()}>
            <Field>
              <FieldLabel htmlFor="market-justification">Texto general (opcional)</FieldLabel>
              <Textarea id="market-justification" rows={2} className="bg-background" value={draft.justification} onChange={setDraftField("justification")} />
            </Field>
          </fieldset>
          {/* By comparable or by factor, as each appraiser works it (video 9.5, 04:20: «si lo quieren manejar por factor o por comparables»). */}
          <fieldset disabled={readOnly} className="flex flex-wrap items-center gap-3 text-xs" data-justification-by="">
            <legend className="sr-only">Escribir la justificación</legend>
            <span className="text-muted-foreground">Escribirla:</span>
            {([["comparable", "Por comparable"], ["factor", "Por factor"]] as const).map(([value, text]) => (
              <label key={value} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`justification-by-${liveSettings.comparableType}`}
                  value={value}
                  className="accent-primary"
                  checked={(liveSettings.justificationBy === "factor" ? "factor" : "comparable") === value}
                  onChange={() => patchSettings({ justificationBy: value === "factor" ? "factor" : null })}
                />
                {text}
              </label>
            ))}
          </fieldset>
          {liveSettings.justificationBy === "factor" ? liveSettings.factorSlots.map((slot) => (
            <FactorSlotJustification
              key={`${factorKey(slot)}:${liveSettings.factorJustifications?.[factorKey(slot)] ?? ""}`}
              name={factorSlotName(slot)}
              text={liveSettings.factorJustifications?.[factorKey(slot)] ?? ""}
              readOnly={readOnly}
              onCommit={(text) => patchSettings((settings) => ({ factorJustifications: withJustificationLabel(settings.factorJustifications, factorKey(slot), text, 2000) }))}
            />
          )) : comparables.map((comparable) => (
            <ComparableJustification
              key={`${comparable.id}:${comparable.factorJustification ?? ""}`}
              comparable={comparable}
              readOnly={readOnly}
              label={liveSettings.justificationLabels?.[comparable.id] ?? ""}
              onLabel={(label) => patchSettings((settings) => ({ justificationLabels: withJustificationLabel(settings.justificationLabels, comparable.id, label) }))}
              onCommit={(factorJustification) => changeComparable(comparable, (current) => ({ ...current, factorJustification }))}
            />
          ))}
        </FactorJustificationCapture>
      </CaptureSlot>

      {/* Each comparable in its rows of the tables of the dictamen: where it is, its surface and its offer are typed there. */}
      {comparables.map((comparable, index) => (
        <Fragment key={comparable.id}>
          <CaptureSlot at={{ table: captureAt.characteristics.table, row: captureAt.characteristics.rows[index], column: captureAt.characteristics.location }}>
            <CommitCell
              ariaLabel={`Ubicación, comparable ${comparable.reference}`}
              className={CAPTURE_TEXT_CELL}
              disabled={readOnly}
              // Each comparable has its own address: «Copiar valor a toda la columna» never writes one over the others (V8.11).
              noFill
              value={comparable.location}
              // Cut where its column ends: the whole address shows on hover and on entering the cell.
              title={comparable.location}
              onCommit={(text) => {
                // A comparable is known by where it is: an emptied cell keeps the one it had.
                if (text.trim()) changeComparable(comparable, (current) => ({ ...current, location: text.trim() }));
              }}
            />
          </CaptureSlot>
          <CaptureSlot at={{ table: captureAt.characteristics.table, row: captureAt.characteristics.rows[index], column: captureAt.characteristics.text }}>
            <CommitCell
              ariaLabel={`Texto libre de características, comparable ${comparable.reference}`}
              className={CAPTURE_TEXT_CELL}
              disabled={readOnly}
              value={comparable.characteristicsText ?? ""}
              placeholder={characteristicsLine(comparable, fields) || "Sus características, de la hoja 2.1"}
              // The line is cut where its column ends (video obs1): whole on hover, with what the field does.
              title={`${comparable.characteristicsText?.trim() || characteristicsLine(comparable, fields)}\n\nEn gris, la línea que arma el sistema con la hoja de características (2.1). Escribe aquí un texto libre para imprimirlo en su lugar; vacío, vuelve la línea.`}
              noFill
              onCommit={(text) => changeComparable(comparable, (current) => ({ ...current, characteristicsText: text.trim() || null }))}
            />
          </CaptureSlot>
          {([["area", captureAt.offers.area], ["price", captureAt.offers.price]] as const).map(([key, column]) => (
            <CaptureSlot key={key} at={{ table: captureAt.offers.table, row: captureAt.offers.rows[index], column }}>
              <ComparableCharacteristicCell
                comparable={comparable}
                field={fields.find((field) => field.key === key) ?? { key, label: key === "area" ? "Superficie" : labels.price }}
                readOnly={readOnly}
                numberText={(text) => characteristicNumberText(text, thousandsSeparator)}
                className={cn(CAPTURE_TEXT_CELL, "text-right")}
                place="ofertas"
                onComparable={changeComparable}
              />
            </CaptureSlot>
          ))}
        </Fragment>
      ))}

      {editing ? (
        <ComparableDialog
          key={editingComparable?.id ?? "nuevo"}
          open
          onOpenChange={(open) => { if (!open) { setEditing(null); setPrefill(null); } }}
          prefill={prefill?.reading.values}
          prefillColumns={prefill?.reading.columns}
          listingEvidence={prefill?.reading}
          listingText={prefill?.listingText}
          initialImages={prefill?.images}
          comparable={editingComparable ? cardOf(comparables.find((item) => item.id === editingComparable.id) ?? editingComparable) : null}
          characteristicFields={fields}
          fieldLabels={cardFieldLabels(liveSettings)}
          onRenameField={readOnly ? undefined : renameField}
          comparableType={type}
          unitLabel={priceLabel}
          readOnly={readOnly}
          onSubmit={(values, pending, mergeInto) => submitComparable(editingComparable, values, pending, mergeInto)}
          onUploadPhoto={async (file) => {
            if (editingComparable) await run(() => api.market.uploadPhoto(valuationId, type, editingComparable.id, file), "Fotografía agregada");
          }}
          onRemovePhoto={async (photoId) => {
            if (editingComparable) await run(() => api.market.deletePhoto(valuationId, type, editingComparable.id, photoId));
          }}
          onFramePhoto={async (photoId, framing) => {
            if (editingComparable) await run(() => api.market.framePhoto(valuationId, type, editingComparable.id, photoId, framing), "Encuadre de la fotografía guardado");
          }}
          onSetMainPhoto={async (photoId) => {
            if (editingComparable) await run(() => api.market.setMainPhoto(valuationId, type, editingComparable.id, photoId), "Foto principal elegida: es la de su ficha");
          }}
          onUploadScreenshot={async (file) => {
            if (editingComparable) await run(() => api.market.uploadScreenshot(valuationId, type, editingComparable.id, file), "Pantalla de referencia guardada");
          }}
          onRemoveScreenshot={async () => {
            if (editingComparable) await run(() => api.market.deleteScreenshot(valuationId, type, editingComparable.id));
          }}
          onCheckDuplicates={(probe) => api.market.duplicates(valuationId, probe)}
          onReuse={(comparableId) => run(() => api.market.reuseComparable(valuationId, type, comparableId), "Comparable existente agregado. Califica sus factores.")}
          defaultValidityMonths={calculation.comparableValidityMonths}
          valuationDate={calculation.valuationDate}
          // A market of the valuation is of real estate: its cards are never a machine's.
          comparableClass="INMUEBLE"
          attributeNames={[...new Set(comparables.flatMap((item) => (item.attributes ?? []).map((attribute) => attribute.name)))]}
          attributesHint="Lo que agregues aquí se vuelve una característica de este mercado: aparece en todas sus fichas y en la tabla 2.1, y se imprime. Una superficie con su nombre («Sup. común», 12) se imprime en m²."
        />
      ) : null}
      <SearchComparablesDialog
        key={type}
        valuationId={valuationId}
        type={type}
        readOnly={readOnly}
        onAdded={applyServerState}
        googleMaps={props.googleMaps}
        open={searchOpen}
        onOpenChange={setSearchOpen}
        trigger={false}
        marketFolios={comparables.map((comparable) => comparable.folio)}
      />
    </section>
  );
}

const subscribeToNothing = () => () => {};

/**
 * How far down the editor was while this market's panel was open, kept for
 * the tab (V8.2): after changing the view or reloading, the editor goes back
 * there once the page is tall enough, unless the appraiser scrolls first.
 */
function useKeptEditorScroll(root: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const scroller = root.current?.closest<HTMLElement>("#valuation-form");
    if (!scroller) return;
    const target = storedMarketScroll(sessionStore(), key);
    let restoring = target !== null;
    let frame = 0;
    const started = performance.now();
    const stopRestoring = () => { restoring = false; };
    // The panel and its pages load a moment after: try for a few seconds, until the editor can scroll that far.
    const restore = () => {
      if (!restoring || target === null) return;
      if (scroller.scrollHeight - scroller.clientHeight >= target - 2) {
        scroller.scrollTop = target;
        restoring = false;
        return;
      }
      if (performance.now() - started > 4000) { restoring = false; return; }
      frame = window.requestAnimationFrame(restore);
    };
    frame = window.requestAnimationFrame(restore);
    let pending = 0;
    const keep = () => {
      if (restoring || pending) return;
      pending = window.requestAnimationFrame(() => {
        pending = 0;
        storeMarketScroll(sessionStore(), key, scroller.scrollTop);
      });
    };
    scroller.addEventListener("scroll", keep, { passive: true });
    // The appraiser moving the page himself wins over the restore.
    for (const event of ["wheel", "touchstart", "keydown", "pointerdown"] as const) scroller.addEventListener(event, stopRestoring, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(pending);
      scroller.removeEventListener("scroll", keep);
      for (const event of ["wheel", "touchstart", "keydown", "pointerdown"] as const) scroller.removeEventListener(event, stopRestoring);
    };
  }, [root, key]);
}

/** "Comparable 1" and its text; sent when the appraiser leaves the field. */
/** The names of the justifications with this one written; emptied, it prints «Comparable N» again (and a factor's text goes). */
function withJustificationLabel(labels: Record<string, string> | undefined, comparableId: string, label: string, max = 80): Record<string, string> {
  const { [comparableId]: _previous, ...others } = labels ?? {};
  return label.trim() ? { ...others, [comparableId]: label.trim().slice(0, max) } : others;
}

/** One factor's justification, under its name in the homologation («Negociación»); sent when the appraiser leaves it. */
function FactorSlotJustification(props: { name: string; text: string; readOnly: boolean; onCommit: (text: string) => void }) {
  const [value, setValue] = useState(props.text);
  return (
    <Field>
      <FieldLabel className="text-sm font-semibold text-primary">{props.name}</FieldLabel>
      <Textarea
        aria-label={`Justificación del factor ${props.name}`}
        rows={2}
        className="bg-background"
        disabled={props.readOnly}
        value={value}
        data-factor-justification={props.name}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() !== props.text.trim()) props.onCommit(value);
        }}
      />
    </Field>
  );
}

/**
 * One comparable's justification, with the name it prints with: «Comparable N»
 * or the appraiser's, so he may write it by factor (video 9.5, 04:20:
 * «yo lo trabajo y es más fácil por factor… que fuera editable»).
 */
function ComparableJustification(props: { comparable: ComparableDto; readOnly: boolean; label: string; onLabel: (label: string) => void; onCommit: (text: string | null) => void }) {
  const { comparable } = props;
  const [value, setValue] = useState(comparable.factorJustification ?? "");
  const [label, setLabel] = useState(props.label);
  const id = `market-justification-${comparable.id}`;
  return (
    <Field>
      <Input
        aria-label={`Nombre de la justificación del comparable ${comparable.reference}`}
        title="Nombre con el que se imprime: «Comparable N» o el que escribas (un factor, por ejemplo «Negociación»)."
        className="h-7 w-64 max-w-full bg-background text-sm font-semibold text-primary"
        autoComplete="off"
        disabled={props.readOnly}
        placeholder={`Comparable ${comparable.reference}`}
        value={label}
        onChange={(event) => setLabel(event.target.value)}
        onBlur={() => {
          if (label.trim() !== props.label.trim()) props.onLabel(label);
        }}
        data-justification-label={comparable.id}
      />
      <Textarea
        id={id}
        aria-label={`Justificación: ${label.trim() || `Comparable ${comparable.reference}`}`}
        rows={2}
        className="bg-background"
        disabled={props.readOnly}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => {
          if (value.trim() !== (comparable.factorJustification ?? "")) props.onCommit(value.trim() || null);
        }}
      />
    </Field>
  );
}


/** The radio of the lote tipo, before the appraiser names it. */
const PAGE_BASE_LABEL = "Lote tipo";

/**
 * A datum of the specifications with its name written as the appraiser wants
 * it to print (video 8.10, 09:22: «fondo del sujeto o fondo del bien
 * valuado, como ellos lo quieran llamar»); emptied, the format's name.
 */
function SpecField(props: { label: string; defaultLabel: string; unit?: string; readOnly: boolean; htmlFor: string; onRename: (label: string) => void; children: ReactNode }) {
  return (
    <Field>
      <span className="flex items-center gap-1">
        <CommitCell
          ariaLabel={`Nombre de «${props.label}»`}
          disabled={props.readOnly}
          value={props.label}
          placeholder={props.defaultLabel}
          title="Escribe el nombre con el que se imprime; vacío, vuelve el del formato"
          className="h-6 border-transparent px-0 text-sm font-medium text-foreground hover:border-input focus-visible:border-input"
          onCommit={(text) => props.onRename(text.trim() === props.defaultLabel ? "" : text)}
        />
        {props.unit ? <span className="text-xs text-muted-foreground">({props.unit})</span> : null}
        <label htmlFor={props.htmlFor} className="sr-only">{props.label}</label>
      </span>
      {props.children}
    </Field>
  );
}

/**
 * What a comparable's row of the table of comparables does, at its end (video
 * 8.10, 11:13: «ver ficha, eliminar»): move it, open its card, delete it; its
 * warnings, as a sign with the reasons.
 */
function ComparableRowActions(props: {
  comparable: ComparableDto;
  first: boolean;
  last: boolean;
  warnings: string[];
  /** Its review state, as the firm names it and colours it (videos 8.12 and 8.13). */
  status: ReviewStatusItem;
  readOnly: boolean;
  onOpen: () => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
}) {
  const { comparable, readOnly } = props;
  return (
    <span className="flex items-center gap-0.5" data-comparable-actions={formatComparableId(comparable.folio) ?? comparable.id} data-comparable-row-id={comparable.id}>
      <span
        className={cn(
          "rounded-sm px-1.5 py-0.5 text-xs whitespace-nowrap",
          props.status.key === "POR_REVISAR" ? "text-muted-foreground" : cn("font-medium", REVIEW_TONE_STYLES[props.status.tone].solid),
        )}
        data-review-status={props.status.key}
      >
        {props.status.label}
      </span>
      {props.warnings.length ? (
        <span className="px-0.5 text-highlight-strong" title={props.warnings.join("\n")} data-comparable-warnings="">
          <AlertTriangle className="size-3.5" aria-label={`Avisos del comparable ${comparable.reference}: ${props.warnings.join(" ")}`} />
        </span>
      ) : null}
      {!readOnly ? (
        <>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Subir el comparable ${comparable.reference}`} disabled={props.first} onClick={() => props.onMove(-1)}>
            <ArrowUp />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Bajar el comparable ${comparable.reference}`} disabled={props.last} onClick={() => props.onMove(1)}>
            <ArrowDown />
          </Button>
        </>
      ) : null}
      {/* One window (V8.2): «Ver ficha» opens the card, editable in place. */}
      <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs" aria-label={`Ver ficha del comparable ${comparable.reference}`} onClick={props.onOpen}>
        <IdCard data-icon="inline-start" /> Ver ficha
      </Button>
      {!readOnly ? (
        <Button type="button" size="sm" variant="ghost" className="h-7 px-1.5 text-xs text-destructive" aria-label={`Eliminar comparable ${comparable.reference}`} onClick={props.onDelete}>
          <Trash2 data-icon="inline-start" /> Eliminar
        </Button>
      ) : null}
    </span>
  );
}
