"use client";

import { MACHINERY_RENT_TYPES, valuedGoodsOf } from "@/features/valuations/calculation/goods-wording";
import { alternativeMethodValues } from "@/features/valuations/calculation/alternative-method-values";
import { concludedValueNames, hasConcludedValueConcept, withConcludedValueRestored } from "@/features/valuations/calculation/conclusion-document";
import { appraisedGoodWording } from "@/features/valuations/services/appraised-good-wording";
import { applyValuationFormulas } from "@/features/valuations/services/valuation-formulas";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";

import { OPEN_SECTION_EVENT, SETTINGS_SECTION_KEY } from "@/features/valuations/components/calculation/calculation-precision-control";
import { SETTINGS_TAB_ID } from "./section-dnd-container";
import { ReadOnlyValuationAlert } from "@/features/valuations/components/feedback/valuation-error-alert";
import { UnaccreditedEditorAlert, UnaccreditedNoticeProvider } from "@/features/accreditation/components/unaccredited-notice";
import { FormulaEditingProvider } from "@/features/valuations/components/editor/formula-editing";
import { CustomUnitsProvider } from "@/features/valuations/components/editor/custom-units-context";
import { FirmListsProvider } from "@/features/valuations/components/editor/firm-lists-context";
import type { FirmLists } from "@/features/firm/firm-lists";
import { DeleteConfirmProvider } from "@/features/valuations/components/editor/delete-confirm";
import { NumberPresentationProvider } from "@/features/valuations/components/number-presentation-context";
import { PrintVersionProvider } from "@/features/valuations/components/print-version-context";
import { CURRENT_PRINT_VERSION } from "@/features/valuations/services/print-version";
import { documentNumberPresentation } from "@/features/valuations/services/number-presentation";
import { PagePresentationProvider } from "@/features/valuations/components/page-presentation-context";
import { pageNumberOffsetOf, resolvePageNumbering, type PageNumbering } from "@/features/valuations/services/page-numbering";
import { PageNumberOffsetProvider } from "@/features/valuations/components/document-preview-page";
import { documentPagePresentation } from "@/features/valuations/services/page-presentation";
import { documentPaletteVars } from "@/features/valuations/services/document-palette";
import { printsAdvertiserData } from "@/features/valuations/services/advertiser-data";
import { AiAssistProvider } from "@/features/ai/ai-assist-context";
import { ValuationEditorPanel } from "@/features/valuations/components/workspace/valuation-editor-panel";
import type { SplitLayout, WorkspaceMode } from "@/features/valuations/components/workspace/valuation-workspace-layout";
import type { ExternalPreviewPayload } from "@/features/valuations/components/workspace/external-preview-sync";
import { ValuationPreviewPanel } from "@/features/valuations/components/workspace/valuation-preview-panel";
import { ValuationTopBar } from "@/features/valuations/components/workspace/valuation-top-bar";
import { ValuationReviewBar } from "@/features/valuations/components/workspace/valuation-review-bar";
import {
  ConcludeValuationDialog,
  ReopenValuationDialog,
} from "@/features/valuations/components/workspace/valuation-lifecycle-dialogs";
import {
  RemoveSectionDialog,
  SessionExpiredDialog,
  UnsavedChangesExitDialog,
} from "@/features/valuations/components/workspace/valuation-workspace-dialogs";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { BoxTransferScope } from "@/features/valuations/components/editor/box-transfer-context";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import type { AuthUser } from "@/features/auth/model";
import type { AppSection, Letterhead } from "@/features/valuations/model";
import type { ValuationDetail } from "@/features/valuations/repositories/valuation.repository";
import { canEditProject, canExportProject, canReviewComparables, hasPermission } from "@/features/auth/permissions";
import { AUTH_PERMISSIONS } from "@/features/auth/model";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { isMachineryPropertyKind } from "@/features/valuations/calculation/machinery-types";
import { isVehicleEssence } from "@/features/valuations/services/appraisal-subject";
import { ConclusionPanel } from "@/features/valuations/components/calculation/conclusion-panel";
import { LiveFormulaOwnerProvider } from "@/features/valuations/components/calculation/formula-input";
import { sectionLiveFormulaOwner } from "@/features/valuations/services/live-formulas";
import { ConstructionCaptureAccess, ConstructionCaptureProvider } from "@/features/valuations/components/editor/construction-capture-table";
import { captureScopeOf, withTemplateCaptureTable } from "@/features/valuations/calculation/construction-capture";
import { CostCalculationPanel } from "@/features/valuations/components/calculation/cost-calculation-panel";
import { shownAgainPatch } from "@/features/valuations/calculation/generated-visibility";
import { IncomeCalculationPanel } from "@/features/valuations/components/calculation/income-calculation-panel";
import { findMachinerySubjectLife } from "@/features/valuations/calculation/machinery-subject-life";
import { MachineryCostPanel } from "@/features/valuations/components/calculation/machinery-cost-panel";
import { MachineryMarketPanel } from "@/features/valuations/components/calculation/machinery-calculation-panel";
import { MachineryMapsContext } from "@/features/valuations/components/calculation/machinery-maps-context";
import { MarketCalculationPanel } from "@/features/valuations/components/calculation/market-calculation-panel";
import { StatisticalMethodsPanel } from "@/features/valuations/components/calculation/statistical-methods-panel";
import type { GoogleMapsPageConfig } from "@/features/maps/components/location-panel";
import { CroquisGeneratorProvider, CroquisSectionAccess } from "@/features/maps/components/croquis-generator";
import { COMPARABLE_TYPES, RENT_COMPARABLE_TYPES, SALE_COMPARABLE_TYPES } from "@/features/valuations/calculation/market-types";
import { findSubjectFacts } from "@/features/valuations/calculation/market-subject-facts";
import { hiddenMarketBlocks, withMarketBlocksShown, type ActiveMarket } from "@/features/valuations/components/workspace/model/active-market";
import { getCanonicalSectionKey, type ValuationSectionKey } from "@/features/valuations/sections/section-registry";
import { REPORT_APPROACHES, approachIncluded, excludedReportApproaches, marketReportApproach, previewSectionForReport, withApproachIncluded, type ReportApproach } from "@/features/valuations/services/report-approaches";
import type { SectionCaptureHeaders } from "@/features/valuations/services/capture-headers";
import {
  canRemoveSection,
  listedSections,
  removeSection,
  renameSection,
  restoreSection,
  withListedOrder,
} from "@/features/valuations/services/section-edit-operations";
import { createCustomSection, newId } from "./model/content-factories";
import { withPrebuiltSection } from "@/features/valuations/services/prebuilt-sections";
import { annexesAmongChapters, insertSectionByRole, withAnnexesLast, type SectionDocumentRole } from "@/features/valuations/services/document-structure";
import { SaveConflictDialog } from "./save-conflict-dialog";
import { documentImageRefs } from "@/features/valuations/services/document-images";
import { LocalDraftNotice } from "./local-draft-notice";
import { DocumentPageCountProbe, type DocumentPart } from "./document-page-count-probe";
import { lastPage, returnPageLabel } from "@/features/dashboard/last-page";
import { useEditorPlaceMemory } from "./hooks/use-editor-place-memory";
import { useLocalDraft } from "./hooks/use-local-draft";
import { revealEditorFocus } from "./model/editor-focus-reveal";
import { adjacentPreviewSectionId, previewSectionPosition } from "./model/preview-navigation";
import { flattenSectionConcepts, resolveSectionConceptsForDisplay } from "./model/section-content";
import { sectionIconMap } from "./model/section-icons";
import { sectionDisplayName } from "./model/section-numbering";
import { useBlockMutations } from "./hooks/use-block-mutations";
import { useCalculationDocumentSync } from "./hooks/use-calculation-document-sync";
import { ConclusionSourcesScope } from "../editor/concept-editor";
import { DocumentSignersProvider } from "../editor/document-signers-context";
import { TableFormatScopeProvider } from "../editor/table-format-scope-context";
import { withTableLineFormat } from "@/features/valuations/services/table-format-scope";
import { openValuationPlace } from "../calculation/calculation-precision-control";
import { aiToolsLegendPlace, sectionWithAiToolsLegend } from "@/features/valuations/services/ai-tools-legend";
import { conclusionExpectedValues, conclusionMismatches, type ConclusionMismatch } from "@/features/valuations/services/conclusion-mismatches";
import { linkedToSigner, signatureConcept, withConceptChanged, withSignatureRow, withSignatureSeparated } from "@/features/valuations/services/document-signers";
import { withSignatureIds } from "@/features/valuations/services/valuation-signatures";
import { ConclusionMismatchDialog, ConclusionMismatchList } from "./conclusion-mismatch-notice";
import { useLayoutRefresh } from "./hooks/use-layout-refresh";
import type { LayoutRefreshPolicy } from "@/features/valuations/services/layout-refresh";
import { useEditorHistoryShortcuts, useEditorState, type AppliedHistoryStep } from "./hooks/use-editor-state";
import { useExternalPreviewSync } from "./hooks/use-external-preview-sync";
import { useImageMutations } from "./hooks/use-image-mutations";
import { useSessionHeartbeat } from "./hooks/use-session-heartbeat";
import { useTableMutations } from "./hooks/use-table-mutations";
import { useDeliverablesAfterConclude, useValuationLifecycle } from "./hooks/use-valuation-lifecycle";
import { useValuationSave } from "./hooks/use-valuation-save";
import { useMarginWheel } from "./hooks/use-margin-wheel";
import { usePreviewFollow, usePreviewReturn } from "./hooks/use-preview-follow";
import { previewGroupIds } from "./model/preview-follow";
import { exitDialogDescription } from "./model/navigation-guard";
import { autosaveDelayMs, DEFAULT_AUTOSAVE_SECONDS, describeAutosave, type AutosaveSeconds } from "@/features/account/user-preferences";
import { mustSaveBeforeDocument } from "./model/save-status";
import { useWorkspaceLayout } from "./hooks/use-workspace-layout";
import { useEditorViewport } from "./hooks/use-editor-viewport";
import { StructureTransferProvider } from "./structure-transfer-context";
import { SaveAsTemplateDialog } from "./template-dialogs";
import { InheritedTextsNotice, TemplateTextsDialog } from "./template-texts-picker";
import { removedCoverImage, shownCoverImage } from "@/features/valuations/services/cover-lines";
import { withTextsReviewed } from "@/features/valuations/services/template-texts";
import { TemplateCalculationNote, TemplateEditingNotice, type TemplateEditing } from "./template-editing";
import { useNoAutofill } from "../editor/no-autofill";
import { HeaderDatesProvider } from "../editor/header-date-notice";
import { headerDatesOf, valuationDateBeforeToday } from "@/features/valuations/services/header-dates";
import { todayInMexico } from "@/features/valuations/calculation/comparable-card";
import { ValuationNameDialog } from "@/features/dashboard/components/valuation-name-dialog";
import type { ValuationDisplayDto } from "@/features/firm/valuation-display.service";
import { DEFAULT_IDENTITY, valuationIdentity } from "@/features/firm/valuation-identity";
import { defaultStatusCatalog } from "@/features/firm/valuation-statuses";
import { CONCLUDED_VALUATIONS_CAN_BE_REOPENED } from "@/features/valuations/lifecycle-rules";

// Kept for existing imports of the section numbering helper.
export { resequenceSections } from "./model/section-numbering";

/**
 * Valuation editor workspace. Coordinates the editor state and its hooks
 * (history, save, images, lifecycle, external preview) and lays out the
 * top bar, editor and preview panels.
 */
const subscribeNothing = () => () => undefined;
const noPage = () => null;
const DEFAULT_DISPLAY: ValuationDisplayDto = { parts: [...DEFAULT_IDENTITY], statuses: defaultStatusCatalog() };

export function ValuationWorkspace({
  currentUser,
  letterhead,
  valuationId: propValuationId,
  initialValuation,
  aiEnabled = false,
  googleMaps = { apiKey: null },
  customUnits = [],
  firmLists,
  unaccreditedNotice = null,
  autosaveSeconds = DEFAULT_AUTOSAVE_SECONDS,
  template = null,
  layoutRefresh = "all",
  display = DEFAULT_DISPLAY,
}: {
  /** How the firm names its valuations and its statuses (Despacho → Cómo se ven tus avalúos). */
  display?: ValuationDisplayDto;
  /** Who is brought up to the current format on opening (VALUATION_LAYOUT_REFRESH; services/layout-refresh.ts). */
  layoutRefresh?: LayoutRefreshPolicy;
  /**
   * «Nueva plantilla» / «Editar plantilla»: the same editor on a template of
   * the firm instead of a valuation. It saves the template's document; with no
   * valuation there is no calculation, carátula data, dictamen or memory.
   */
  template?: TemplateEditing | null;
  /** The appraiser's autosave interval (Mi cuenta → Autoguardado); 0: off. */
  autosaveSeconds?: AutosaveSeconds;
  /** The issuer is not accredited: the preview shows the notice the dictamen prints, and the editor says why. */
  unaccreditedNotice?: { issuerIsCurrentUser: boolean } | null;
  currentUser: AuthUser;
  letterhead: Letterhead;
  valuationId?: string | null;
  action?: string | null;
  initialValuation?: ValuationDetail | null;
  /** The installation has the AI assistance configured. */
  aiEnabled?: boolean;
  /** The browser key of Google Maps and the request's nonce, for the croquis panel; no key, no map. */
  googleMaps?: GoogleMapsPageConfig;
  /** The firm's own units, offered in "Formato del valor". */
  customUnits?: string[];
  /** The firm's own «¿Qué se está valuando?» and «Tipo de avalúo», offered in the carátula. */
  firmLists?: FirmLists;
}) {
  const router = useRouter();
  // Chrome offers no history under the fields of the editor (video 7.3).
  useNoAutofill();
  const {
    editorPanelRef,
    previewPanelRef,
    setSplitLayout,
    setWorkspaceMode,
    splitLayout,
    workspaceComposition,
    workspaceMode,
  } = useWorkspaceLayout();
  const handleWorkspaceModeChange = (mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
  };

  const valuationId = propValuationId || null;
  // A concluded valuation is read-only until it is reopened.
  const locked = initialValuation?.locked ?? false;
  const canEdit = canEditProject(currentUser) && !locked;
  const canExport = canExportProject(currentUser);
  // Video 9.11 (13:33): a concluded valuation is saved as a template too. It reads what is saved and changes nothing of it.
  const canSaveAsTemplate = canEditProject(currentUser);
  // Reviewing comparables is open to reviewers too, while the valuation is not concluded.
  const canReview = canReviewComparables(currentUser) && !locked;
  const deliverablesNotice = useDeliverablesAfterConclude(valuationId, locked);
  const canConclude = !locked && Boolean(valuationId) && hasPermission(currentUser, AUTH_PERMISSIONS.concludeValuations);
  const canReopen = CONCLUDED_VALUATIONS_CAN_BE_REOPENED && locked && Boolean(valuationId) && hasPermission(currentUser, AUTH_PERMISSIONS.reopenValuations);

  const editor = useEditorState({ canEdit, initialValuation, initialDocument: template?.sections, valuationId });
  const {
    canRedo,
    canUndo,
    caratula,
    meta,
    redoEditorChange,
    saveStatus,
    sections,
    undoEditorChange,
    updateCaratula,
    updateMeta,
    updateSection,
    updateSections,
  } = editor;
  // What it goes by, as it is typed; its own name changes apart from the document.
  const [ownName, setOwnName] = useState(initialValuation?.ownName ?? null);
  const [namingOpen, setNamingOpen] = useState(false);
  const identified = { folio: meta.folio, title: caratula.tituloInmueble || initialValuation?.title, client: meta.client, location: meta.location };
  const identity = valuationIdentity({ ...identified, ownName }, display.parts);
  const headerDates = useMemo(() => headerDatesOf(caratula), [caratula]);
  const [activeSectionId, setActiveSectionId] = useState(
    initialValuation?.sections?.[0]?.id || "caratula",
  );
  // The section the preview shows when the appraiser browses away from the
  // active one; null while it follows the editor's active section.
  const [previewSectionId, setPreviewSectionId] = useState<string | null>(null);
  const handleActiveSectionChange = (sectionId: string) => {
    // Another section opens at its top: the editor's scroll used to stay where the last one was, near its end.
    if (sectionId !== activeSectionId) document.getElementById("valuation-form")?.scrollTo({ top: 0 });
    setActiveSectionId(sectionId);
    setPreviewSectionId(null);
  };
  // A panel's "Se cambia en Configuración del avalúo" opens that tab at its top.
  const openSectionByKey = useEffectEvent((event: Event) => {
    // A key ("CARATULA"), or a place: a section by its id or its key (openValuationPlace).
    const detail = (event as CustomEvent<string | { sectionId?: string; sectionKey?: string }>).detail;
    const place = typeof detail === "string" ? { sectionKey: detail } : detail ?? {};
    if (place.sectionKey === SETTINGS_SECTION_KEY) {
      if (activeSectionId !== SETTINGS_TAB_ID) handleActiveSectionChange(SETTINGS_TAB_ID);
      return;
    }
    const target = sections.find((section) => !section.removed
      && (place.sectionId ? section.id === place.sectionId : getCanonicalSectionKey(section.id) === place.sectionKey));
    if (target && target.id !== activeSectionId) handleActiveSectionChange(target.id);
  });
  useEffect(() => {
    const listener = (event: Event) => openSectionByKey(event);
    window.addEventListener(OPEN_SECTION_EVENT, listener);
    return () => window.removeEventListener(OPEN_SECTION_EVENT, listener);
  }, []);

  // The back arrow returns to the page he came from, with its filters; the dashboard when the tab has none (FAL-44).
  const cameFrom = useSyncExternalStore(subscribeNothing, lastPage, noPage);
  const exitHref = template ? "/organizacion/plantillas" : cameFrom ?? "/dashboard";
  const forgetDraftRef = useRef<() => void>(() => undefined);

  const liveFormulasRef = useRef<(owners: string[]) => void>(() => undefined);
  // The calculations' pages are not steps of the document's undo: after an undo or a redo they are written again.
  const resyncCalculationsRef = useRef<() => Promise<void>>(() => Promise.resolve());
  const {
    exitDialogOpen,
    exitWithoutSaving,
    handleExit,
    handleSave,
    handleSaveAndExit,
    hasUnsavedChanges,
    savedAt,
    saveNow,
    saveState,
    saving,
    sessionExpiredOpen,
    setExitDialogOpen,
    setSessionExpiredOpen,
    pendingExit,
  } = useValuationSave({
    autosaveDelayMs: autosaveDelayMs(autosaveSeconds), canEdit, editor, setActiveSectionId, valuationId, exitHref,
    onExitWithoutSaving: () => forgetDraftRef.current(),
    ...(template ? {
      saveDocument: { save: template.save, savedMessage: "Plantilla guardada. Los avalúos nuevos y «Importar» ya la usan así." },
    } : {}),
    saveMark: initialValuation?.saveMark ?? null,
    // The calculation sync comes later in this component; the save reaches it through this ref.
    onLiveFormulas: (owners) => liveFormulasRef.current(owners),
  });
  const openSessionExpired = () => setSessionExpiredOpen(true);
  // What reads the saved document (dictamen, memoria, «Concluir», a template) saves first also what the editor
  // started from without asking (a calculation's first pages, EditorHistoryOptions.baseline).
  const documentBehind = hasUnsavedChanges || editor.baselineUnsaved;
  useSessionHeartbeat({ hasUnsavedChanges, onSessionExpired: openSessionExpired });

  const localDraft = useLocalDraft({
    canEdit, editor, saving, hasUnsavedChanges, serverSavedAt: initialValuation?.updatedAt ?? null, userId: currentUser.id, valuationId: template ? null : valuationId,
  });
  useEffect(() => {
    forgetDraftRef.current = localDraft.forget;
  });
  const restoreDraft = () => {
    localDraft.restore();
    // The calculations saved on their own since: their pages follow them, not the draft.
    void resyncCalculationsRef.current();
  };

  const images = useImageMutations({ ...editor, canEdit, valuationId });
  const { documentHeaderImage, principalCoverImage } = images;

  // The tab strip, the preview and the editor show every section but the deleted ones.
  const enabledSections = useMemo(() => listedSections(sections), [sections]);
  // The markets left out of the dictamen do not hold back concluding.
  const excludedApproaches = useMemo(() => excludedReportApproaches(sections), [sections]);
  // The same, in a stable order and the same list while they do not change: the conclusion reads with them before the document is saved.
  const excludedKey = REPORT_APPROACHES.filter((approach) => excludedApproaches.has(approach)).join(",");
  const excludedList = useMemo(() => (excludedKey ? (excludedKey.split(",") as ReportApproach[]) : []), [excludedKey]);
  const removedSections = useMemo(() => sections.filter((section) => section.removed), [sections]);
  // Each block of «Métodos alternativos» is a value of the resumen (video 9.17, 12:50), read as the editor computes it.
  const methodValues = useMemo(() => alternativeMethodValues(applyValuationFormulas(sections)), [sections]);
  // «Configuración» is the carátula's settings in a tab of their own (video 9.16, 0:40).
  const settingsOpen = activeSectionId === SETTINGS_TAB_ID;
  const rawActiveSection =
    enabledSections.find((section) => (settingsOpen ? getCanonicalSectionKey(section.id) === "CARATULA" : section.id === activeSectionId)) ?? enabledSections[0];
  const settingsShown = settingsOpen && getCanonicalSectionKey(rawActiveSection.id) === "CARATULA";
  const activeTabId = settingsShown ? SETTINGS_TAB_ID : rawActiveSection.id;
  const allConceptsForDisplay = useMemo(() => flattenSectionConcepts(sections), [sections]);
  const activeSection = useMemo(
    () => resolveSectionConceptsForDisplay(rawActiveSection, allConceptsForDisplay),
    [allConceptsForDisplay, rawActiveSection],
  );
  // The top bar stays put and the editor keeps its place across views.
  const workspaceRef = useRef<HTMLElement>(null);
  useEditorViewport(workspaceRef, activeTabId);
  useEditorPlaceMemory({
    valuationId: template ? null : valuationId,
    activeSectionId: activeSection.id,
    sectionIds: enabledSections.map((section) => section.id),
    openSection: handleActiveSectionChange,
  });
  useMarginWheel(workspaceRef);
  // What the preview shows: the section browsed to, or the active one.
  const rawPreviewSection =
    (previewSectionId ? enabledSections.find((section) => section.id === previewSectionId) : undefined) ?? rawActiveSection;
  // As the dictamen prints it: an approach left out of the report ("Agregar al informe valuatorio") is not in the preview either.
  // The legend of software and AI tools goes with the declarations and limiting conditions (video 8.16, 17:35).
  const legendPlace = useMemo(() => aiToolsLegendPlace(sections, initialValuation?.printVersion ?? CURRENT_PRINT_VERSION), [initialValuation?.printVersion, sections]);
  const previewSection = useMemo(
    () => sectionWithAiToolsLegend(previewSectionForReport(
      rawPreviewSection === rawActiveSection ? activeSection : resolveSectionConceptsForDisplay(rawPreviewSection, allConceptsForDisplay),
      excludedApproaches,
    ), legendPlace),
    [activeSection, allConceptsForDisplay, excludedApproaches, legendPlace, rawActiveSection, rawPreviewSection],
  );
  // «Continuar donde terminó»: the sections printed on the same pages show together, as the dictamen prints them (V6.1-09).
  const previewGroup = useMemo(() => {
    const ids = previewGroupIds(sections, previewSection.id, { unaccreditedNotice: unaccreditedNotice !== null, printVersion: initialValuation?.printVersion });
    if (ids.length < 2) return undefined;
    return ids.flatMap((id) => {
      if (id === previewSection.id) return [previewSection];
      const raw = enabledSections.find((section) => section.id === id);
      return raw ? [sectionWithAiToolsLegend(previewSectionForReport(resolveSectionConceptsForDisplay(raw, allConceptsForDisplay), excludedApproaches), legendPlace)] : [];
    });
  }, [allConceptsForDisplay, enabledSections, excludedApproaches, initialValuation?.printVersion, legendPlace, previewSection, sections, unaccreditedNotice]);
  const previewStartsAfterAnother = Boolean(previewGroup && previewGroup[0]?.id !== previewSection.id);
  const previewStartBlockId = previewStartsAfterAnother ? previewSection.blocks.find((block) => block.enabled)?.id ?? null : null;
  const followedBlockId = usePreviewFollow({
    activeSection,
    previewSectionId: previewSection.id,
    sectionStartBlockId: previewStartBlockId,
  });
  usePreviewReturn({ section: rawActiveSection, browsedAway: rawPreviewSection.id !== rawActiveSection.id, onReturn: () => setPreviewSectionId(null) });
  const browsePreview = (direction: -1 | 1, from = previewSection.id) => {
    const next = adjacentPreviewSectionId(enabledSections, from, direction);
    if (next) setPreviewSectionId(next);
  };
  const previewShared = useMemo(
    () => previewGroup && Object.fromEntries(previewGroup.map((section) => [
      section.id,
      { label: sectionDisplayName(section), index: previewSectionPosition(enabledSections, section.id).index },
    ])),
    [enabledSections, previewGroup],
  );
  const previewNavigation = {
    label: sectionDisplayName(previewSection),
    position: previewSectionPosition(enabledSections, previewSection.id),
    canPrevious: adjacentPreviewSectionId(enabledSections, previewSection.id, -1) !== null,
    canNext: adjacentPreviewSectionId(enabledSections, previewSection.id, 1) !== null,
    shared: previewShared,
    onPrevious: (from?: string) => browsePreview(-1, from),
    onNext: (from?: string) => browsePreview(1, from),
  };
  // One choice for the whole document: the editor, the preview and the external window write numbers the same way.
  const numberPresentation = useMemo(() => documentNumberPresentation(sections), [sections]);
  // The previews show a concluded valuation with the print rules it was concluded with, as its dictamen prints it.
  const printVersion = initialValuation?.printVersion ?? CURRENT_PRINT_VERSION;
  const pagePresentationChoice = documentPagePresentation(sections);
  const paletteStrong = pagePresentationChoice.palette?.strong;
  const palettePastel = pagePresentationChoice.palette?.pastel;
  const typeface = pagePresentationChoice.typography?.typeface;
  const textScale = pagePresentationChoice.typography?.textScale;
  // By value too: the four parts of the page numbers' choice, as one key.
  const pageNumbersKey = pagePresentationChoice.pageNumbers ? JSON.stringify(pagePresentationChoice.pageNumbers) : "";
  // Kept by value: a new object on every edit would repaint every page of the preview.
  const pagePresentation = useMemo(
    () => ({
      bindingMargin: pagePresentationChoice.bindingMargin,
      titleBars: pagePresentationChoice.titleBars,
      titleBand: pagePresentationChoice.titleBand,
      ...(pagePresentationChoice.documentTitle ? { documentTitle: pagePresentationChoice.documentTitle } : {}),
      ...(paletteStrong && palettePastel ? { palette: { strong: paletteStrong, pastel: palettePastel } } : {}),
      ...(typeface || textScale ? { typography: { ...(typeface ? { typeface } : {}), ...(textScale ? { textScale } : {}) } } : {}),
      ...(pagePresentationChoice.tableFrame ? { tableFrame: pagePresentationChoice.tableFrame } : {}),
      ...(pageNumbersKey ? { pageNumbers: JSON.parse(pageNumbersKey) as PageNumbering } : {}),
    }),
    [pagePresentationChoice.bindingMargin, pagePresentationChoice.titleBars, pagePresentationChoice.titleBand, pagePresentationChoice.documentTitle, pagePresentationChoice.tableFrame, paletteStrong, palettePastel, typeface, textScale, pageNumbersKey],
  );
  // The capture tables that imitate the dictamen in light take the document's colours; nothing else of the editor reads them.
  const paletteStyle = useMemo(
    () => (pagePresentation.palette ? (documentPaletteVars(pagePresentation.palette) as CSSProperties) : undefined),
    [pagePresentation.palette],
  );
  const {
    label: navigationLabel,
    position: { index: navigationIndex, total: navigationTotal },
    canPrevious: navigationCanPrevious,
    canNext: navigationCanNext,
  } = previewNavigation;
  // The pages of the rest of the dictamen, for the preview to number the section's pages as they print (QA of video 9.6).
  const [documentParts, setDocumentParts] = useState<DocumentPart[]>([]);
  const previewShownIds = useMemo(() => previewGroup?.map((section) => section.id) ?? [previewSection.id], [previewGroup, previewSection.id]);
  const pageNumberOffset = useMemo(
    () => pageNumberOffsetOf(documentParts, previewShownIds, resolvePageNumbering(pagePresentation.pageNumbers, printVersion)),
    [documentParts, pagePresentation.pageNumbers, previewShownIds, printVersion],
  );
  const externalPreviewPayload = useMemo<ExternalPreviewPayload>(() => ({
    activeSection: previewSection,
    caratula,
    letterhead,
    documentHeaderImage,
    meta,
    principalCoverImage,
    numberPresentation,
    pagePresentation,
    pageNumberOffset,
    printVersion,
    // The window browses the document too: it asks this editor for the previous or next section.
    navigation: {
      label: navigationLabel,
      position: { index: navigationIndex, total: navigationTotal },
      canPrevious: navigationCanPrevious,
      canNext: navigationCanNext,
      shared: previewShared,
    },
    // «Continuar donde terminó» and the block followed: the window shows and moves as the preview beside the editor.
    group: previewGroup,
    follow: { blockId: followedBlockId, startBlockId: previewStartBlockId },
  }), [
    followedBlockId,
    previewGroup,
    previewStartBlockId,
    previewShared,
    navigationLabel,
    navigationIndex,
    navigationTotal,
    navigationCanPrevious,
    navigationCanNext,
    previewSection,
    caratula,
    letterhead,
    documentHeaderImage,
    meta,
    numberPresentation,
    pagePresentation,
    printVersion,
    principalCoverImage,
    pageNumberOffset,
  ]);

  // Sections of the appraiser's own: added at the end of the strip, renamed from the tab, removed from the editor.
  // A chapter goes just before the conclusion, an annex at the end.
  const addSection = (role: SectionDocumentRole) => {
    const section = createCustomSection(role);
    updateSections((current) => insertSectionByRole(current, section, role));
    handleActiveSectionChange(section.id);
  };
  // One of the system's, with its structure; its calculation writes its pages again with the data it still has (video 8.16, 27:27).
  const addPrebuiltSection = (key: ValuationSectionKey) => {
    const { sectionId } = withPrebuiltSection(sections, key, initialValuation?.propertyKind, meta.essence);
    if (!sectionId) return;
    updateSections((current) => withPrebuiltSection(current, key, initialValuation?.propertyKind, meta.essence).sections);
    handleActiveSectionChange(sectionId);
    void resyncCalculationsRef.current();
  };
  // The annexes always go after the chapters (audio of 4 Dec 2026, 21:11): one dragged among them goes back to the end.
  const reorderSections = (next: AppSection[]) => {
    const listed = withListedOrder(sections, next);
    if (withAnnexesLast(listed) !== listed) toast.info("Los anexos van siempre al final del dictamen, después de los capítulos.");
    updateSections((current) => withAnnexesLast(withListedOrder(current, next)));
  };
  const handleRenameSection = (sectionId: string, title: string) => {
    updateSections((current) => renameSection(current, sectionId, title));
  };
  // Deleting asks first: the tab's trash can and the section header's button open the same dialog.
  // Any section but the required ones is deleted; a registry section can be restored from the list.
  const [removingSectionId, setRemovingSectionId] = useState<string | null>(null);
  const removingSection = sections.find((section) => section.id === removingSectionId && canRemoveSection(section) && !section.removed) ?? null;
  const handleRestoreSection = (sectionId: string) => {
    updateSections((current) => restoreSection(current, sectionId));
    handleActiveSectionChange(sectionId);
    void resyncCalculationsRef.current();
  };
  const undoRef = useRef<() => unknown>(() => undefined);
  const handleRemoveSection = (sectionId: string) => {
    setRemovingSectionId(null);
    const removed = sections.find((section) => section.id === sectionId);
    updateSections((current) => removeSection(current, sectionId));
    if (removed) {
      toast.success(`Se eliminó la sección «${sectionDisplayName(removed)}».`, {
        description: removed.custom ? undefined : "La puedes volver a agregar con «+ Sección».",
        duration: 10_000,
        action: { label: "Deshacer", onClick: () => (removed.custom ? void undoRef.current() : handleRestoreSection(sectionId)) },
      });
    }
    if (activeSectionId === sectionId) handleActiveSectionChange(enabledSections.find((section) => section.id !== sectionId)?.id ?? "caratula");
  };
  // An undo or a redo opens the section it changed and shows the change, lit for a moment.
  const revealHistoryStep = (step: AppliedHistoryStep | null) => {
    const focus = step?.focus;
    if (focus) {
      if (focus.sectionId !== activeSectionId && enabledSections.some((section) => section.id === focus.sectionId)) {
        handleActiveSectionChange(focus.sectionId);
      }
      revealEditorFocus(focus);
    }
    return step;
  };
  const afterHistoryStep = (step: AppliedHistoryStep | null) => {
    if (step) void resyncCalculationsRef.current();
    return revealHistoryStep(step);
  };
  const undo = () => afterHistoryStep(undoEditorChange());
  useEffect(() => {
    undoRef.current = undo;
  });
  const redo = () => afterHistoryStep(redoEditorChange());
  useEditorHistoryShortcuts({ canEdit, onUndo: undo, onRedo: redo });
  const { openExternalPreviewWindow } = useExternalPreviewSync({
    onNavigate: browsePreview,
    payload: externalPreviewPayload,
    splitLayout,
    valuationId,
    workspaceMode,
  });
  const handleSplitLayoutChange = (layout: SplitLayout) => {
    setSplitLayout(layout);
    if (layout === "external") {
      openExternalPreviewWindow();
    }
  };

  const {
    chargeDialog,
    concludeOpen,
    handleConclude,
    handleReopen,
    lifecyclePending,
    reopenOpen,
    setConcludeOpen,
    setReopenOpen,
  } = useValuationLifecycle({ handleSave, hasUnsavedChanges: documentBehind, onSessionExpired: openSessionExpired, valuationId });

  const blocks = useBlockMutations(editor);
  const tables = useTableMutations(editor);
  // A machinery valuation captures its cost and market approaches with the panels of the MEH format.
  const machinery = isMachineryPropertyKind(initialValuation?.propertyKind);
  // An automobile, a truck…: its machinery panels and pages read its use in km, as the automobile book.
  const vehicle = machinery && isVehicleEssence(meta.essence);
  const calculationSync = useCalculationDocumentSync({ ...editor, canEdit, machinery, vehicle, valuationId });
  // Valuations worked before a change of format take it (video 8.3); concluded ones never (canEdit).
  const layoutRefreshState = useLayoutRefresh({
    canEdit,
    createdAt: initialValuation?.createdAt ?? null,
    policy: layoutRefresh,
    resyncCalculations: calculationSync.resyncAll,
    sections,
    updateSections,
    valuationId,
  });
  useEffect(() => {
    liveFormulasRef.current = calculationSync.onLiveFormulas;
    resyncCalculationsRef.current = calculationSync.resyncAll;
  });

  // Figures that contradict the calculation, listed in the conclusion and before concluding or previewing (video 8.16, 09:00).
  const { conclusionCalculation } = calculationSync;
  const conclusionExpected = conclusionExpectedValues(sections, conclusionCalculation);
  const mismatches = canEdit ? conclusionMismatches(sections, caratula, conclusionCalculation) : [];
  const [mismatchesOpen, setMismatchesOpen] = useState(false);
  const mismatchActions = {
    mismatches,
    onRelink: (mismatch: ConclusionMismatch) => { if (mismatch.conceptId) blocks.setConceptCalculationLink(mismatch.sectionId, mismatch.conceptId, true); },
    onOpen: (mismatch: ConclusionMismatch) => {
      setMismatchesOpen(false);
      setConcludeOpen(false);
      openValuationPlace({ sectionId: mismatch.sectionId, ...(mismatch.conceptId ? { selector: `[data-concept-id="${window.CSS.escape(mismatch.conceptId)}"]` } : {}) });
    },
  };

  // The header's date earlier than today holds the conclusion back: the dialog moves it to today (audio of 4 Dec 2026, 21:07).
  const today = concludeOpen ? todayInMexico() : "";
  const pastValuationDate = concludeOpen ? valuationDateBeforeToday(caratula, today) : null;
  const concludePastDate = pastValuationDate
    ? { date: pastValuationDate, today, onUseToday: () => updateCaratula({ fechaAvaluo: today }) }
    : null;
  // An annex among the chapters would print there: the dialog offers to send them to the end (audio of 4 Dec 2026, 21:11).
  const annexesMisplaced = concludeOpen && annexesAmongChapters(sections);

  // «Agregar → Firma» and the data of the signers (document-signers.ts). A signer a concept follows keeps his id from then on.
  const keepSignerIds = () => {
    if (caratula.firmas.some((signature) => !signature.id)) updateCaratula({ firmas: withSignatureIds(caratula.firmas) });
  };
  const documentSigners = {
    signatures: caratula.firmas,
    addSignatures: ({ sectionId, blockId, apartadoId }: { sectionId: string; blockId: string; apartadoId?: string }, signers: string[]) => {
      const added = signers.map((signer) => signatureConcept(newId(), signer, caratula.firmas));
      keepSignerIds();
      updateSections((current) => current.map((section) => (section.id !== sectionId ? section : {
        ...section,
        blocks: section.blocks.map((block) => (block.id !== blockId ? block
          : apartadoId ? { ...block, apartados: block.apartados.map((apartado) => (apartado.id === apartadoId ? withSignatureRow(apartado, added) : apartado)) }
            : withSignatureRow(block, added))),
      })));
    },
    separate: (conceptId: string) => {
      keepSignerIds();
      updateSections((current) => withSignatureSeparated(current, conceptId, caratula.firmas));
    },
    linkDatum: (conceptId: string, key: string) => {
      keepSignerIds();
      updateSections((current) => withConceptChanged(current, conceptId, (concept) => linkedToSigner(concept, key, caratula.firmas)));
    },
    openSignatures: () => openValuationPlace({ sectionKey: "CARATULA", selector: "[data-signatures-editor]" }),
  };

  // «Aplicar a la sección / a todo el documento» of «Formato de la tabla».
  const tableFormatScope: ComponentProps<typeof TableFormatScopeProvider>["value"] = {
    sections,
    apply: (tableId, scope, format) => updateSections((current) => withTableLineFormat(current, tableId, scope, format)),
  };

  // A template is made from what is saved, so pending changes are saved first.
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [templateTextsOpen, setTemplateTextsOpen] = useState(false);
  const saveBeforeTemplate = async () => !documentBehind || (await handleSave());

  // The dictamen and the calculation memory render what is saved, so pending changes are saved first.
  // When that save fails, nothing opens without saying so: the document would leave the changes out.
  const openSavedDocument = async (path: string, name: string) => {
    if (!valuationId) return;
    if (mustSaveBeforeDocument({ saving, hasUnsavedChanges: documentBehind }) && !(await handleSave())) {
      toast.warning(`No se abrió ${name}: los últimos cambios no se guardaron y no aparecerían. Vuelve a guardar o ábrelo con lo último guardado.`, {
        duration: 20_000,
        action: { label: "Abrir con lo guardado", onClick: () => router.push(path) },
      });
      return;
    }
    router.push(path);
  };
  const openPreview = () => openSavedDocument(`/avaluos/${valuationId}/dictamen`, "el avalúo");
  const handleExportPdf = () => (mismatches.length ? setMismatchesOpen(true) : openPreview());
  const handleCalculationMemory = () => openSavedDocument(`/avaluos/${valuationId}/memoria-calculo`, "la memoria de cálculo");

  // The market open in each market section: its editor shows only that market's pages (V7.2-01, V7.4-06).
  const [activeMarkets, setActiveMarkets] = useState<Record<string, ActiveMarket>>({});
  const setActiveMarket = (sectionId: string, patch: Partial<ActiveMarket>, firstType: ActiveMarket["type"]) =>
    setActiveMarkets((current) => {
      const before = current[sectionId] ?? { tab: "mercado", type: firstType };
      const next = { ...before, ...patch };
      return before.tab === next.tab && before.type === next.type && before.method === next.method && current[sectionId] ? current : { ...current, [sectionId]: next };
    });
  const activeMarketOf = (section: AppSection): ActiveMarket | null => {
    const key = getCanonicalSectionKey(section.id);
    if (machinery) return null;
    // The alternative methods' section: the method of its tab, once one is open.
    if (key === "METODOS_ALTERNATIVOS") return activeMarkets[section.id] ?? null;
    if (key !== "MERCADO_VENTA" && key !== "MERCADO_RENTAS") return null;
    return activeMarkets[section.id] ?? { tab: "mercado", type: key === "MERCADO_VENTA" ? SALE_COMPARABLE_TYPES[0] : RENT_COMPARABLE_TYPES[0] };
  };
  // What the subject's column of the market's characteristics starts from (V7.1-13).
  const subjectFacts = useMemo(() => findSubjectFacts(sections), [sections]);
  // The age and useful life of the good in «I–III. DATOS», for machinery's cost and market subject (video 9.11).
  const machinerySubjectLife = useMemo(() => (machinery ? findMachinerySubjectLife(sections) : null), [machinery, sections]);
  // The market's pages the appraiser hid, shown in its panel; «Mostrar en el dictamen» puts them back (V7.4-07).
  const marketBlocksOf = (section: AppSection) => ({
    hiddenBlocks: hiddenMarketBlocks(section),
    onShowBlocks: (type: ActiveMarket["type"]) => updateSection(section.id, { blocks: withMarketBlocksShown(section, type) }),
    subjectFacts,
  });

  // «Quitar este enfoque» of the cost and income panels: the same switch as the section's «Agregar al informe valuatorio».
  const approachInReport = (section: AppSection, approach: ReportApproach) => ({
    included: approachIncluded(section, approach),
    onIncludedChange: (included: boolean) => updateSection(section.id, { excludedFromReport: withApproachIncluded(section, approach, included) }),
  });
  // «Quitar este mercado» and «Agregar mercado» of the market panels: the section's «Agregar al informe valuatorio» of that market (video 8.7, 06:40).
  const marketReportOf = (section: AppSection) => ({
    included: (type: ActiveMarket["type"]) => approachIncluded(section, marketReportApproach(type)),
    onIncludedChange: (type: ActiveMarket["type"], included: boolean) =>
      updateSection(section.id, { excludedFromReport: withApproachIncluded(section, marketReportApproach(type), included) }),
    // A switch on for a market never added is put off on opening, without «Cambios pendientes» (video 10.3, 07:21).
    settle: (type: ActiveMarket["type"]) =>
      updateSections((current) => current.map((item) => (item.id === section.id && approachIncluded(item, marketReportApproach(type))
        ? { ...item, excludedFromReport: withApproachIncluded(item, marketReportApproach(type), false) }
        : item)), { baseline: true }),
  });
  // The headers of the panel's capture tables, kept with the section and saved with the document.
  const captureHeadersOf = (section: AppSection) => ({
    captureHeaders: section.captureHeaders,
    onCaptureHeaders: (captureHeaders: SectionCaptureHeaders) => updateSection(section.id, { captureHeaders }),
  });

  // A field of a panel that reads a figure its own calculation produces is circular (live-formulas.ts).
  const withLiveFormulaOwner = (section: AppSection, panel: ReactNode) => (panel ? (
    <LiveFormulaOwnerProvider owner={sectionLiveFormulaOwner(getCanonicalSectionKey(section.id), machinery)}>{panel}</LiveFormulaOwnerProvider>
  ) : undefined);
  const editorPanel = (
    <ConclusionSourcesScope value={calculationSync.conclusionSources} expected={conclusionExpected}>
      {enabledSections.map((section) => (
        <TabsContent value={settingsShown && section.id === rawActiveSection.id ? SETTINGS_TAB_ID : section.id} key={section.id}>
          <BoxTransferScope section={section} readOnly={!canEdit} onSections={updateSections}>
          <ValuationEditorPanel
            section={section}
            caratulaView={settingsShown ? "settings" : "content"}
            calculationPanel={withLiveFormulaOwner(section, !valuationId ? (template ? <TemplateCalculationNote section={section} /> : undefined) : machinery && getCanonicalSectionKey(section.id) === "COSTOS" ? (
              <MachineryCostPanel valuationId={valuationId} readOnly={!canEdit} onCalculation={calculationSync.onMachineryCalculation} vehicle={vehicle} subjectLife={machinerySubjectLife} />
            ) : machinery && getCanonicalSectionKey(section.id) === "MERCADO_VENTA" ? (
              // Its «Buscar comparables» shows the firm's machinery on the map, as a property market does.
              <MachineryMapsContext.Provider value={googleMaps}>
                <MachineryMarketPanel valuationId={valuationId} readOnly={!canEdit} onCalculation={calculationSync.onMachineryCalculation} vehicle={vehicle} subjectLife={machinerySubjectLife} />
              </MachineryMapsContext.Provider>
            ) : getCanonicalSectionKey(section.id) === "MERCADO_VENTA" ? (
              <MarketCalculationPanel
                valuationId={valuationId}
                advertiserData={printsAdvertiserData(sections)}
                readOnly={!canEdit}
                canReview={canReview}
                suggestedSubjectAreas={calculationSync.suggestedSubjectAreas}
                googleMaps={googleMaps}
                onCalculation={calculationSync.onMarketCalculation}
                onActiveChange={(type) => setActiveMarket(section.id, { type }, SALE_COMPARABLE_TYPES[0])}
                {...marketBlocksOf(section)}
                report={marketReportOf(section)}
              />
            ) : !machinery && getCanonicalSectionKey(section.id) === "METODOS_ALTERNATIVOS" ? (
              // Every market's alternative methods in their own section (V7.3-19), one tab per method (audio of 7 Dec 2026).
              <StatisticalMethodsPanel
                valuationId={valuationId}
                types={COMPARABLE_TYPES}
                readOnly={!canEdit}
                onCalculation={calculationSync.onStatisticalCalculation}
                onActiveChange={(method) => setActiveMarket(section.id, { tab: "metodos", method }, COMPARABLE_TYPES[0])}
              />
            ) : getCanonicalSectionKey(section.id) === "COSTOS" ? (
              <CostCalculationPanel
                key={`costos-${calculationSync.costsRevision}`}
                valuationId={valuationId}
                readOnly={!canEdit}
                onCalculation={calculationSync.onCostCalculation}
                approach={approachInReport(section, "costos")}
                onShowTable={(place) => {
                  const block = section.blocks.find((item) => item.id.toLowerCase() === place.blockId.toLowerCase());
                  const patch = block ? shownAgainPatch(block, place.apartadoId, place.tableId) : null;
                  if (!block || !patch) return;
                  updateSection(section.id, { blocks: section.blocks.map((item) => (item === block ? { ...item, ...patch } : item)) });
                  toast.info(`«${place.title.trim() || "La tabla"}» vuelve al dictamen.`, { description: "Estaba eliminado del dictamen; el renglón nuevo se agrega ahí." });
                }}
              />
            ) : !machinery && getCanonicalSectionKey(section.id) === "CONSTRUCCION" ? (
              // The types and installations are captured in their tables of this section (video 5.3); only a way to put one back if it is missing.
              <ConstructionCaptureAccess
                section={section}
                readOnly={!canEdit}
                elsewhere={new Set(captureScopeOf(sections).values())}
                onAdd={(kind) => updateSection(section.id, { blocks: withTemplateCaptureTable(section, kind).blocks })}
              />
            ) : getCanonicalSectionKey(section.id) === "MERCADO_RENTAS" ? (
              <MarketCalculationPanel
                valuationId={valuationId}
                advertiserData={printsAdvertiserData(sections)}
                // A machine or a vehicle rents units, not land: its one rent market, named for it (video 9.11, 16:53).
                types={machinery ? MACHINERY_RENT_TYPES : RENT_COMPARABLE_TYPES}
                goods={valuedGoodsOf(machinery, vehicle)}
                readOnly={!canEdit}
                canReview={canReview}
                suggestedSubjectAreas={calculationSync.suggestedSubjectAreas}
                googleMaps={googleMaps}
                onCalculation={calculationSync.onMarketCalculation}
                onActiveChange={(type) => setActiveMarket(section.id, { type }, RENT_COMPARABLE_TYPES[0])}
                {...marketBlocksOf(section)}
                report={marketReportOf(section)}
              />
            ) : getCanonicalSectionKey(section.id) === "INGRESOS" ? (
              <IncomeCalculationPanel valuationId={valuationId} readOnly={!canEdit} onCalculation={calculationSync.onIncomeCalculation} approach={approachInReport(section, "ingresos")} {...captureHeadersOf(section)} goods={valuedGoodsOf(machinery, vehicle)} />
            ) : getCanonicalSectionKey(section.id) === "CONCLUSIONES" ? (
              <div className="grid gap-3">
                <ConclusionMismatchList {...mismatchActions} />
                <ConclusionPanel
                  valuationId={valuationId}
                  readOnly={!canEdit}
                  onCalculation={calculationSync.onConclusionCalculation}
                  machinery={machinery}
                  methods={methodValues}
                  excluded={excludedList}
                  concludedNames={concludedValueNames(section)}
                  // Deleted, the concluded value's box comes back with a click (video 9.17, 17:40).
                  onRestoreConcludedValue={hasConcludedValueConcept(section) ? undefined : () => updateSection(section.id, {
                    blocks: withConcludedValueRestored(section, appraisedGoodWording(initialValuation?.propertyKind, meta.essence).concludedValueLabel).blocks,
                  })}
                />
              </div>
            ) : !machinery && getCanonicalSectionKey(section.id) === "CROQUIS_COMPARABLES" ? (
              // The fichas of each market are in their own blocks, below the croquis, as the dictamen prints them (video 9.6, 18:06).
              <CroquisSectionAccess captures={["macro", "micro"]} sections={sections} />
            ) : !machinery && getCanonicalSectionKey(section.id) === "MAPA_COMPARABLES" ? (
              <CroquisSectionAccess captures={["comparables"]} sections={sections} />
            ) : undefined)}
            activeMarket={activeMarketOf(section)}
            allSections={enabledSections}
            readOnly={!canEdit}
            onAddBlock={blocks.addBlock}
            onAddConcept={blocks.addConcept}
            onAddConceptFromExisting={blocks.addConceptFromExisting}
            onAddImage={images.addImage}
            onAddApartado={blocks.addApartado}
            onAddSubConcept={blocks.addSubConcept}
            onAddTable={tables.addTable}
            onAddTableColumn={tables.addTableColumn}
            onAddTableRow={tables.addTableRow}
            onBlockDragEnd={blocks.onBlockDragEnd}
            onDuplicateConcepts={blocks.duplicateConcepts}
            onMoveBlock={blocks.moveBlock}
            onRemoveBlock={blocks.removeBlock}
            onRemoveConcept={blocks.removeConcept}
            onRemoveConcepts={blocks.removeConcepts}
            onRemoveImage={images.removeImage}
            onRemoveApartado={blocks.removeApartado}
            onRemoveSection={setRemovingSectionId}
            onRenameSection={handleRenameSection}
            onRemoveSubConcept={blocks.removeSubConcept}
            onRemoveTable={tables.removeTable}
            onUpdateBlock={blocks.updateBlock}
            onUpdateSection={updateSection}
            onUpdateConcept={blocks.updateConcept}
            onUpdateConcepts={blocks.updateConcepts}
            onUpdateConceptEverywhere={blocks.updateConceptEverywhere}
            onEditConceptOnlyHere={blocks.editConceptOnlyHere}
            onChangeConceptRelation={blocks.changeConceptRelation}
            onChangeConceptsRelation={blocks.changeConceptsRelation}
            onUnlinkConcept={blocks.unlinkConceptEverywhere}
            onSetConceptCalculationLink={blocks.setConceptCalculationLink}
            onUpdateImage={images.updateImage}
            onUpdateApartado={blocks.updateApartado}
            onUpdateSubConcept={blocks.updateSubConcept}
            onUpdateTable={tables.updateTable}
            caratula={caratula}
            meta={meta}
            onUpdateCaratula={updateCaratula}
            onUpdateMeta={updateMeta}
            documentHeaderImage={documentHeaderImage}
            letterhead={letterhead}
            documentHeaderImageUploading={images.uploadingDocumentHeaderImage}
            onDocumentHeaderImageRemove={images.removeDocumentHeaderImage}
            onDocumentHeaderImageUpload={images.handleDocumentHeaderImageUpload}
            principalCoverImage={principalCoverImage}
            principalCoverImageAvailable={Boolean(valuationId)}
            editingTemplate={Boolean(template)}
            principalCoverImageUploading={images.uploadingCoverImage}
            onPrincipalCoverImageUpload={images.handlePrincipalCoverImageUpload}
            valuationId={valuationId}
          />
          </BoxTransferScope>
        </TabsContent>
      ))}
    </ConclusionSourcesScope>
  );

  const pageCountProbe = workspaceComposition.showPreview || splitLayout === "external" ? (
    <DocumentPageCountProbe
      sections={sections}
      unaccreditedNotice={unaccreditedNotice !== null}
      printVersion={printVersion}
      shown={previewShownIds}
      onParts={setDocumentParts}
      caratula={caratula}
      letterhead={letterhead}
      meta={meta}
      principalCoverImage={principalCoverImage}
      documentHeaderImage={documentHeaderImage}
    />
  ) : null;

  const previewPanel = (
    <PageNumberOffsetProvider offset={pageNumberOffset}>
    <ValuationPreviewPanel
      activeSection={previewSection}
      group={previewGroup}
      caratula={caratula}
      letterhead={letterhead}
      meta={meta}
      navigation={previewNavigation}
      principalCoverImage={principalCoverImage}
      documentHeaderImage={documentHeaderImage}
    />
    </PageNumberOffsetProvider>
  );

  return (
    <AiAssistProvider enabled={aiEnabled && canEdit} valuationId={valuationId}>
    <UnaccreditedNoticeProvider show={unaccreditedNotice !== null}>
    <DocumentSignersProvider value={documentSigners}>
    <TableFormatScopeProvider value={tableFormatScope}>
    <FormulaEditingProvider sections={sections}>
    <NumberPresentationProvider presentation={numberPresentation}>
    <PagePresentationProvider presentation={pagePresentation}>
    <PrintVersionProvider version={printVersion}>
    <CustomUnitsProvider initialUnits={customUnits}>
    <FirmListsProvider initialLists={firmLists}>
    {/* A template has no header dates: its dates are not compared with anything. */}
    <HeaderDatesProvider dates={template ? null : headerDates}>
    <StructureTransferProvider
      sections={sections}
      readOnly={!canEdit}
      updateSections={updateSections}
      valuationId={valuationId}
      onUndo={canEdit ? () => void undo() : undefined}
      onShowSection={handleActiveSectionChange}
    >
    {valuationId ? <SaveConflictDialog valuationId={valuationId} /> : null}
    <DeleteConfirmProvider onUndo={canEdit ? () => void undo() : undefined}>
    <ConstructionCaptureProvider value={calculationSync.constructionCapture}>
    <CroquisGeneratorProvider
      valuationId={valuationId}
      readOnly={!canEdit}
      googleMaps={googleMaps}
      address={meta.location}
      sections={sections}
      updateSections={updateSections}
      onUndo={() => void undo()}
    >
    <Tabs value={activeTabId} onValueChange={handleActiveSectionChange} className="gap-0 h-full">
      {/* Clipped, not hidden: a hidden overflow still scrolls when something is brought into view, and took the top bar with it. */}
      <main ref={workspaceRef} className="min-h-0 bg-muted/40 text-foreground flex flex-col h-full overflow-clip print:hidden" style={paletteStyle} data-valuation-workspace="">
      <section className="shrink-0 border-b bg-background brand-rule" data-workspace-top-bar="">
        <div className="mx-auto grid max-w-[1760px] grid-cols-1 gap-3 overflow-hidden px-3 py-3 sm:px-4 lg:gap-4 lg:px-6 lg:py-4">
          <ValuationTopBar
            activeSectionId={activeTabId}
            previewOnly={!locked}
            autosaveNote={`Guardado automático: ${describeAutosave(autosaveSeconds)}. Se cambia en Mi cuenta → Autoguardado.`}
            canEdit={canEdit}
            lifecycleAction={
              canConclude
                ? { kind: "conclude", onClick: () => setConcludeOpen(true), disabled: saving || lifecyclePending }
                : canReopen
                  ? { kind: "reopen", onClick: () => setReopenOpen(true), disabled: lifecyclePending }
                  : null
            }
            canExport={canExport}
            enabledSections={enabledSections}
            iconMap={sectionIconMap}
            meta={meta}
            identity={valuationId && !template ? { ...identity, ...(canEditProject(currentUser) ? { onRename: () => setNamingOpen(true) } : {}) } : undefined}
            onAddPrebuiltSection={canEdit ? addPrebuiltSection : undefined}
            onAddSection={addSection}
            onCalculationMemory={() => void handleCalculationMemory()}
            onExport={handleExportPdf}
            exitLabel={returnPageLabel(exitHref)}
            onExit={handleExit}
            onRemoveSection={canEdit ? setRemovingSectionId : undefined}
            onRenameSection={handleRenameSection}
            onReorderSections={reorderSections}
            onRestoreSection={canEdit ? handleRestoreSection : undefined}
            onSelectSection={handleActiveSectionChange}
            onRedo={() => void redo()}
            onSave={() => void saveNow()}
            onSaveAsTemplate={valuationId && canSaveAsTemplate ? () => setTemplateDialogOpen(true) : undefined}
            onSplitLayoutChange={handleSplitLayoutChange}
            onUndo={() => void undo()}
            onWorkspaceModeChange={handleWorkspaceModeChange}
            template={template ? { name: template.name, appliesTo: template.appliesTo, onEditDetails: template.onEditDetails } : undefined}
            readOnly={!canEdit}
            redoAvailable={canRedo}
            removedSections={removedSections}
            savedAt={savedAt}
            saveState={saveState}
            saveStatus={saveStatus}
            saving={saving}
            splitLayout={splitLayout}
            undoAvailable={canUndo}
            valuationId={valuationId}
            workspaceMode={workspaceMode}
          />

          {valuationId && initialValuation ? (
            <ValuationReviewBar
              valuationId={valuationId}
              folio={meta.folio}
              initialStatus={initialValuation.status}
              initialOwnStatus={initialValuation.ownStatus}
              statuses={display.statuses}
              initialApprovedAt={initialValuation.reviewApprovedAt ?? null}
              locked={locked}
              canSend={canEditProject(currentUser)}
              canReview={hasPermission(currentUser, AUTH_PERMISSIONS.reviewValuations)}
              canExport={canExport}
              saveStatus={saveStatus}
              hasUnsavedChanges={hasUnsavedChanges}
              onSave={handleSave}
              layoutRefresh={canEdit ? { pending: layoutRefreshState.pending, onRefresh: layoutRefreshState.refreshNow } : undefined}
            />
          ) : null}

          {!canEdit ? (
            <ReadOnlyValuationAlert
              reason={locked ? "concluded" : "role"}
              deliverablesOf={valuationId && hasPermission(currentUser, AUTH_PERMISSIONS.exportValuations) ? valuationId : null}
            />
          ) : null}
          <LocalDraftNotice offer={localDraft.offer} onDiscard={localDraft.discard} onRestore={restoreDraft} />
          {template ? <TemplateEditingNotice textsToReview={template.textsToReview} onChooseTexts={canEdit ? () => setTemplateTextsOpen(true) : undefined} /> : null}
          {!template && canEdit ? <InheritedTextsNotice sections={sections} onReviewed={(keys) => updateSections((current) => withTextsReviewed(current, keys))} /> : null}
          {unaccreditedNotice ? <UnaccreditedEditorAlert issuerIsCurrentUser={unaccreditedNotice.issuerIsCurrentUser} /> : null}
        </div>
      </section>

      {/* Almost no room above: the «Estás en» bar of a calculation sticks right under the Estado bar (video 9.5, 07:24). */}
      <div className="mx-auto w-full max-w-[1760px] px-2 pt-1 pb-2 sm:px-4 sm:pb-4 min-h-0 flex-1">
        {workspaceComposition.showEditor && !workspaceComposition.showPreview ? (
          <div id="valuation-form" className="h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain pb-4">
            {editorPanel}
          </div>
        ) : workspaceComposition.showPreview && !workspaceComposition.showEditor ? (
          <div id="valuation-preview" className="h-full min-h-0 min-w-0 overflow-hidden pb-4">
            {previewPanel}
          </div>
        ) : (
          // Only reachable on desktop: below lg the mode resolves to one pane.
          <ResizablePanelGroup
            orientation={splitLayout === "vertical" ? "horizontal" : "vertical"}
            className="h-full min-h-0 items-stretch"
          >
            {workspaceComposition.showPreview ? (
              <ResizablePanel
                id="valuation-preview"
                panelRef={previewPanelRef}
                defaultSize="50%"
                minSize="25%"
                maxSize="75%"
              >
                <div id="valuation-preview" className="h-full min-h-0 min-w-0 overflow-hidden pb-3">
                  {previewPanel}
                </div>
              </ResizablePanel>
            ) : null}
            {workspaceComposition.showSplitter ? (
              <ResizableHandle
                withHandle
                // A wider grab area than the hairline, so the divider is found and dragged with ease.
                className={cn("after:bg-transparent hover:bg-primary/40", splitLayout === "vertical" ? "mx-1 after:w-3" : "my-1 w-full after:h-3")}
              />
            ) : null}
            {workspaceComposition.showEditor ? (
              <ResizablePanel
                id="valuation-editor"
                panelRef={editorPanelRef}
                defaultSize="50%"
                minSize="25%"
                maxSize="75%"
              >
                <div
                  id="valuation-form"
                  className={cn(
                    "h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain pb-4",
                    splitLayout === "vertical" ? "pl-3" : "pt-3",
                  )}
                >
                  {editorPanel}
                </div>
              </ResizablePanel>
            ) : null}
          </ResizablePanelGroup>
        )}
      </div>
      {deliverablesNotice}
      {chargeDialog}
      <ConcludeValuationDialog
        open={concludeOpen}
        onOpenChange={setConcludeOpen}
        onConfirm={() => void handleConclude()}
        pending={lifecyclePending || saving}
        hasUnsavedChanges={hasUnsavedChanges}
        valuationId={valuationId ?? undefined}
        excluded={excludedApproaches}
        coverImagePending={!principalCoverImage && !removedCoverImage(sections)}
        images={() => documentImageRefs(sections, { cover: shownCoverImage(principalCoverImage, removedCoverImage(sections)), header: documentHeaderImage ?? (letterhead.logoUrl ? { title: "Logotipo", src: letterhead.logoUrl } : null) })}
        warnings={mismatches.length ? <ConclusionMismatchList {...mismatchActions} /> : null}
        pastDate={concludePastDate}
        annexesMisplaced={annexesMisplaced ? { onMoveToEnd: () => updateSections((current) => withAnnexesLast(current)) } : null}
      />
      <ConclusionMismatchDialog
        {...mismatchActions}
        open={mismatchesOpen}
        onOpenChange={setMismatchesOpen}
        onContinue={() => {
          setMismatchesOpen(false);
          void openPreview();
        }}
      />
      {valuationId ? (
        <ValuationNameDialog
          open={namingOpen}
          onOpenChange={setNamingOpen}
          valuationId={valuationId}
          ownName={ownName}
          automaticName={valuationIdentity(identified, display.parts).name}
          onSaved={setOwnName}
        />
      ) : null}
      <ReopenValuationDialog
        open={reopenOpen}
        onOpenChange={setReopenOpen}
        onConfirm={(reason) => void handleReopen(reason)}
        pending={lifecyclePending}
      />
      <SessionExpiredDialog
        open={sessionExpiredOpen}
        onOpenChange={setSessionExpiredOpen}
        onSave={() => void handleSave()}
        saving={saving}
      />
      <RemoveSectionDialog
        sectionName={removingSection ? sectionDisplayName(removingSection) : null}
        restorable={Boolean(removingSection && !removingSection.custom)}
        onOpenChange={(open) => { if (!open) setRemovingSectionId(null); }}
        onConfirm={() => { if (removingSection) handleRemoveSection(removingSection.id); }}
      />
      <UnsavedChangesExitDialog
        open={exitDialogOpen}
        description={exitDialogDescription(pendingExit)}
        onOpenChange={setExitDialogOpen}
        onExitWithoutSaving={exitWithoutSaving}
        onSaveAndExit={handleSaveAndExit}
        saving={saving}
      />
      {valuationId && canSaveAsTemplate ? (
        <SaveAsTemplateDialog
          open={templateDialogOpen}
          onOpenChange={setTemplateDialogOpen}
          valuationId={valuationId}
          saveFirst={saveBeforeTemplate}
          sections={sections}
          facts={{
            names: [meta.client, caratula.solicitante, caratula.propietario],
            locations: [meta.location],
            folios: [meta.folio, caratula.folio, caratula.numeroAvaluo],
          }}
        />
      ) : null}
      {template ? (
        <TemplateTextsDialog
          open={templateTextsOpen}
          onOpenChange={setTemplateTextsOpen}
          sections={sections}
          valuationTexts={template.valuationTexts}
          onChoose={(keys) => {
            template.chooseTexts(keys);
            void handleSave();
          }}
        />
      ) : null}
      </main>
    </Tabs>
    {/* Last in the page: what it lays out out of sight comes after the preview the appraiser sees. */}
    {pageCountProbe}
    </CroquisGeneratorProvider>
    </ConstructionCaptureProvider>
    </DeleteConfirmProvider>
    </StructureTransferProvider>
    </HeaderDatesProvider>
    </FirmListsProvider>
    </CustomUnitsProvider>
    </PrintVersionProvider>
    </PagePresentationProvider>
    </NumberPresentationProvider>
    </FormulaEditingProvider>
    </TableFormatScopeProvider>
    </DocumentSignersProvider>
    </UnaccreditedNoticeProvider>
    </AiAssistProvider>
  );
}
