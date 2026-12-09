"use client";

import { rankedBySearch, type RelationMode } from "@/features/valuations/services/link-relations";
import { LinkRelationsProvider } from "../editor/link-relation-choices";
import { ConceptCreationControl, conceptPreview } from "../editor/concept-creation-control";
import { toast } from "sonner";
import { isGeneratedBlock } from "@/features/valuations/calculation/market-document";
import { isMachineryPropertyKind } from "@/features/valuations/calculation/machinery-types";
import { captureDisplayBlocks, templateStripSpaceSection, urgentCapturePages, withCaptureFormulaResults, withTakenBlock, type CaptureDisplayBlock } from "@/features/valuations/calculation/capture-display";
import { isOwnApartado } from "@/features/valuations/calculation/generated-block-layout";
import { generatedTitleOf, generatedTitlePatch, hasOwnTitle } from "@/features/valuations/calculation/generated-titles";
import { useLiveFormulaTables } from "../editor/formula-editing";
import { generatedVisibilityPatch, isGeneratedOut, isPendingSettingsPatch, withPendingSettings, type VisibilityKind, type VisibilityState } from "@/features/valuations/calculation/generated-visibility";
import { CaptureSlotTarget, CaptureStore, CaptureStoreProvider, SECTION_TOP_SLOT, useCapturePages, useCaptureStore } from "../editor/capture-host";
import { COMPARABLE_TYPE_LABELS } from "@/features/valuations/calculation/market-types";
import { MARKET_ACCENT } from "@/features/valuations/components/calculation/market-accent";
import { generatedMarketOf, shownForActiveMarket, type ActiveMarket } from "@/features/valuations/components/workspace/model/active-market";
import { isConclusionCalculatedConcept } from "@/features/valuations/calculation/conclusion-document";
import { conclusiveLabelRefusal } from "@/features/valuations/services/intangible-labels";
import {
  ConceptCalculationLinkScope,
  ConceptValueFormatEverywhere,
  LongTextConceptEditor,
} from "../editor/concept-editor";
import { ValueChartStyleControl } from "../editor/value-chart-style-control";
import { AddMethodMenu } from "../editor/add-method-menu";
import { ConceptSelectionScope } from "../editor/concept-selection";
import {
  ApartadoTransferMenu,
  BlockTransferMenu,
  blockTitleStyleChoice,
  ContentItemSource,
  useSelectionTransfer,
  PasteApartadoButton,
  PasteBlockButton,
} from "../editor/structure-transfer-actions";
import { ImportBlockButton } from "./template-dialogs";
import { useCroquisGenerator } from "@/features/maps/components/croquis-generator";
import { croquisInsertLock } from "@/features/maps/croquis-document";
import { BlockCard } from "../editor/block-card";
import { BlockTitleContextMenu } from "../editor/block-title-context-menu";
import { ApartadoEditor } from "../editor/apartado-editor";
import {
  ADD_BLOCK_LABEL,
  ADD_SUBBLOCK_LABEL,
  BLOCK_TERM,
  GENERATED_APARTADO_CONCEPTS_REASON,
  GENERATED_BLOCK_REASON,
  PENDING_BLOCK_REASON,
  SUBBLOCK_TERM,
  blockToolbarLocks,
  blockToolbarState,
  CARATULA_CONCLUSION_DELETE_REASON,
  CARATULA_LONG_TEXT_SELECTION_REASON,
  CARATULA_PAGE_BREAK_REASON,
} from "../editor/block-toolbar";
import { ConfigHint } from "../editor/editor-config-panel";
import { calculatedSubblockDeletion, deleteConfirmation, useConfirmDelete } from "../editor/delete-confirm";
import {
  apartadoCrossBlockReason,
  apartadoDragBlockIds,
  structureLockReason,
  type TransferPosition,
} from "@/features/valuations/services/structure-transfer";
import { BlockFlowRenderer } from "../editor/block-flow-renderer";
import { AssumptionsDraftAssist, DraftScopeProvider, ApartadoSummaryDraft } from "../editor/draft-assist";
import type { EditorCapabilities } from "../editor/editor-capabilities";
import { EditableContentLayout } from "../editor/editable-content-layout-v2";

import {
  ActionStrip,
  ContentCreationControl,
} from "../editor/content-creation-control";

import { blockChartRows } from "../conclusion-preview-modules";
import { cleanText, hasTextToClean } from "@/features/valuations/services/text-cleanup";
import { CalculatedValuesEditor, CaratulaHeaderSettings } from "../editor/caratula-editor";
import { CaratulaSubjectFields } from "../editor/caratula-subject-fields";
import { CoverFields, CoverImageRow, useDocumentTitleEdit } from "../editor/cover-block-editor";
import { ThirdPartyDataNotice } from "../legal-notice";
import { ValuationSettingsPanel } from "../editor/valuation-settings-panel";
import { ReportInclusionBadge, SectionDocumentSettings } from "../editor/section-document-settings";
import { SignaturesEditor } from "../editor/signatures-editor";
import { WorkingNotesButton } from "../editor/working-notes-button";
import { GeneratedApartadoFlow, GeneratedApartadoFrame, RemovedApartados, RemovedTables } from "../editor/generated-apartado-flow";
import { GeneratedBlockTables } from "../editor/generated-block-tables";
import { GeneratedConcepts } from "../editor/generated-concepts";
import { blockTone, type SurfaceTone } from "../editor/surface-tone";
import { ComparableFichas } from "./comparable-fichas-panel";
import { isComparableFichasBlock } from "@/features/valuations/services/photo-layout";
import { blockLeftOutOfReport, excludedReportApproaches } from "@/features/valuations/services/report-approaches";

import { Check, Eye, EyeOff, GripVertical, PencilLine, Plus, Settings2, Trash2, X } from "lucide-react";
import { openValuationPlace, SETTINGS_SECTION_KEY } from "../calculation/calculation-precision-control";

import { ChangeEvent, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ensureTableV2 } from "@/features/valuations/services/table";
import { resequenceSections, sectionDisplayName } from "./model/section-numbering";
import type { DragEndEvent } from "@dnd-kit/core";
import { ContentDndScope, type ApartadoBlockMove } from "../editor/content-dnd-scope";
import { useStructureTransfer } from "./structure-transfer-context";
import {
  applyContentDropToBlocks,
  type ContentDropSource,
  type ContentDropTarget,
} from "@/features/valuations/services/content-drop";
import { contentMoveRulesForSection } from "@/features/valuations/services/content-move-rules";
import type { NewTableKind } from "./model/content-factories";
import { flattenSectionConcepts } from "./model/section-content";
import { resolveContentLayout } from "@/features/valuations/services/content-layout";
import { setColumnPresentation, clearColumnPresentation, clearConceptCellPresentations, setConceptCellsPresentation } from "@/features/valuations/services/concept-presentation";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldDescription, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type {
  AppSection,
  Block,
  CaratulaFormData,
  Concept,
  ConceptCreationKind,
  ConceptValueFormat,
  ContentLayout,
  ImageContent,
  Letterhead,
  PrincipalCoverImage,
  Apartado,
  TableContent,
  ValuationMeta,
} from "@/features/valuations/model";
import { COMPANY_HEADER_BLOCK_ID } from "@/features/valuations/services/caratula-company-header";
import {
  getCaratulaBlockKind,
  isConclusionNarrativeConcept,
  primaryCaratulaConclusionId,
} from "@/features/valuations/services/caratula-blocks";
import { appraisedGoodWording } from "@/features/valuations/services/appraised-good-wording";
import { apartadoDisplayLabel, getBlockFlowApartadoOrder } from "@/features/valuations/services/visible-numbering";
import { apartadoSides, resolveBlockFlowV2, moveBlockFlowV2ApartadoOneStep, canMoveBlockFlowV2ApartadoOneStep } from "@/features/valuations/services/block-flow";
import { apartadoRows, placeApartado } from "@/features/valuations/services/generated-apartado-flow";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";
import { ApproachHere, isApproachHereKey } from "../calculation/approach-here";
import {
  isTerrenoSection,
} from "@/features/valuations/sections/terreno";
import { cn, countLabel } from "@/lib/utils";
import { stripLeadingRomanNumeral } from "../datos-generales-display";
import { pinFullLinkResolution, type ExistingConceptRelationMode, resolveEffectiveConcept } from "@/features/valuations/concept-links";
import { canRemoveSection, SECTION_TITLE_MAX } from "@/features/valuations/services/section-edit-operations";
import { blockContentHidden, blockPrintsNothing } from "@/features/valuations/services/hidden-content";
import { pageBreakPatch, resolvePageBreak, resolvePageOrientation } from "@/features/valuations/services/document-structure";
import { isNumericConcept, supportsValueFormat } from "@/features/valuations/services/concept-value-format";
import { applyConceptCellFormat } from "@/features/valuations/services/concept-cell-format";
import { createConcept } from "@/features/valuations/components/workspace/model/content-factories";
import { pasteConceptRows } from "@/features/valuations/services/concept-paste";
import { applyTextMark, type TextMark } from "@/features/valuations/services/text-marks";
import { titlePrints, type BlockTitleStyle } from "@/features/valuations/services/block-title";
import { blockDisplayName, coverLinesBlock, shownCoverImage } from "@/features/valuations/services/cover-lines";
import { DOCUMENT_TITLE_MAX, documentPagePresentation } from "@/features/valuations/services/page-presentation";
import { DisclosureChevron } from "@/components/ui/disclosure-chevron";

const PRE_MARKET_EDITOR_SECTION_KEYS = new Set([
  "DATOS_GENERALES",
  "TERRENO",
  "CONSTRUCCION",
  "CONSIDERACIONES",
  "COSTOS",
]);

type ConceptReference = {
  concept: Concept;
  source: string;
};

/** One patch for every chosen concept, or one written for each. */
type ConceptsPatch = Partial<Concept> | ((concept: Concept) => Partial<Concept>);

const GENERIC_CONTENT_CAPABILITIES: Pick<EditorCapabilities, "apartados" | "concepts" | "images" | "tables"> = {
  apartados: true,
  concepts: true,
  images: true,
  tables: true,
};

function hasPreMarketSectionBoundary(section: AppSection) {
  return PRE_MARKET_EDITOR_SECTION_KEYS.has(getCanonicalSectionKey(section.id));
}

/**
 * Every section has the same controls: hide, delete, rename, import and add
 * blocks. A required one (carátula, datos generales, conclusión) shows hide
 * and delete disabled, saying why.
 */
function getSectionEditorCapabilities(section: AppSection): EditorCapabilities {
  return {
    visibility: canRemoveSection(section),
    delete: canRemoveSection(section),
  };
}

const REQUIRED_SECTION_HINT = "Sección obligatoria del dictamen: no se oculta ni se elimina";

/**
 * What "Agregar" offers in a Block: everything, except in the carátula, whose
 * Blocks hold concepts and subbloques only. The
 * structural controls are the same in every Block: see block-toolbar.ts.
 */
function getBlockContentCapabilities({ isCaratula }: { isCaratula: boolean }): EditorCapabilities {
  if (isCaratula) return { apartados: true, concepts: true };
  return { ...GENERIC_CONTENT_CAPABILITIES };
}

function getApartadoEditorCapabilities(): EditorCapabilities {
  return {
    ...GENERIC_CONTENT_CAPABILITIES,
    delete: true,
    move: true,
    pageBreak: true,
    visibility: true,
  };
}

function getCaratulaApartadoEditorCapabilities(): EditorCapabilities {
  return {
    concepts: true,
    delete: true,
    move: true,
    pageBreak: true,
    visibility: true,
  };
}


function collectConceptReferences(sections: AppSection[], currentBlockId: string): ConceptReference[] {
  return sections.flatMap((section) =>
    section.blocks.flatMap((block) => {
      const source = `${section.title} · ${block.title || section.title}`;
      const blockConcepts = block.concepts
        .filter((concept) => block.id !== currentBlockId || concept.label.trim() || concept.value.trim())
        .map((concept) => ({ concept, source: `${section.title} · ${blockDisplayName(section, block, concept) || section.title}` }));
      const subBlockConcepts = block.apartados.flatMap((subBlock) => {
        const subSource = `${source} › ${subBlock.title}`;
        return subBlock.concepts
          .filter((concept) => concept.label.trim() || concept.value.trim())
          .map((concept) => ({ concept, source: subSource }));
      });
      return [...blockConcepts, ...subBlockConcepts];
    }),
  );
}

/** The concepts of the valuation to reuse in a block, those matching the search. */
function searchedConceptReferences(sections: AppSection[], currentBlockId: string, search: string): ConceptReference[] {
  return rankedBySearch(collectConceptReferences(sections, currentBlockId), search, (reference) => ({
    title: reference.concept.label,
    rest: `${conceptPreview(reference.concept.value)} ${reference.source}`,
  }));
}

/** Every concept of the valuation, for links and drafts. */
function workspaceConcepts(sections: AppSection[]): Concept[] {
  return sections.flatMap((item) =>
    item.blocks.flatMap((sectionBlock) => [
      ...sectionBlock.concepts,
      ...sectionBlock.apartados.flatMap((subBlock) => subBlock.concepts),
    ]),
  );
}

export function ValuationEditorPanel(props: {
  section: AppSection;
  /**
   * The carátula is shown in two tabs (video 9.16, 00:00 and 10:02: «una
   * pestañita independiente… ya saquen la configuración de inicio de
   * carátula»): «settings», the valuation's configuration, the header of the
   * pages and the format of the document; «content», what the carátula
   * prints. Absent, both together.
   */
  caratulaView?: "settings" | "content";
  /** Calculation panel of the section (market approach), shown above its blocks. */
  calculationPanel?: ReactNode;
  /** In a market section, the tab and market open: only its pages show below (V7.2-01); the dictamen prints them all. */
  activeMarket?: ActiveMarket | null;
  allSections: AppSection[];
  readOnly: boolean;
  /** "Desvincular" / "Volver a vincular" of a concept the conclusion fills. */
  onSetConceptCalculationLink: (sectionId: string, conceptId: string, linked: boolean) => void;
  /** «Relación» of many concepts at once, whatever each is linked to. */
  onChangeConceptsRelation?: (conceptIds: string[], mode: RelationMode, isCalculated: (concept: Concept) => boolean) => void;
  onAddBlock: (sectionId: string, ready?: Block) => void;
  onAddConcept: (sectionId: string, blockId: string, type?: ConceptCreationKind) => void;
  onAddConceptFromExisting: (sectionId: string, blockId: string, source: Concept, mode: "copy" | "full" | "value", apartadoId?: string) => void;
  onAddImage: (sectionId: string, blockId: string, event: ChangeEvent<HTMLInputElement>, apartadoId?: string, replaceImageId?: string) => void;
  onAddApartado: (sectionId: string, blockId: string) => void;
  onAddSubConcept: (sectionId: string, blockId: string, apartadoId: string, type?: ConceptCreationKind) => void;
  onAddTable: (sectionId: string, blockId: string, apartadoId?: string, kind?: NewTableKind) => void;
  onAddTableColumn: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onAddTableRow: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onBlockDragEnd: (sectionId: string, event: DragEndEvent) => void;
  /** "Duplicar" of one or several concepts: a copy after each, in one step. */
  onDuplicateConcepts: (sectionId: string, blockId: string, conceptIds: string[], apartadoId?: string) => void;
  onMoveBlock: (sectionId: string, blockId: string, direction: -1 | 1) => void;
  onRemoveBlock: (sectionId: string, blockId: string) => void;
  onRemoveConcept: (sectionId: string, blockId: string, conceptId: string) => void;
  /** Several concepts deleted at once, in one step. */
  onRemoveConcepts: (sectionId: string, blockId: string, conceptIds: string[], apartadoId?: string) => void;
  onRemoveImage: (sectionId: string, blockId: string, imageId: string, apartadoId?: string) => void;
  onRemoveApartado: (sectionId: string, blockId: string, apartadoId: string) => void;
  /** Asks to delete the section; the workspace confirms first. */
  onRemoveSection?: (sectionId: string) => void;
  /** Renames the section, as its tab does. */
  onRenameSection?: (sectionId: string, title: string) => void;
  onRemoveSubConcept: (sectionId: string, blockId: string, apartadoId: string, conceptId: string) => void;
  onRemoveTable: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onUpdateBlock: (sectionId: string, blockId: string, patch: Partial<Block>) => void;
  onUpdateSection: (sectionId: string, patch: Partial<AppSection>) => void;
  onUpdateConcept: (sectionId: string, blockId: string, conceptId: string, patch: Partial<Concept>) => void;
  /** The same patch to several concepts at once, in one step. */
  onUpdateConcepts: (sectionId: string, blockId: string, conceptIds: string[], patch: ConceptsPatch, apartadoId?: string) => void;
  onUpdateConceptEverywhere: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onEditConceptOnlyHere: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onChangeConceptRelation: (conceptId: string, mode: ExistingConceptRelationMode, sourceConceptId?: string) => void;
  onUnlinkConcept: (conceptId: string) => void;
  onUpdateImage: (sectionId: string, blockId: string, imageId: string, patch: Partial<ImageContent>, apartadoId?: string) => void;
  onUpdateApartado: (sectionId: string, blockId: string, apartadoId: string, patch: Partial<Apartado>) => void;
  onUpdateSubConcept: (
    sectionId: string,
    blockId: string,
    apartadoId: string,
    conceptId: string,
    patch: Partial<Concept>,
  ) => void;
  onUpdateTable: (
    sectionId: string,
    blockId: string,
    tableId: string,
    updater: (table: TableContent) => TableContent,
    apartadoId?: string,
  ) => void;
  caratula?: CaratulaFormData;
  meta?: ValuationMeta;
  onUpdateCaratula?: (patch: Partial<CaratulaFormData>) => void;
  onUpdateMeta?: (patch: Partial<ValuationMeta>) => void;
  documentHeaderImage?: ImageContent | null;
  /** The firm's data: «Encabezado del documento» shows them where the valuation has none (video 9.7, 11:48). */
  letterhead?: Letterhead | null;
  documentHeaderImageUploading?: boolean;
  onDocumentHeaderImageRemove?: () => void;
  onDocumentHeaderImageUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
  principalCoverImage?: PrincipalCoverImage | null;
  principalCoverImageAvailable?: boolean;
  /** The editor is on a template of the firm, not on a valuation. */
  editingTemplate?: boolean;
  principalCoverImageUploading?: boolean;
  onPrincipalCoverImageUpload?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** The valuation, for the precision of the calculation in the carátula's settings. */
  valuationId?: string | null;
}) {
  const { section } = props;

  const isCaratula = section.id === "caratula";
  const caratulaSettingsOnly = isCaratula && props.caratulaView === "settings";
  const caratulaContentOnly = isCaratula && props.caratulaView === "content";
  const isDatosGenerales =
    section.id === "datos" || getCanonicalSectionKey(section.id) === "DATOS_GENERALES";
  const isTerreno = isTerrenoSection(section);
  const sectionCapabilities = getSectionEditorCapabilities(section);
  const [renaming, setRenaming] = useState(false);
  const sectionKey = getCanonicalSectionKey(section.id);
  // In every section: a signature or a datum of a signer follows the carátula's signatures wherever it is.
  const calculationLink = {
    isCalculated: (concept: Concept) => isConclusionCalculatedConcept(sectionKey, concept),
    onSetLinked: (conceptId: string, linked: boolean) => props.onSetConceptCalculationLink(section.id, conceptId, linked),
  };
  // «Relación» of every link, one concept or many (video 9.7, 09:21–11:01).
  const linkRelations = props.onChangeConceptsRelation && !props.readOnly ? {
    isCalculated: calculationLink.isCalculated,
    documentConcepts: () => workspaceConcepts(props.allSections),
    apply: (conceptIds: string[], mode: RelationMode) => props.onChangeConceptsRelation?.(conceptIds, mode, calculationLink.isCalculated),
  } : null;
  // One word in every tab: a tab is a section, what it holds are blocks ("+ Sección" used to create a block).
  const blocksTerm = `${BLOCK_TERM}s`;
  const subBlocksTerm = `${SUBBLOCK_TERM}s`;
  const editableBlocks = useMemo(
    () => section.blocks.filter((block) => !(isCaratula && block.id === COMPANY_HEADER_BLOCK_ID)),
    [section.blocks, isCaratula],
  );
  // The conclusion that prints the commercial value carries its fields in the editor too.
  const valueConclusionId = isCaratula ? primaryCaratulaConclusionId(editableBlocks) : null;
  // Kept with the header block, which every carátula has, with or without a conclusion block.
  const headerBlock = isCaratula ? section.blocks.find((block) => block.id === COMPANY_HEADER_BLOCK_ID) : undefined;
  const calculatedValuesEditor = isCaratula && props.caratula && props.onUpdateCaratula ? (
    <CalculatedValuesEditor
      caratula={props.caratula}
      readOnly={props.readOnly}
      onUpdate={props.onUpdateCaratula}
      valueTitle={headerBlock ? {
        value: headerBlock.valueTitle ?? "",
        automatic: appraisedGoodWording(props.meta?.propertyKind, props.meta?.essence).commercialValueTitle,
        onChange: (valueTitle) => props.onUpdateBlock(section.id, headerBlock.id, { valueTitle }),
      } : undefined}
    />
  ) : null;
  // A market section shows the pages of the market open in its panel; the appraiser's own blocks always show.
  const shownBlocks = useMemo(() => editableBlocks.filter((block) => shownForActiveMarket(block, props.activeMarket)), [editableBlocks, props.activeMarket]);
  // The pages of the section's calculation as its capture holds them: each of their tables shows once and is where it is captured.
  const [captureStore] = useState(() => new CaptureStore());
  const liveCapturePages = useCapturePages(captureStore);
  const deferredCapturePages = useDeferredValue(liveCapturePages);
  const capturePages = useMemo(() => urgentCapturePages(liveCapturePages, deferredCapturePages), [liveCapturePages, deferredCapturePages]);
  // The formulas of its tables read the rest of the valuation as it is on screen (video 9.16, 18:00).
  const displayBlocks = useMemo(
    () => withCaptureFormulaResults(captureDisplayBlocks(shownBlocks, capturePages, section.pendingBlocks), section.id, props.allSections),
    [shownBlocks, capturePages, section.pendingBlocks, section.id, props.allSections],
  );
  // The formulas read those tables as they are on screen: the index of the valuation takes them while the section is open.
  const liveBlocks = useMemo(
    () => (capturePages ? captureDisplayBlocks(section.blocks, capturePages, section.pendingBlocks).filter((item) => item.capture).map((item) => item.block) : NO_BLOCKS),
    [section.blocks, section.pendingBlocks, capturePages],
  );
  useLiveFormulaTables(liveBlocks);
  // The numbers the blocks the dictamen does not have yet will take, as if the calculation had written them.
  const pendingLabels = pendingBlockLabels(section, props.allSections, displayBlocks);
  const sortableBlockIds = displayBlocks.map(({ block }) => block.id);
  // The room of the strip of template blocks stays once the first result takes the strip away (see templateStripSpaceSection).
  const hasPlaceholders = displayBlocks.some((item) => item.placeholder);
  const [stripSpaceSection, setStripSpaceSection] = useState<string | null>(null);
  const nextStripSpaceSection = templateStripSpaceSection(stripSpaceSection, section.id, hasPlaceholders);
  if (nextStripSpaceSection !== stripSpaceSection) setStripSpaceSection(nextStripSpaceSection);
  // Content moves between the Blocks of the section, except where something else owns it.
  const moveRules = useMemo(() => contentMoveRulesForSection(section), [section]);
  const transfer = useStructureTransfer();
  const handleContentDrop = (source: ContentDropSource, target: ContentDropTarget) => {
    // A concept chosen with "Seleccionar conceptos" takes the rest of the selection along.
    if (source.groupIds && transfer) {
      transfer.dropConceptGroup(section.id, source, source.groupIds, target, moveRules);
      return;
    }
    // A full link reads from its first concept in document order: settle it before the order changes.
    const pinned = source.itemType === "concept"
      ? new Map(
          pinFullLinkResolution(source.itemId, flattenSectionConcepts(props.allSections))
            .map((concept) => [concept.id, concept]),
        )
      : new Map<string, Concept>();
    const settle = (concept: Concept) => pinned.get(concept.id) ?? concept;
    const blocks = pinned.size === 0 ? section.blocks : section.blocks.map((block) => ({
      ...block,
      concepts: block.concepts.map(settle),
      apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.map(settle) })),
    }));

    const result = applyContentDropToBlocks(blocks, source, target, moveRules);
    // One update for the section keeps the move a single undo step.
    if (result.changed) props.onUpdateSection(section.id, { blocks: result.blocks });
  };
  // Apartados travel by drag between the Blocks that may give and take them, as with "Mover a…", in the carátula too.
  const apartadoBlockIds = useMemo(() => apartadoDragBlockIds(section), [section]);
  const apartadoMoveReason = (blockId: string, apartadoId: string) => {
    const apartado = section.blocks.find((block) => block.id === blockId)?.apartados.find((item) => item.id === apartadoId);
    return apartado ? apartadoCrossBlockReason(section, apartado) : null;
  };
  const handleApartadoBlockMove = ({ apartadoId, fromBlockId, toBlockId, boundary, beside }: ApartadoBlockMove) => {
    if (!transfer) return;
    if (beside) {
      transfer.moveApartado({ sectionId: section.id, blockId: fromBlockId, apartadoId }, { sectionId: section.id, blockId: toBlockId }, { placement: "end" }, beside);
      return;
    }
    const destination = section.blocks.find((block) => block.id === toBlockId);
    const flowRow = boundary && destination ? resolveBlockFlowV2(destination)?.rows.find((row) => row.id === boundary.structuralRowId) : undefined;
    const first = flowRow?.items[0];
    const position: TransferPosition = !boundary || !first
      ? { placement: "end" }
      : {
          placement: boundary.placement,
          anchor: first.type === "apartado" ? { type: "apartado", apartadoId: first.apartadoId } : { type: "row", rowId: first.rowId },
        };
    transfer.moveApartado({ sectionId: section.id, blockId: fromBlockId, apartadoId }, { sectionId: section.id, blockId: toBlockId }, position);
  };
  /**
   * A block the dictamen does not have yet, taken into the document before a
   * change that is not one of its settings (moving it, adding to it, a format):
   * from then on it is edited as any block and prints with its first result.
   * Once per change, though a click calls it twice before the editor redraws.
   */
  const take = (blockId: string) => {
    // Taken from these blocks already: the editor has not redrawn since.
    const already = TAKEN_FROM.get(section.blocks) ?? new Set<string>();
    if (already.has(blockId)) return;
    const taken = withTakenBlock(section, displayBlocks, blockId);
    if (!taken) return;
    TAKEN_FROM.set(section.blocks, already.add(blockId));
    props.onUpdateSection(section.id, taken);
  };
  // `shownIndex`: its place among the blocks on screen, which the surfaces alternate by (a market tab shows only its own).
  const renderBlockEditor = (block: Block, blockIndex: number, blockCount: number, capture?: { pending: boolean }, shownIndex = blockIndex) => {
    const tone = blockTone(shownIndex);
    if (!isGeneratedBlock(block)) return renderOwnBlockEditor(block, blockIndex, blockCount, tone);
    // What the appraiser does to a pending block takes it first: then it is done to it as to any block.
    const taking = <A extends unknown[]>(run: (...args: A) => void) => (capture?.pending ? (...args: A) => { take(block.id); run(...args); } : run);
    return (
    <GeneratedBlockEditor
      key={block.id}
      block={block}
      blockCount={blockCount}
      blockIndex={blockIndex}
      tone={tone}
      capture={capture ? { ...capture, reason: capturePages?.unprintedReason ?? null, unprinted: capturePages?.unprinted ?? {} } : undefined}
      pendingLabel={pendingLabels.get(block.id) ?? ""}
      readOnly={props.readOnly}
      section={section}
      onTake={capture?.pending ? () => take(block.id) : undefined}
      onMoveBlock={taking(props.onMoveBlock)}
      onUpdateBlock={(patch) => (capture?.pending && isPendingSettingsPatch(patch)
        ? props.onUpdateSection(section.id, { pendingBlocks: withPendingSettings(section.pendingBlocks, block.id, patch) })
        : taking(props.onUpdateBlock)(section.id, block.id, patch))}
      onUpdateTable={taking((tableId: string, updater: (table: TableContent) => TableContent, apartadoId?: string) => props.onUpdateTable(section.id, block.id, tableId, updater, apartadoId))}
      onAddTable={taking((apartadoId?: string, kind?: NewTableKind) => props.onAddTable(section.id, block.id, apartadoId, kind))}
      onAddTableColumn={taking((tableId: string, apartadoId?: string) => props.onAddTableColumn(section.id, block.id, tableId, apartadoId))}
      onAddTableRow={taking((tableId: string, apartadoId?: string) => props.onAddTableRow(section.id, block.id, tableId, apartadoId))}
      onRemoveTable={taking((tableId: string, apartadoId?: string) => props.onRemoveTable(section.id, block.id, tableId, apartadoId))}
      allSections={props.allSections}
      editor={props}
      onAddApartado={taking(() => props.onAddApartado(section.id, block.id))}
    />
    );
  };
  const renderOwnBlockEditor = (block: Block, blockIndex: number, blockCount: number, tone: SurfaceTone) => (
    <SortableBlockEditor
      key={block.id}
      block={block}
      blockCount={blockCount}
      blockIndex={blockIndex}
      tone={tone}
      readOnly={props.readOnly}
      section={section}
      allSections={props.allSections}
      onAddConcept={props.onAddConcept}
      onAddConceptFromExisting={props.onAddConceptFromExisting}
      onAddImage={props.onAddImage}
      onAddApartado={props.onAddApartado}
      onAddSubConcept={props.onAddSubConcept}
      onAddTable={props.onAddTable}
      onAddTableColumn={props.onAddTableColumn}
      onAddTableRow={props.onAddTableRow}
      onDuplicateConcepts={props.onDuplicateConcepts}
      onMoveBlock={props.onMoveBlock}
      onRemoveBlock={props.onRemoveBlock}
      onRemoveConcept={props.onRemoveConcept}
      onRemoveConcepts={props.onRemoveConcepts}
      onRemoveImage={props.onRemoveImage}
      onRemoveApartado={props.onRemoveApartado}
      onRemoveSubConcept={props.onRemoveSubConcept}
      onRemoveTable={props.onRemoveTable}
      onUpdateBlock={props.onUpdateBlock}
      onUpdateConcept={props.onUpdateConcept}
      onUpdateConcepts={props.onUpdateConcepts}
      onUpdateConceptEverywhere={props.onUpdateConceptEverywhere}
      onEditConceptOnlyHere={props.onEditConceptOnlyHere}
      onChangeConceptRelation={props.onChangeConceptRelation}
      onUnlinkConcept={props.onUnlinkConcept}
      onUpdateImage={props.onUpdateImage}
      onUpdateApartado={props.onUpdateApartado}
      onUpdateSubConcept={props.onUpdateSubConcept}
      onUpdateTable={props.onUpdateTable}
      sectionCapabilities={sectionCapabilities}
      conclusionExtra={block.id === valueConclusionId ? calculatedValuesEditor : null}
    />
  );

  return (
    // Clipped, not hidden: the "Seleccionar conceptos" bar sticks to the top of the editor through it.
    <Card className="min-h-[680px] overflow-clip rounded-2xl shadow-soft">
      {/* The section is the top of the hierarchy: its name in the display face, ruled off from its blocks. */}
      <CardHeader className="border-b">
        <CardTitle className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance">
          {renaming && props.onRenameSection ? (
            <SectionTitleField
              title={section.title}
              onCommit={(title) => {
                setRenaming(false);
                props.onRenameSection?.(section.id, title);
              }}
              onCancel={() => setRenaming(false)}
            />
          ) : caratulaSettingsOnly
            ? "Configuración del avalúo"
          : caratulaContentOnly
            ? "Carátula"
          : isCaratula
            ? "Encabezado del Avalúo"
            : isDatosGenerales
              ? "Datos generales"
            : isTerreno
              ? `${section.label} ${section.title}`
            : sectionDisplayName(section)}
          <span className={cn("ml-2 inline-flex align-middle font-sans tracking-normal", caratulaSettingsOnly && "hidden")}><ReportInclusionBadge section={section} machinery={isMachineryPropertyKind(props.meta?.propertyKind)} /></span>
        </CardTitle>
        <CardDescription>
          {caratulaSettingsOnly
            ? "Lo que se aplica a todo el avalúo: qué se valúa, el encabezado de todas las páginas (folio, fecha, vigencia) y el formato del documento."
            : caratulaContentOnly
              ? "Lo que se imprime en la portada: título, ubicación, imagen principal, sus bloques y las firmas."
            : isCaratula
            ? "Edita aquí los datos generales que aparecen en el encabezado de todas las secciones."
            : isTerreno
              ? `Edita aquí la información del terreno. Agrega y ordena ${blocksTerm}, ${subBlocksTerm}, conceptos, tablas e imágenes.`
            : `Formato de la sección. Agrega y ordena ${blocksTerm}, ${subBlocksTerm}, conceptos, tablas e imágenes.`}
        </CardDescription>
        <CardAction className={cn("flex flex-wrap gap-2", caratulaSettingsOnly && "hidden")}>
          {!props.editingTemplate ? (
            <WorkingNotesButton
              sectionTitle={section.title}
              notes={section.workingNotes}
              readOnly={props.readOnly}
              canUpload={Boolean(props.valuationId)}
              onChange={(workingNotes) => props.onUpdateSection(section.id, { workingNotes: workingNotes.length ? workingNotes : undefined })}
            />
          ) : null}
          <SectionHeaderActions
            section={section}
            capabilities={sectionCapabilities}
            readOnly={props.readOnly}
            renaming={renaming}
            onStartRename={() => setRenaming(true)}
            onVisibleChange={(enabled) => props.onUpdateSection(section.id, { enabled })}
            onRemove={props.onRemoveSection ? () => props.onRemoveSection?.(section.id) : undefined}
            onRename={props.onRenameSection}
          />
          {!isCaratula ? (
            <>
              <PasteBlockButton section={section} />
              <ImportBlockButton section={section} />
              {section.custom || getCanonicalSectionKey(section.id) === "METODOS_ALTERNATIVOS" ? (
                <AddMethodMenu
                  readOnly={props.readOnly}
                  onAdd={(block) => {
                    props.onAddBlock(section.id, block);
                    // A machinery valuation starts with the section hidden: adding a method is wanting it in the dictamen.
                    if (section.enabled === false) props.onUpdateSection(section.id, { enabled: true });
                  }}
                />
              ) : null}
              <Button type="button" size="sm" disabled={props.readOnly} title="Agregar un bloque al final de la sección" onClick={() => props.onAddBlock(section.id)}>
                <Plus />
                {ADD_BLOCK_LABEL}
              </Button>
            </>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        <CaptureStoreProvider value={captureStore}>
        <ConceptValueFormatEverywhere enabled={!isCaratula}>
        <ConceptCalculationLinkScope value={calculationLink}>
        <LinkRelationsProvider value={linkRelations}>
        {caratulaContentOnly ? (
          <OpenValuationSettings />
        ) : isCaratula ? (
          <ValuationSettingsPanel
            bare={caratulaSettingsOnly}
            section={section}
            readOnly={props.readOnly}
            valuationId={props.valuationId}
            onUpdateSection={props.onUpdateSection}
            subject={props.meta && props.onUpdateMeta ? <CaratulaSubjectFields meta={props.meta} readOnly={props.readOnly} onUpdateMeta={props.onUpdateMeta} /> : null}
            header={props.caratula && props.meta && props.onUpdateCaratula ? (
              <CaratulaHeaderSettings
                caratula={props.caratula}
                meta={props.meta}
                readOnly={props.readOnly}
                onUpdate={props.onUpdateCaratula}
                headerImage={props.documentHeaderImage ?? null}
                letterhead={props.letterhead}
                headerImageUploading={props.documentHeaderImageUploading ?? false}
                onHeaderImageRemove={props.onDocumentHeaderImageRemove}
                onHeaderImageUpload={props.onDocumentHeaderImageUpload}
              />
            ) : null}
          />
        ) : (
          <SectionDocumentSettings section={section} allSections={props.allSections} readOnly={props.readOnly} onUpdateSection={props.onUpdateSection} machinery={isMachineryPropertyKind(props.meta?.propertyKind)} />
        )}
        {/* Matrix 1.4: where the solicitante and the propietario are captured, once per tab (a template has no third parties). */}
        {props.valuationId && ((isCaratula && !caratulaSettingsOnly) || isDatosGenerales) ? <ThirdPartyDataNotice /> : null}
        {/* Where the appraiser is (a market's «Estás en»), in sight over the whole section while it scrolls (video 8.7). */}
        <CaptureSlotTarget address={{ table: SECTION_TOP_SLOT, part: "before" }} className="sticky top-0 z-20 empty:hidden" />
        {/* The other calculations say where the appraiser is too, in their colour (video 9.5, 06:10). */}
        {props.calculationPanel && isApproachHereKey(sectionKey) ? (
          <div className="sticky top-0 z-20"><ApproachHere approach={sectionKey} /></div>
        ) : null}
        {/* The calculation panels save on their own: Ctrl+Z in their fields is the browser's (or the panel's) own. */}
        {props.calculationPanel ? <div data-native-undo="" data-calculation-panel="">{props.calculationPanel}</div> : null}
        {caratulaSettingsOnly ? null : isCaratula ? (
          <ContentDndScope
            id={`blocks-${section.id}`}
            blockIds={sortableBlockIds}
            moveRules={moveRules}
            onBlockDragEnd={(event) => props.onBlockDragEnd(section.id, event)}
            onContentDrop={handleContentDrop}
            apartadoBlockIds={apartadoBlockIds}
            apartadoMoveReason={apartadoMoveReason}
            onApartadoBlockMove={handleApartadoBlockMove}
          >
            <SortableContext items={sortableBlockIds} strategy={verticalListSortingStrategy}>
              <div className="space-y-4">
                {/* One list, as in every section: the assumptions and the conclusion move like any block (video 5.5). */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <FieldTitle>Bloques de la carátula</FieldTitle>
                    <div className="flex flex-wrap gap-2">
                      <PasteBlockButton section={section} />
                      {/* Blocks of another valuation's or a template's carátula, or any block made of concepts (video 8.5, 0:12). */}
                      <ImportBlockButton section={section} />
                      <Button
                        type="button"
                        size="sm"
                        disabled={props.readOnly}
                        title="Agregar un bloque a la carátula, antes de los supuestos y la conclusión"
                        onClick={() => props.onAddBlock(section.id)}
                      >
                        <Plus />
                        {ADD_BLOCK_LABEL}
                      </Button>
                    </div>
                  </div>
                  {headerBlock ? <CoverBlockEditor editor={props} section={section} block={headerBlock} /> : null}
                  {/* The header block is the first, white surface: the others alternate after it. */}
                  {editableBlocks.map((block, index) => renderBlockEditor(block, index, editableBlocks.length, undefined, headerBlock ? index + 1 : index))}
                  {valueConclusionId ? null : calculatedValuesEditor}
                </section>

                {props.caratula && props.onUpdateCaratula ? (
                  <SignaturesEditor
                    description="Quienes firman el dictamen, cada quien con su cédula profesional. Se imprimen en este orden."
                    idPrefix="caratula-firma"
                    signatures={props.caratula.firmas}
                    readOnly={props.readOnly}
                    onChange={(firmas) => props.onUpdateCaratula?.({ firmas })}
                  />
                ) : null}
              </div>
            </SortableContext>
          </ContentDndScope>
        ) : (
          <ContentDndScope
            id={`blocks-${section.id}`}
            blockIds={sortableBlockIds}
            moveRules={moveRules}
            onBlockDragEnd={(event) => props.onBlockDragEnd(section.id, event)}
            onContentDrop={handleContentDrop}
            apartadoBlockIds={apartadoBlockIds}
            apartadoMoveReason={apartadoMoveReason}
            onApartadoBlockMove={handleApartadoBlockMove}
          >
            <SortableContext items={sortableBlockIds} strategy={verticalListSortingStrategy}>
              <div className="space-y-4">
                {displayBlocks.filter((item) => !item.placeholder).map(({ block, pending, capture }, shownIndex) => renderBlockEditor(
                  block,
                  editableBlocks.findIndex((item) => item.id === block.id),
                  editableBlocks.length,
                  capture ? { pending } : undefined,
                  shownIndex,
                ))}
                {/* The template's blocks the calculation will replace: they print until it does, so they stay within reach, apart from the capture. */}
                {hasPlaceholders ? (
                  <details className="grid gap-3 rounded-lg border border-dashed p-3" data-template-placeholders="">
                    <summary className="cursor-pointer text-sm font-medium">
                      <DisclosureChevron className="mr-1.5 inline-block align-[-3px]" />
                      Texto de la plantilla que se sustituirá ({displayBlocks.filter((item) => item.placeholder).length})
                      <span className="ml-2 text-xs font-normal text-muted-foreground">Los bloques que la plantilla trae para esta sección. Se imprimen hasta que el cálculo tenga resultado; después los sustituyen las tablas del cálculo, arriba.</span>
                    </summary>
                    <div className="mt-3 space-y-4">
                      {displayBlocks.filter((item) => item.placeholder).map(({ block }, shownIndex) => renderBlockEditor(block, editableBlocks.findIndex((item) => item.id === block.id), editableBlocks.length, undefined, shownIndex))}
                    </div>
                  </details>
                ) : nextStripSpaceSection === section.id ? (
                  <div aria-hidden className="h-12" data-template-placeholders-space="" />
                ) : null}
              </div>
            </SortableContext>
          </ContentDndScope>
        )}
        </LinkRelationsProvider>
        </ConceptCalculationLinkScope>
        </ConceptValueFormatEverywhere>
        </CaptureStoreProvider>
      </CardContent>
    </Card>
  );
}




/**
 * Where the carátula's configuration went: its own tab, «Configuración»
 * (video 9.16, 00:00). One line, so whoever looks for it here finds it.
 */
function OpenValuationSettings() {
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground" data-valuation-settings-moved="">
      <Settings2 className="size-4 shrink-0" aria-hidden />
      Qué se valúa, el encabezado de las páginas (folio, fecha, vigencia) y el formato del documento están en la pestaña «Configuración».
      <Button type="button" size="xs" variant="outline" onClick={() => openValuationPlace({ sectionKey: SETTINGS_SECTION_KEY })}>
        Ir a Configuración
      </Button>
    </p>
  );
}

const NO_BLOCKS: Block[] = [];

function SortableBlockEditor(props: {
  section: AppSection;
  allSections: AppSection[];
  block: Block;
  blockCount: number;
  blockIndex: number;
  tone: SurfaceTone;
  readOnly: boolean;
  sectionCapabilities: EditorCapabilities;
  onAddConcept: (sectionId: string, blockId: string, type?: ConceptCreationKind) => void;
  onAddConceptFromExisting: (sectionId: string, blockId: string, source: Concept, mode: "copy" | "full" | "value", apartadoId?: string) => void;
  onAddImage: (sectionId: string, blockId: string, event: ChangeEvent<HTMLInputElement>, apartadoId?: string, replaceImageId?: string) => void;
  onAddApartado: (sectionId: string, blockId: string) => void;
  onAddSubConcept: (sectionId: string, blockId: string, apartadoId: string, type?: ConceptCreationKind) => void;
  onAddTable: (sectionId: string, blockId: string, apartadoId?: string, kind?: NewTableKind) => void;
  onAddTableColumn: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onAddTableRow: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onDuplicateConcepts: (sectionId: string, blockId: string, conceptIds: string[], apartadoId?: string) => void;
  onMoveBlock: (sectionId: string, blockId: string, direction: -1 | 1) => void;
  onRemoveBlock: (sectionId: string, blockId: string) => void;
  onRemoveConcept: (sectionId: string, blockId: string, conceptId: string) => void;
  onRemoveConcepts: (sectionId: string, blockId: string, conceptIds: string[], apartadoId?: string) => void;
  onRemoveImage: (sectionId: string, blockId: string, imageId: string, apartadoId?: string) => void;
  onRemoveApartado: (sectionId: string, blockId: string, apartadoId: string) => void;
  onRemoveSubConcept: (sectionId: string, blockId: string, apartadoId: string, conceptId: string) => void;
  onRemoveTable: (sectionId: string, blockId: string, tableId: string, apartadoId?: string) => void;
  onUpdateBlock: (sectionId: string, blockId: string, patch: Partial<Block>) => void;
  onUpdateConcept: (sectionId: string, blockId: string, conceptId: string, patch: Partial<Concept>) => void;
  onUpdateConcepts: (sectionId: string, blockId: string, conceptIds: string[], patch: ConceptsPatch, apartadoId?: string) => void;
  onUpdateConceptEverywhere: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onEditConceptOnlyHere: (conceptId: string, patch: Partial<Pick<Concept, "label" | "value">>) => void;
  onChangeConceptRelation: (conceptId: string, mode: ExistingConceptRelationMode, sourceConceptId?: string) => void;
  onUnlinkConcept: (conceptId: string) => void;
  onUpdateImage: (sectionId: string, blockId: string, imageId: string, patch: Partial<ImageContent>, apartadoId?: string) => void;
  onUpdateApartado: (sectionId: string, blockId: string, apartadoId: string, patch: Partial<Apartado>) => void;
  onUpdateSubConcept: (
    sectionId: string,
    blockId: string,
    apartadoId: string,
    conceptId: string,
    patch: Partial<Concept>,
  ) => void;
  onUpdateTable: (
    sectionId: string,
    blockId: string,
    tableId: string,
    updater: (table: TableContent) => TableContent,
    apartadoId?: string,
  ) => void;
  /** The commercial value and its words, in the conclusion that prints them. */
  conclusionExtra?: ReactNode;
}) {
  const { allSections, block, readOnly, section } = props;
  const isCaratula = section.id === "caratula";
  const hasSectionBoundary = hasPreMarketSectionBoundary(section);
  // The ⋮ menu of a concept offers the same in every section: spacing, format, indent, duplicate, move, delete.
  const hasConceptLayoutControls = true;
  // One word on the buttons of every section (observations of 27 Oct 2026).
  const subBlockButtonLabel = ADD_SUBBLOCK_LABEL;
  const caratulaBlockKind = isCaratula ? getCaratulaBlockKind(block) : "intermediate";
  // The only conclusion prints the commercial value: it stays, the rest of the carátula's blocks go like any other.
  const isOnlyConclusion = isCaratula && caratulaBlockKind === "conclusion"
    && section.blocks.filter((item) => item.id !== COMPANY_HEADER_BLOCK_ID && getCaratulaBlockKind(item) === "conclusion").length === 1;
  const blockCapabilities = getBlockContentCapabilities({ isCaratula });
  // The same toolbar in every Block; what cannot apply here is disabled and says why.
  const toolbar = blockToolbarState({
    kind: isCaratula ? "caratula-block" : "content",
    readOnly,
    transferLock: structureLockReason(section, block.id),
    deleteLock: isOnlyConclusion ? CARATULA_CONCLUSION_DELETE_REASON : null,
  });
  const locks = blockToolbarLocks(toolbar);
  const confirmDelete = useConfirmDelete();
  // Images and tables are chosen with its concepts, to move, copy, duplicate or delete them together.
  const blockSelection = useSelectionTransfer({ sectionId: section.id, blockId: block.id }, block);
  // «Imprimir título» (video 7.1): the same choice in the ⋮ and in the right-click menu of the title (subbloques: ContentApartadoEditor).
  const printBlockTitle = {
    printed: !block.titleHidden,
    onChange: (printed: boolean) => props.onUpdateBlock(section.id, block.id, { titleHidden: printed ? undefined : true }),
  };
  const titleStyle = blockTitleStyleChoice(block, (patch) => props.onUpdateBlock(section.id, block.id, patch));
  // «Agregar → Croquis de localización» (V5.7-01): the croquis generator for this block or one of its subbloques.
  const croquisGenerator = useCroquisGenerator();
  const apartadoCapabilities = isCaratula
    ? getCaratulaApartadoEditorCapabilities()
    : getApartadoEditorCapabilities();
  const usesCompactConceptSystem = true;
  const conclusionNarrativeConcepts = block.concepts.filter(isConclusionNarrativeConcept);
  // A text of the assumptions or the conclusion goes like any concept: asking first, back with "Deshacer".
  const removeLongText = (concept: Concept) => confirmDelete({
    ...deleteConfirmation("concept", concept.label),
    onConfirm: () => props.onRemoveConcept(section.id, block.id, concept.id),
  });
  const [conceptSearch, setConceptSearch] = useState("");
  const allWorkspaceConcepts = workspaceConcepts(allSections);
  // Every section offers the concepts of the valuation to reuse, the map of comparables too.
  const conceptReferences = searchedConceptReferences(allSections, block.id, conceptSearch);
  // Every block of the carátula is dragged like any other, the assumptions and the conclusion too.
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({
    id: block.id,
    disabled: readOnly,
  });
  // A hidden section takes no number: its stored label is only its key («MERCADO_RENTAS»), never shown (QA of 4 Dec 2026).
  const displayBlockLabel = block.enabled && section.enabled !== false ? block.sectionLabel : "";
  const showStructuralNumbering = !isCaratula;
  const blockFlowV2 = useMemo(() => resolveBlockFlowV2(block), [block]);
  const dragHandle = (
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={`Mover ${block.title}`}
      title="Arrastrar para reordenar"
      disabled={readOnly}
      {...attributes}
      {...listeners}
    >
      <GripVertical />
    </Button>
  );

  // "Agregar" and "Subbloque": the first line of the block, with "Seleccionar conceptos" on the right.
  const blockActions = (
    <>
      <ActionStrip
        capabilities={blockCapabilities}
        locks={{ add: locks.add, subblock: locks.subblock }}
        signatureAddress={{ sectionId: section.id, blockId: block.id }}
        readOnly={readOnly}
        conceptControl={
          <ConceptCreationControl
            conceptReferences={conceptReferences}
            conceptSearch={conceptSearch}
            readOnly={readOnly}
            triggerClassName="h-10 w-full justify-start text-sm"
            triggerVariant="ghost"
            onAddConcept={(type) =>
              props.onAddConcept(section.id, block.id, type)
            }
            onAddConceptFromExisting={(concept, mode) =>
              props.onAddConceptFromExisting(
                section.id,
                block.id,
                concept,
                mode,
              )
            }
            onConceptSearchChange={setConceptSearch}
          />
        }
        onAddImage={(event) =>
          props.onAddImage(section.id, block.id, event)
        }
        onAddFormula={() => props.onAddConcept(section.id, block.id, "formula")}
        onAddCroquis={croquisGenerator ? () => croquisGenerator.openInsert({ sectionId: section.id, blockId: block.id }) : undefined}
        croquisLock={croquisInsertLock(section.id)}
        onAddApartado={() =>
          props.onAddApartado(section.id, block.id)
        }
        onAddTable={(kind) =>
          props.onAddTable(section.id, block.id, undefined, kind)
        }
        subBlockLabel={subBlockButtonLabel}
      />
      <PasteApartadoButton section={section} block={block} />
    </>
  );

  return (
    <BlockCard
      cardRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-xl", hasSectionBoundary && "border", !block.enabled && "border-dashed opacity-65")}
      tone={props.tone}
      badge={showStructuralNumbering
        ? block.enabled && !blockPrintsNothing(block)
          ? displayBlockLabel
            ? `${displayBlockLabel.replace(/\.+$/, "")}.`
            : titlePrints(block) ? "Fijo" : "Sin título"
          // Empty, it does not print nor take a number until something is written in it.
          : block.enabled && !blockContentHidden(block) ? "Vacío" : "Oculto"
        : null}
      dragHandle={dragHandle}
      extraActions={
        <BlockTransferMenu
          section={section}
          block={block}
          label="el bloque"
          visibility={toolbar.visibility.enabled ? { visible: block.enabled, onChange: (enabled) => props.onUpdateBlock(section.id, block.id, { enabled }) } : null}
          pageBreak={toolbar.pageBreak.enabled ? {
            before: resolvePageBreak(block) === "new-page",
            onChange: (before) => props.onUpdateBlock(section.id, block.id, pageBreakPatch(before ? "new-page" : "auto")),
          } : null}
          printTitle={printBlockTitle}
          titleStyle={titleStyle}
        />
      }
      titleContextMenu={!readOnly ? ({ titleRef }) => (
        // The right-click menu of the title offers what the toolbar does, under the same locks.
        <BlockTitleContextMenu
          section={section}
          block={block}
          label="el bloque"
          name={stripLeadingRomanNumeral(block.title)}
          titleRef={titleRef}
          canRename
          hints={{ hide: locks.visibility, pageBreak: locks.pageBreak, delete: locks.delete }}
          visibility={toolbar.visibility.enabled ? { visible: block.enabled, onChange: (enabled) => props.onUpdateBlock(section.id, block.id, { enabled }) } : undefined}
          pageBreak={toolbar.pageBreak.enabled ? {
            before: resolvePageBreak(block) === "new-page",
            onChange: (before) => props.onUpdateBlock(section.id, block.id, pageBreakPatch(before ? "new-page" : "auto")),
          } : undefined}
          printTitle={printBlockTitle}
          titleStyle={titleStyle}
          onDelete={toolbar.delete.enabled ? () => props.onRemoveBlock(section.id, block.id) : undefined}
        />
      ) : undefined}
      title={stripLeadingRomanNumeral(block.title)}
      titleEdit={{
        disabled: readOnly,
        value: block.title,
        onChange: (title) => props.onUpdateBlock(section.id, block.id, { title: title.toUpperCase() }),
        // The titles of the conclusion name the concluded value: never after intangibles (24 Nov 2026).
        ...(getCanonicalSectionKey(section.id) === "CONCLUSIONES" || caratulaBlockKind === "conclusion" ? { refusal: conclusiveLabelRefusal } : {}),
      }}
      structuralActions={{
        conceptPresentation: block.conceptPresentation,
        disabled: readOnly,
        itemLabel: BLOCK_TERM,
        locks,
        move: {
          canMoveUp: props.blockIndex > 0,
          canMoveDown: props.blockIndex < props.blockCount - 1,
          onMoveUp: () => props.onMoveBlock(section.id, block.id, -1),
          onMoveDown: () => props.onMoveBlock(section.id, block.id, 1),
        },
        onConceptPresentationChange: (next) =>
          props.onUpdateBlock(section.id, block.id, { conceptPresentation: next }),
        onResetConceptPresentations: () => {
          const layout = resolveContentLayout(block);
          const conceptIds = new Set(block.concepts.map((c) => c.id));
          const next = clearConceptCellPresentations(layout, conceptIds);
          props.onUpdateBlock(section.id, block.id, { contentLayout: next });
        },
        visibility: {
          visible: block.enabled,
          onChange: (enabled) => props.onUpdateBlock(section.id, block.id, { enabled }),
        },
        pageBreak: {
          value: resolvePageBreak(block),
          onChange: (mode) => props.onUpdateBlock(section.id, block.id, pageBreakPatch(mode)),
        },
        pageOrientation: {
          value: resolvePageOrientation(block),
          onChange: (orientation) => props.onUpdateBlock(section.id, block.id, { pageOrientation: orientation === "landscape" ? "landscape" : undefined }),
        },
        deleteAction: {
          size: "icon",
          // Deleting asks first; the block comes back with "Deshacer".
          onDelete: () => confirmDelete({
            ...deleteConfirmation("block", stripLeadingRomanNumeral(block.title)),
            onConfirm: () => props.onRemoveBlock(section.id, block.id),
          }),
        },
      }}
    >
        {/* The first line of every block: "Agregar" and "Subbloque" on the left, "Seleccionar conceptos" on the right. */}
        <ConceptSelectionScope
          // The texts of the assumptions and the conclusion are edited in their own field, not chosen here.
          concepts={caratulaBlockKind === "intermediate" ? block.concepts : []}
          emptyReason={caratulaBlockKind === "intermediate" ? undefined : CARATULA_LONG_TEXT_SELECTION_REASON}
          readOnly={readOnly}
          actions={blockActions}
          onApplySpacing={(conceptIds, field, lines) => props.onUpdateConcepts(section.id, block.id, conceptIds, { [field]: lines })}
          onApplyIndent={(conceptIds, presentation) =>
            props.onUpdateBlock(section.id, block.id, { contentLayout: setConceptCellsPresentation(resolveContentLayout(block), new Set(conceptIds), presentation) })
          }
          onApplyValueFormat={(conceptIds, valueFormat, customUnit) =>
            props.onUpdateConcepts(section.id, block.id, formattableConceptIds(block.concepts, conceptIds), valueFormatPatch(valueFormat, customUnit))
          }
          onApplyCellFormat={(conceptIds, patch) => {
            const next = applyConceptCellFormat(block, resolveContentLayout(block), conceptIds, patch);
            props.onUpdateBlock(section.id, block.id, { concepts: next.concepts, contentLayout: next.contentLayout });
          }}
          onApplyTextMark={(conceptIds, mark) => props.onUpdateConcepts(section.id, block.id, conceptIds, textMarkPatch(mark))}
          onCleanText={(conceptIds) => props.onUpdateConcepts(section.id, block.id, conceptIds, cleanTextPatch)}
          onDuplicate={(conceptIds) => props.onDuplicateConcepts(section.id, block.id, conceptIds)}
          onRemove={(conceptIds) => props.onRemoveConcepts(section.id, block.id, conceptIds)}
          {...blockSelection}
        >
          {caratulaBlockKind === "assumptions" ? (
            <LongTextConceptEditor
              concepts={block.concepts}
              label="Supuestos y condiciones limitantes"
              readOnly={readOnly}
              onUpdate={(conceptId, patch) => props.onUpdateConcept(section.id, block.id, conceptId, patch)}
              onRemove={removeLongText}
              renderAssist={(concept) => (
                <AssumptionsDraftAssist
                  concept={concept}
                  title={block.title}
                  sections={allSections}
                  onInsert={(value) => props.onUpdateConcept(section.id, block.id, concept.id, { value })}
                />
              )}
            />
          ) : caratulaBlockKind === "conclusion" ? (
            <div className="space-y-3">
              {conclusionNarrativeConcepts.length ? (
                // No draft assistance here: the checks of a draft cannot tell a restated conclusion from an argued one.
                <LongTextConceptEditor
                  concepts={conclusionNarrativeConcepts}
                  readOnly={readOnly}
                  onUpdate={(conceptId, patch) => props.onUpdateConcept(section.id, block.id, conceptId, patch)}
                  onRemove={removeLongText}
                />
              ) : null}
              <FieldDescription>
                {props.conclusionExtra
                  ? "El valor comercial y el valor con letra los escribe el cálculo; los datos de firma, la lista de firmas de la carátula."
                  : "El valor comercial y el valor con letra se imprimen en la primera conclusión de la carátula."}
              </FieldDescription>
              {props.conclusionExtra}
            </div>
          ) : null}
          {/* Its subbloques go here, as in any block; one dragged from another block lands here too. */}
          {/* A draft for a descriptive field goes with the title and the tables of its block or apartado. */}
          <DraftScopeProvider title={block.title} tables={block.tables}>
          <BlockFlowRenderer
            block={block}
            showContentRows={caratulaBlockKind === "intermediate"}
            allConcepts={allWorkspaceConcepts}
            conceptCallbacks={{
              onRemove: (conceptId) => props.onRemoveConcept(section.id, block.id, conceptId),
              onUpdate: (conceptId, patch) => props.onUpdateConcept(section.id, block.id, conceptId, patch),
              onDuplicate: (conceptId) => props.onDuplicateConcepts(section.id, block.id, [conceptId]),
              onPasteRows: (conceptId, field, rows) => {
                const next = pasteConceptRows(block, resolveContentLayout(block), conceptId, field, rows, () => createConcept());
                props.onUpdateBlock(section.id, block.id, { concepts: next.concepts, contentLayout: next.contentLayout });
              },
              moveSource: { sectionId: section.id, blockId: block.id },
              onUpdateEverywhere: props.onUpdateConceptEverywhere,
              onChangeRelation: props.onChangeConceptRelation,
              onUnlink: props.onUnlinkConcept,
              onColumnPresentationChange: (columnId, presentation) => {
                const layout = resolveContentLayout(block);
                const next = presentation != null
                  ? setColumnPresentation(layout, columnId, presentation)
                  : clearColumnPresentation(layout, columnId);
                props.onUpdateBlock(section.id, block.id, { contentLayout: next });
              },
            }}
            imageCallbacks={{
              onRemove: (imageId) => props.onRemoveImage(section.id, block.id, imageId),
              onUpdate: (imageId, patch) => props.onUpdateImage(section.id, block.id, imageId, patch),
            }}
            tableCallbacks={{
              onAddColumn: (tableId) => props.onAddTableColumn(section.id, block.id, tableId),
              onAddRow: (tableId) => props.onAddTableRow(section.id, block.id, tableId),
              onRemove: (tableId) => props.onRemoveTable(section.id, block.id, tableId),
              onUpdate: (tableId, updater) => props.onUpdateTable(section.id, block.id, tableId, updater),
            }}
            readOnly={readOnly}
            enableLayoutControls={hasConceptLayoutControls}
            layout={usesCompactConceptSystem ? "caratulaGrid" : "default"}
            requireTitle={isCaratula}
            onContentLayoutChange={(next) =>
              props.onUpdateBlock(section.id, block.id, { contentLayout: next })
            }
            onBlockFlowChange={(nextFlow) =>
              props.onUpdateBlock(section.id, block.id, { blockFlow: nextFlow })
            }
            renderApartado={(subBlock, flowIndex, dndState) => (
              <ContentApartadoEditor
                editor={props}
                section={section}
                block={block}
                subBlock={subBlock}
                siblingIndex={flowIndex}
                dndState={dndState}
                readOnly={readOnly}
                capabilities={apartadoCapabilities}
                displayLabel={showStructuralNumbering ? apartadoDisplayLabel({ annex: block.annex, sectionLabel: displayBlockLabel }, getBlockFlowApartadoOrder(block), subBlock.id) : ""}
                conceptReferences={conceptReferences}
                conceptSearch={conceptSearch}
                onConceptSearchChange={setConceptSearch}
                allWorkspaceConcepts={allWorkspaceConcepts}
                move={{
                  onMoveUp: () => {
                    if (!blockFlowV2 || readOnly) return;
                    const result = moveBlockFlowV2ApartadoOneStep(blockFlowV2, subBlock.id, "up");
                    if (result.changed) props.onUpdateBlock(section.id, block.id, { blockFlow: result.flow });
                  },
                  onMoveDown: () => {
                    if (!blockFlowV2 || readOnly) return;
                    const result = moveBlockFlowV2ApartadoOneStep(blockFlowV2, subBlock.id, "down");
                    if (result.changed) props.onUpdateBlock(section.id, block.id, { blockFlow: result.flow });
                  },
                  canMoveUp: blockFlowV2 ? canMoveBlockFlowV2ApartadoOneStep(blockFlowV2, subBlock.id, "up") : false,
                  canMoveDown: blockFlowV2 ? canMoveBlockFlowV2ApartadoOneStep(blockFlowV2, subBlock.id, "down") : false,
                }}
              />
            )}
          />
          </DraftScopeProvider>
        </ConceptSelectionScope>

    </BlockCard>
  );
}

/** Why the controls that do not apply to «Dictamen valuatorio» are disabled: it opens the carátula and always prints. */
const COVER_BLOCK_REASON = "Abre la carátula y da título a todas las páginas: siempre se imprime, en su lugar.";
const COVER_BLOCK_LOCKS = {
  move: COVER_BLOCK_REASON,
  visibility: COVER_BLOCK_REASON,
  pageBreak: CARATULA_PAGE_BREAK_REASON,
  pageOrientation: CARATULA_PAGE_BREAK_REASON,
  alignment: "Sus conceptos se imprimen centrados bajo la ubicación del bien.",
  delete: COVER_BLOCK_REASON,
};

/**
 * «Dictamen valuatorio», the first block of the carátula (video 9.1): its
 * title is the one printed in the band of every page, and it holds the title,
 * the location and the postal code of the property, the concepts the
 * appraiser adds (printed centred under the location) and the principal image.
 */
function CoverBlockEditor({ editor, section, block }: {
  editor: Parameters<typeof ValuationEditorPanel>[0];
  section: AppSection;
  /** The company header block, which keeps the appraiser's own concepts. */
  block: Block;
}) {
  const { readOnly, caratula, meta, onUpdateCaratula, onUpdateMeta, allSections } = editor;
  const [conceptSearch, setConceptSearch] = useState("");
  const { titleBand, documentTitle } = documentPagePresentation([section]);
  const titleEdit = useDocumentTitleEdit({
    stored: section.documentTitle || undefined,
    automatic: appraisedGoodWording(meta?.propertyKind).documentTitle,
    onChange: (title) => editor.onUpdateSection(section.id, { documentTitle: title }),
  });
  const own = useMemo(() => coverLinesBlock(block), [block]);
  // The band prints as the document says; here and in «Formato del documento» it is the same choice.
  const titleStyle = {
    value: titleBand,
    options: ["filled", "outline"] as const,
    onChange: (value: BlockTitleStyle | "auto") => editor.onUpdateSection(section.id, { titleBand: value === "outline" ? "outline" as const : "filled" as const }),
  };
  const name = documentTitle ?? appraisedGoodWording(meta?.propertyKind).documentTitle;
  return (
    <BlockCard
      blockId={block.id}
      cardRef={() => undefined}
      className="rounded-xl"
      title={name}
      dragHandle={
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Mover ${name}`} title={COVER_BLOCK_REASON} disabled>
          <GripVertical />
        </Button>
      }
      titleEdit={{ ...titleEdit, disabled: readOnly, maxLength: DOCUMENT_TITLE_MAX }}
      extraActions={
        <BlockTransferMenu section={section} block={block} label="el bloque" lock={COVER_BLOCK_REASON} visibility={null} pageBreak={null} titleStyle={titleStyle} />
      }
      titleContextMenu={!readOnly ? ({ titleRef }) => (
        <BlockTitleContextMenu
          section={section}
          block={block}
          label="el bloque"
          name={name}
          titleRef={titleRef}
          canRename
          lock={COVER_BLOCK_REASON}
          hints={{ hide: COVER_BLOCK_REASON, pageBreak: CARATULA_PAGE_BREAK_REASON, delete: COVER_BLOCK_REASON }}
          titleStyle={titleStyle}
        />
      ) : undefined}
      structuralActions={{
        disabled: readOnly,
        itemLabel: BLOCK_TERM,
        locks: COVER_BLOCK_LOCKS,
        move: { canMoveUp: false, canMoveDown: false, onMoveUp: () => undefined, onMoveDown: () => undefined },
        visibility: { visible: true, onChange: () => undefined },
        pageBreak: { value: "auto", onChange: () => undefined },
        pageOrientation: { value: "portrait", onChange: () => undefined },
        onConceptPresentationChange: () => undefined,
        deleteAction: { size: "icon", onDelete: () => undefined },
      }}
    >
      <ConceptSelectionScope
        concepts={own.concepts}
        readOnly={readOnly}
        lockedReason={COVER_BLOCK_LOCKS.alignment}
        actions={
          <ActionStrip
            capabilities={{ concepts: true }}
            locks={{ subblock: "Este bloque lleva los datos del bien y conceptos, sin subbloques." }}
            readOnly={readOnly}
            conceptControl={
              <ConceptCreationControl
                conceptReferences={searchedConceptReferences(allSections, block.id, conceptSearch)}
                conceptSearch={conceptSearch}
                readOnly={readOnly}
                triggerClassName="h-10 w-full justify-start text-sm"
                triggerVariant="ghost"
                onAddConcept={(type) => editor.onAddConcept(section.id, block.id, type)}
                onAddConceptFromExisting={(concept, mode) => editor.onAddConceptFromExisting(section.id, block.id, concept, mode)}
                onConceptSearchChange={setConceptSearch}
              />
            }
            onAddFormula={() => editor.onAddConcept(section.id, block.id, "formula")}
            onAddImage={() => undefined}
            onAddApartado={() => undefined}
            onAddTable={() => undefined}
            subBlockLabel={ADD_SUBBLOCK_LABEL}
          />
        }
        onApplySpacing={(conceptIds, field, lines) => editor.onUpdateConcepts(section.id, block.id, conceptIds, { [field]: lines })}
        onApplyValueFormat={(conceptIds, valueFormat, customUnit) =>
          editor.onUpdateConcepts(section.id, block.id, formattableConceptIds(own.concepts, conceptIds), valueFormatPatch(valueFormat, customUnit))
        }
        onApplyTextMark={(conceptIds, mark) => editor.onUpdateConcepts(section.id, block.id, conceptIds, textMarkPatch(mark))}
        onCleanText={(conceptIds) => editor.onUpdateConcepts(section.id, block.id, conceptIds, cleanTextPatch)}
        onDuplicate={(conceptIds) => editor.onDuplicateConcepts(section.id, block.id, conceptIds)}
        onRemove={(conceptIds) => editor.onRemoveConcepts(section.id, block.id, conceptIds)}
      >
        <div className="space-y-3">
          {caratula && meta && onUpdateCaratula && onUpdateMeta ? (
            <CoverFields caratula={caratula} meta={meta} readOnly={readOnly} onUpdate={onUpdateCaratula} onUpdateMeta={onUpdateMeta} />
          ) : null}
          {own.concepts.length ? (
            <BlockFlowRenderer
              block={own}
              allConcepts={workspaceConcepts(allSections)}
              conceptCallbacks={{
                onRemove: (conceptId) => editor.onRemoveConcept(section.id, block.id, conceptId),
                onUpdate: (conceptId, patch) => editor.onUpdateConcept(section.id, block.id, conceptId, patch),
                onDuplicate: (conceptId) => editor.onDuplicateConcepts(section.id, block.id, [conceptId]),
                onUpdateEverywhere: editor.onUpdateConceptEverywhere,
                onChangeRelation: editor.onChangeConceptRelation,
                onUnlink: editor.onUnlinkConcept,
              }}
              imageCallbacks={{ onRemove: () => undefined, onUpdate: () => undefined }}
              tableCallbacks={{ onAddColumn: () => undefined, onAddRow: () => undefined, onRemove: () => undefined, onUpdate: () => undefined }}
              readOnly={readOnly}
              enableLayoutControls
              layout="caratulaGrid"
              requireTitle
              onContentLayoutChange={(contentLayout) => editor.onUpdateBlock(section.id, block.id, { contentLayout })}
              renderApartado={() => null}
            />
          ) : null}
          {caratula && onUpdateCaratula ? (
            <CoverImageRow
              caratula={caratula}
              image={shownCoverImage(editor.principalCoverImage ?? null, block.coverImageRemoved)}
              captions={block.coverImageCaptions ?? []}
              template={editor.editingTemplate ?? false}
              onRemove={() => editor.onUpdateBlock(section.id, block.id, { coverImageRemoved: editor.principalCoverImage?.id, coverImageCaptions: undefined })}
              onCaptionsChange={(coverImageCaptions) => editor.onUpdateBlock(section.id, block.id, { coverImageCaptions })}
              readOnly={readOnly}
              uploadAvailable={editor.principalCoverImageAvailable ?? false}
              uploading={editor.principalCoverImageUploading ?? false}
              onUpdate={onUpdateCaratula}
              onUpload={editor.onPrincipalCoverImageUpload}
            />
          ) : null}
        </div>
      </ConceptSelectionScope>
    </BlockCard>
  );
}

/** What a block's editor hands its subbloques: the editor's callbacks. */
type ApartadoEditorCallbacks = Pick<
  Parameters<typeof SortableBlockEditor>[0],
  | "onAddConceptFromExisting" | "onAddImage" | "onAddSubConcept" | "onAddTable" | "onAddTableColumn" | "onAddTableRow"
  | "onDuplicateConcepts" | "onRemoveApartado" | "onRemoveConcepts" | "onRemoveImage" | "onRemoveSubConcept" | "onRemoveTable"
  | "onUpdateApartado" | "onUpdateBlock" | "onUpdateConcepts" | "onUpdateConceptEverywhere" | "onChangeConceptRelation"
  | "onUnlinkConcept" | "onUpdateImage" | "onUpdateSubConcept" | "onUpdateTable"
>;

/**
 * A subbloque the appraiser writes, with the same controls in every block:
 * in a block of his own and in one the calculation writes (video 8.14, 09:05:
 * «no puedo agregar subbloque»). `dndState` comes from the block's flow when
 * its concepts are dragged between subbloques; without it, the subbloque
 * lays its content out on its own.
 */
function ContentApartadoEditor({
  editor, section, block, subBlock, siblingIndex, dndState, readOnly, capabilities, displayLabel,
  conceptReferences, conceptSearch, onConceptSearchChange, allWorkspaceConcepts, move,
}: {
  editor: ApartadoEditorCallbacks;
  section: AppSection;
  block: Block;
  subBlock: Apartado;
  siblingIndex: number;
  dndState?: { activeColumnId: string | null; activeTarget: string | null };
  readOnly: boolean;
  capabilities: EditorCapabilities;
  displayLabel: string;
  conceptReferences: ConceptReference[];
  conceptSearch: string;
  onConceptSearchChange: (search: string) => void;
  allWorkspaceConcepts: Concept[];
  move: { onMoveUp: () => void; onMoveDown: () => void; canMoveUp: boolean; canMoveDown: boolean };
}) {
  const croquisGenerator = useCroquisGenerator();
  // Images and tables are chosen with its concepts, to move, copy, duplicate or delete them together.
  const subBlockSelection = useSelectionTransfer({ sectionId: section.id, blockId: block.id, apartadoId: subBlock.id }, subBlock);
  // The chart of the values draws what prints: a concept linked to another, as it shows.
  const shownConcepts = (concepts: Concept[]) => concepts.map((concept) => resolveEffectiveConcept(concept, allWorkspaceConcepts));
  // «Imprimir título» (video 7.1): the same choice in the ⋮ and in the right-click menu of the title.
  const apartadoPrintTitle = (item: Apartado) => ({
    printed: !item.titleHidden,
    onChange: (printed: boolean) => editor.onUpdateApartado(section.id, block.id, item.id, { titleHidden: printed ? undefined : true }),
  });
  return (
    <ApartadoEditor
      extraActions={
        <ApartadoTransferMenu
          section={section}
          block={block}
          apartado={subBlock}
          label={`el ${SUBBLOCK_TERM}`}
          printTitle={apartadoPrintTitle(subBlock)}
          technicalList={{
            on: subBlock.presentationMode === "technical-list",
            onChange: (on) => editor.onUpdateApartado(section.id, block.id, subBlock.id, { presentationMode: on ? "technical-list" : undefined }),
          }}
        />
      }
      printTitle={apartadoPrintTitle(subBlock)}
      displayLabel={displayLabel}
      readOnly={readOnly}
      subBlock={subBlock}
      subBlockTerm={SUBBLOCK_TERM}
      siblingIndex={siblingIndex}
      conceptPresentation={subBlock.conceptPresentation}
      onConceptPresentationChange={(next) =>
        editor.onUpdateApartado(section.id, block.id, subBlock.id, { conceptPresentation: next })
      }
      onPresentationModeChange={(next) =>
        editor.onUpdateApartado(section.id, block.id, subBlock.id, { presentationMode: next })
      }
      onResetConceptPresentations={() => {
        const layout = resolveContentLayout(subBlock);
        const conceptIds = new Set(subBlock.concepts.map((c) => c.id));
        const next = clearConceptCellPresentations(layout, conceptIds);
        editor.onUpdateApartado(section.id, block.id, subBlock.id, { contentLayout: next });
      }}
      onRemove={() =>
        editor.onRemoveApartado(section.id, block.id, subBlock.id)
      }
      onTitleChange={(title) =>
        editor.onUpdateApartado(section.id, block.id, subBlock.id, { title })
      }
      onVisibleChange={(enabled) =>
        editor.onUpdateApartado(section.id, block.id, subBlock.id, { enabled })
      }
      onPageBreakChange={(mode) =>
        editor.onUpdateApartado(section.id, block.id, subBlock.id, pageBreakPatch(mode))
      }
      onMoveUp={move.onMoveUp}
      onMoveDown={move.onMoveDown}
      canMoveUp={move.canMoveUp}
      canMoveDown={move.canMoveDown}
      capabilities={capabilities}
    >
      {/* Several concepts of the subbloque chosen at once; its "Agregar" on the same first line, on the left. */}
      <ConceptSelectionScope
        concepts={subBlock.concepts}
        readOnly={readOnly}
        actions={
          <ContentCreationControl
              capabilities={capabilities}
              signatureAddress={{ sectionId: section.id, blockId: block.id, apartadoId: subBlock.id }}
              conceptControl={
                <ConceptCreationControl
                  conceptReferences={conceptReferences}
                  conceptSearch={conceptSearch}
                  readOnly={readOnly}
                  triggerClassName="h-10 w-full justify-start text-sm"
                  triggerVariant="ghost"
                  onAddConcept={(type) =>
                    editor.onAddSubConcept(section.id, block.id, subBlock.id, type)
                  }
                  onAddConceptFromExisting={(concept, mode) =>
                    editor.onAddConceptFromExisting(section.id, block.id, concept, mode, subBlock.id)
                  }
                  onConceptSearchChange={onConceptSearchChange}
                />
              }
              readOnly={readOnly}
              onAddImage={(event) =>
                editor.onAddImage(section.id, block.id, event, subBlock.id)
              }
              onAddFormula={() => editor.onAddSubConcept(section.id, block.id, subBlock.id, "formula")}
              onAddCroquis={croquisGenerator ? () => croquisGenerator.openInsert({ sectionId: section.id, blockId: block.id, apartadoId: subBlock.id }) : undefined}
              croquisLock={croquisInsertLock(section.id)}
              onAddTable={(kind) =>
                editor.onAddTable(section.id, block.id, subBlock.id, kind)
              }
            />
        }
        onApplySpacing={(conceptIds, field, lines) => editor.onUpdateConcepts(section.id, block.id, conceptIds, { [field]: lines }, subBlock.id)}
        onApplyIndent={(conceptIds, presentation) =>
          editor.onUpdateApartado(section.id, block.id, subBlock.id, { contentLayout: setConceptCellsPresentation(resolveContentLayout(subBlock), new Set(conceptIds), presentation) })
        }
        onApplyValueFormat={(conceptIds, valueFormat, customUnit) =>
          editor.onUpdateConcepts(section.id, block.id, formattableConceptIds(subBlock.concepts, conceptIds), valueFormatPatch(valueFormat, customUnit), subBlock.id)
        }
        onApplyCellFormat={(conceptIds, patch) => {
          const next = applyConceptCellFormat(subBlock, resolveContentLayout(subBlock), conceptIds, patch);
          editor.onUpdateApartado(section.id, block.id, subBlock.id, { concepts: next.concepts, contentLayout: next.contentLayout });
        }}
        onApplyTextMark={(conceptIds, mark) => editor.onUpdateConcepts(section.id, block.id, conceptIds, textMarkPatch(mark), subBlock.id)}
        onCleanText={(conceptIds) => editor.onUpdateConcepts(section.id, block.id, conceptIds, cleanTextPatch, subBlock.id)}
        onDuplicate={(conceptIds) => editor.onDuplicateConcepts(section.id, block.id, conceptIds, subBlock.id)}
        onRemove={(conceptIds) => editor.onRemoveConcepts(section.id, block.id, conceptIds, subBlock.id)}
        {...subBlockSelection}
      >
      {subBlock.valueChart ? (
        <ValueChartStyleControl
          style={subBlock.valueChartStyle ?? "bars"}
          width={subBlock.valueChartWidth}
          beside={sharesItsRow(block, subBlock.id)}
          rows={blockChartRows({ ...block, concepts: shownConcepts(block.concepts), apartados: block.apartados.map((item) => ({ ...item, concepts: shownConcepts(item.concepts) })) })}
          readOnly={readOnly}
          onChange={(valueChartStyle) => editor.onUpdateApartado(section.id, block.id, subBlock.id, { valueChartStyle })}
          onWidthChange={(valueChartWidth) => editor.onUpdateApartado(section.id, block.id, subBlock.id, { valueChartWidth })}
        />
      ) : null}
      <DraftScopeProvider title={subBlock.title} tables={subBlock.tables}>
      <EditableContentLayout
        container={subBlock}
        allConcepts={allWorkspaceConcepts}
        allContainers={[subBlock]}
        externalActiveColumnId={dndState?.activeColumnId}
        externalActiveTarget={dndState?.activeTarget}
        conceptCallbacks={{
          onRemove: (conceptId) =>
            editor.onRemoveSubConcept(section.id, block.id, subBlock.id, conceptId),
          onUpdate: (conceptId, patch) =>
            editor.onUpdateSubConcept(section.id, block.id, subBlock.id, conceptId, patch),
          onDuplicate: (conceptId) => editor.onDuplicateConcepts(section.id, block.id, [conceptId], subBlock.id),
          onPasteRows: (conceptId, field, rows) => {
            const next = pasteConceptRows(subBlock, resolveContentLayout(subBlock), conceptId, field, rows, () => createConcept());
            editor.onUpdateApartado(section.id, block.id, subBlock.id, { concepts: next.concepts, contentLayout: next.contentLayout });
          },
          moveSource: { sectionId: section.id, blockId: block.id, apartadoId: subBlock.id },
          onUpdateEverywhere: editor.onUpdateConceptEverywhere,
          // A subbloque links its concepts like its block: «Vincular con…», the suggestion, the relation buttons.
          onChangeRelation: editor.onChangeConceptRelation,
          onUnlink: editor.onUnlinkConcept,
          onColumnPresentationChange: (columnId, presentation) => {
            const layout = resolveContentLayout(subBlock);
            const next = presentation != null
              ? setColumnPresentation(layout, columnId, presentation)
              : clearColumnPresentation(layout, columnId);
            editor.onUpdateApartado(section.id, block.id, subBlock.id, { contentLayout: next });
          },
        }}
        imageCallbacks={{
          onRemove: (imageId) =>
            editor.onRemoveImage(section.id, block.id, imageId, subBlock.id),
          onUpdate: (imageId, patch) =>
            editor.onUpdateImage(section.id, block.id, imageId, patch, subBlock.id),
        }}
        tableCallbacks={{
          onAddColumn: (tableId) =>
            editor.onAddTableColumn(section.id, block.id, tableId, subBlock.id),
          onAddRow: (tableId) =>
            editor.onAddTableRow(section.id, block.id, tableId, subBlock.id),
          onRemove: (tableId) =>
            editor.onRemoveTable(section.id, block.id, tableId, subBlock.id),
          onUpdate: (tableId, updater) =>
            editor.onUpdateTable(section.id, block.id, tableId, updater, subBlock.id),
        }}
        readOnly={readOnly}
        enableLayoutControls
        layout="caratulaGrid"
        onContentLayoutChange={(next) =>
          editor.onUpdateApartado(section.id, block.id, subBlock.id, { contentLayout: next })
        }
        dndContextMode={dndState ? "external" : "standalone"}
        containerRef={{ kind: "apartado", blockId: block.id, apartadoId: subBlock.id }}
      />
      <ApartadoSummaryDraft
        title={subBlock.title}
        concepts={subBlock.concepts}
        allConcepts={allWorkspaceConcepts}
        tables={subBlock.tables}
        target={[...subBlock.concepts].reverse().find((concept) => concept.type === "longText" || (concept.type === "paragraph" && !concept.formulaDisplay)) ?? null}
        onInsert={(conceptId, value) => editor.onUpdateSubConcept(section.id, block.id, subBlock.id, conceptId, { value })}
      />
      </DraftScopeProvider>
      </ConceptSelectionScope>
    </ApartadoEditor>
  );
}

/** The subbloque shares its row with another: the chart of the values beside them. */
function sharesItsRow(block: Block, apartadoId: string) {
  return (resolveBlockFlowV2(block)?.rows ?? []).some((row) => apartadoSides(row).length > 1 && row.items.some((item) => item.type === "apartado" && item.apartadoId === apartadoId));
}

/** «Quitar espacios y renglones de más» of the chosen texts; what is not a text stays as it is. */
function cleanTextPatch(concept: Concept): Partial<Concept> {
  return hasTextToClean(concept) ? { value: cleanText(concept.value) } : {};
}

/** The concepts a "Formato del valor" applies to: texts and numbers, never dates, phones or paragraphs. */
function formattableConceptIds(concepts: Concept[], conceptIds: string[]) {
  const chosen = new Set(conceptIds);
  return concepts.filter((concept) => chosen.has(concept.id) && supportsValueFormat(concept)).map((concept) => concept.id);
}

/** N, K or S on the whole value of each chosen text; a date, a number or a phone is left as it is. */
function textMarkPatch(mark: TextMark) {
  return (concept: Concept): Partial<Concept> => {
    const type = concept.type ?? "text";
    const takesMarks = !concept.formulaDisplay && (type === "text" || type === "longText" || type === "paragraph") && !isNumericConcept(concept);
    return takesMarks && concept.value.trim() ? { value: applyTextMark(concept.value, mark).value } : {};
  };
}

/** The patch "Formato del valor" writes on a concept. */
function valueFormatPatch(valueFormat: ConceptValueFormat, customUnit?: string): Partial<Concept> {
  return { valueFormat, customUnit: valueFormat === "custom" ? customUnit : undefined };
}

/** The pending blocks taken from a list of a section's blocks, while the editor has not drawn the list they were taken into. */
const TAKEN_FROM = new WeakMap<Block[], Set<string>>();

/**
 * The numbers of the blocks captured here that the dictamen does not print
 * yet (pending, or taken and waiting for their first result), as they will
 * print: the document numbered with them in their place.
 */
function pendingBlockLabels(section: AppSection, sections: AppSection[], display: CaptureDisplayBlock[]): Map<string, string> {
  const pending = new Set(display.filter((item) => item.pending || item.block.awaitingCalculation).map(({ block }) => block.id));
  if (!pending.size) return new Map();
  const blocks = display.filter((item) => !item.placeholder).map(({ block }) => (block.awaitingCalculation ? { ...block, awaitingCalculation: undefined } : block));
  const numbered = resequenceSections(sections.map((item) => (item.id === section.id ? { ...item, blocks } : item))).find((item) => item.id === section.id);
  return new Map((numbered?.blocks ?? []).filter((block) => pending.has(block.id)).map((block) => [block.id, block.sectionLabel]));
}

/** «Aún no se imprime», and why (video 9.3, 15:14: «ahí no lo noto… poner una observación»). */
function UnprintedNotice({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 flex items-start gap-2 rounded-md border border-highlight/60 bg-highlight/15 px-3 py-1.5 text-xs" role="status" data-unprinted="">
      <EyeOff className="mt-px size-3.5 shrink-0 text-highlight-strong" aria-hidden />
      <span><strong className="font-semibold">Aún no se imprime.</strong> {children}</span>
    </p>
  );
}

/**
 * A block the calculation writes, with the same toolbar as any other: it is
 * hidden, moved, aligned or given a page break here; what the calculation
 * owns (its content, copying it, deleting it) is disabled and says why. Its
 * subbloques are the cards of any subbloque, with the same controls (video
 * 9.2, 31:22: «esto es un subbloque y no me lo tienen igual»), and its tables
 * show as any table of the editor (video 5.3), its figures locked.
 */
function GeneratedBlockEditor({
  block, blockCount, blockIndex, tone, capture, pendingLabel, readOnly, section, onMoveBlock, onUpdateBlock, onUpdateTable,
  onAddTable, onAddTableColumn, onAddTableRow, onRemoveTable, allSections, editor, onAddApartado, onTake,
}: {
  /** A block the dictamen does not have yet: takes it into the document before a control of its own starts (a menu, a drag). */
  onTake?: () => void;
  block: Block;
  blockCount: number;
  blockIndex: number;
  tone: SurfaceTone;
  /** Its tables are where its calculation is captured; `pending`, the dictamen does not have the block yet; why it and some of its subbloques do not print. */
  capture?: { pending: boolean; reason: string | null; unprinted: Record<string, string> };
  /** The number it will print with, while the dictamen does not have it. */
  pendingLabel: string;
  readOnly: boolean;
  section: AppSection;
  onMoveBlock: (sectionId: string, blockId: string, direction: -1 | 1) => void;
  onUpdateBlock: (patch: Partial<Block>) => void;
  onUpdateTable: (tableId: string, updater: (table: TableContent) => TableContent, apartadoId?: string) => void;
  /** «Agregar → Tabla»: a table of the appraiser's own in the block, or in one of its subbloques; kept when the calculation writes it again. */
  onAddTable: (apartadoId?: string, kind?: NewTableKind) => void;
  onAddTableColumn: (tableId: string, apartadoId?: string) => void;
  onAddTableRow: (tableId: string, apartadoId?: string) => void;
  onRemoveTable: (tableId: string, apartadoId?: string) => void;
  allSections: AppSection[];
  /** The editor's callbacks, for the subbloques of the appraiser's own. */
  editor: ApartadoEditorCallbacks;
  /** «Subbloque»: one of his own, kept when the calculation writes the block again (video 8.14, 09:05). */
  onAddApartado: () => void;
}) {
  const confirmDelete = useConfirmDelete();
  const captureStore = useCaptureStore();
  /** A subbloque whose calculation is taken out with it (the indirects, video 8.16, 22:15): asked, and its panel does it; undefined for the others. */
  const removeContent = (apartado: Apartado) => {
    const removal = apartado.tables.map((table) => captureStore?.headerRename(table.id)?.tableRemoval?.() ?? null).find((item) => item !== null);
    if (!removal) return undefined;
    confirmDelete({ title: removal.title, description: removal.description, confirmLabel: removal.confirmLabel, onConfirm: removal.run });
    return true;
  };
  const [conceptSearch, setConceptSearch] = useState("");
  // The block's own tables are laid out as they print (GeneratedBlockTables); a subbloque's, one after another.
  const withTables = new Set(block.apartados.filter((apartado) => !isOwnApartado(apartado) && apartado.tables.length).map((apartado) => apartado.id));
  // What the editor shows of its subbloques: the calculation's with tables, and every one of the appraiser's.
  const shownApartados = block.apartados.filter((apartado) => !isGeneratedOut(block, "apartado", "removed", apartado.id) && (isOwnApartado(apartado) || withTables.has(apartado.id)));
  // What the dictamen holds of it: a subbloque captured and not printed yet is not written to it from here.
  const savedBlock = section.blocks.find((item) => item.id === block.id);
  const savedApartados = savedBlock?.apartados ?? block.apartados;
  const isPendingApartado = (apartado: Apartado) => !savedApartados.some((item) => item.id.toLowerCase() === apartado.id.toLowerCase());
  // A block the dictamen does not have yet, or one taken into it before its first result: it prints nothing yet, and is edited as any block.
  const pending = Boolean(capture?.pending);
  const waiting = pending || block.awaitingCalculation === true;
  const label = section.enabled === false ? "" : waiting ? pendingLabel : block.sectionLabel;
  /** Pressed (or entered with the keyboard) where a control of its own starts, a pending block is taken first (`onTake`). */
  const takes = onTake ? {
    onPointerDownCapture: onTake,
    onKeyDownCapture: (event: { key: string }) => { if (event.key === "Enter" || event.key === " ") onTake(); },
  } : {};
  /** Why a subbloque does not print as it is, in a block that does; null when it prints. */
  const unprintedReason = (apartado: Apartado): string | null => {
    if (isOwnApartado(apartado)) return null;
    const reason = capture?.unprinted[apartado.id];
    if (reason) return reason;
    return !pending && isPendingApartado(apartado) ? "El dictamen lo imprime en cuanto el cálculo tenga con qué escribirlo." : null;
  };
  // Numbered as the dictamen prints it: what does not print yet takes no number.
  const apartadoOrder = getBlockFlowApartadoOrder(block).map((apartado) => (unprintedReason(apartado) ? { ...apartado, enabled: false } : apartado));
  /** Its number as the dictamen prints it; a title with a letter of its own («A) TERRENO EN ESTUDIO») takes none. */
  const apartadoNumber = (apartado: Apartado) => (/^[A-Z]\)\s/.test(apartado.title.trim()) ? "" : apartadoDisplayLabel({ annex: block.annex, sectionLabel: label }, apartadoOrder, apartado.id));
  /** A subbloque one place up or down among the ones shown, the calculation's and his. */
  const moveApartado = (apartadoId: string, direction: -1 | 1) => {
    const order = apartadoRows(block).flat().flatMap((id) => shownApartados.find((item) => item.id === id) ?? []);
    const at = order.findIndex((item) => item.id === apartadoId);
    const neighbour = order[at + direction];
    const moved = savedApartados.find((item) => item.id === apartadoId);
    if (at === -1 || !neighbour || !moved) return;
    // Arranged by hand, or the calculation's, the arrangement says the order; for his own, the block's list.
    const arranged = block.blockFlow || !isOwnApartado(moved) ? resolveBlockFlowV2(block) : undefined;
    if (arranged) {
      onUpdateBlock({ blockFlow: placeApartado(arranged, apartadoId, neighbour.id, direction === 1 ? "after" : "before") });
      return;
    }
    const rest = savedApartados.filter((item) => item.id !== apartadoId);
    const place = rest.findIndex((item) => item.id === neighbour.id) + (direction === 1 ? 1 : 0);
    onUpdateBlock({ apartados: [...rest.slice(0, place), moved, ...rest.slice(place)] });
  };
  const renameApartado = (apartado: Apartado, title: string) => {
    const named = generatedTitlePatch(block, title, apartado.id);
    const next = named.apartados?.find((item) => item.id === apartado.id)?.title ?? apartado.title;
    onUpdateBlock({ ownTitles: named.ownTitles, apartados: savedApartados.map((item) => (item.id === apartado.id ? { ...item, title: next } : item)) });
  };
  const updateApartado = (apartado: Apartado, patch: Partial<Apartado>) =>
    onUpdateBlock({ apartados: savedApartados.map((item) => (item.id === apartado.id ? { ...item, ...patch } : item)) });
  // Over the block as it is when the change is made, not as it was when a notice offered it.
  const latest = useRef({ block: savedBlock ?? block, onUpdateBlock });
  useEffect(() => {
    latest.current = { block: savedBlock ?? block, onUpdateBlock };
  });
  const setOut = (kind: VisibilityKind, id: string, state: VisibilityState, out: boolean) =>
    latest.current.onUpdateBlock(generatedVisibilityPatch(latest.current.block, kind, id, state, out));
  /** Deleted from the dictamen, with «Deshacer»; the calculation keeps it. */
  const deleteFromDictamen = (kind: VisibilityKind, id: string, title: string) => {
    setOut(kind, id, "removed", true);
    toast.success(`«${title || (kind === "table" ? "Tabla" : "Subbloque")}» ya no sale en el dictamen.`, {
      description: "El cálculo conserva sus datos.",
      duration: 10_000,
      action: { label: "Deshacer", onClick: () => setOut(kind, id, "removed", false) },
    });
  };
  const onTableOut = (table: TableContent, state: VisibilityState, out: boolean) =>
    (state === "removed" && out ? deleteFromDictamen("table", table.id, table.title) : setOut("table", table.id, state, out));
  const toolbar = blockToolbarState({ kind: "generated", readOnly });
  const locks = blockToolbarLocks(toolbar);
  const market = generatedMarketOf(block);
  // Hiding a market's page takes it out of the dictamen though the market is in the report: it says so, with «Deshacer» (V7.4-07).
  const setVisible = (enabled: boolean) => {
    onUpdateBlock({ enabled });
    if (enabled || market?.kind !== "mercado") return;
    toast.warning(`«${stripLeadingRomanNumeral(block.title)}» no saldrá en el dictamen.`, {
      description: `El mercado de ${COMPARABLE_TYPE_LABELS[market.type].toLowerCase()} sigue agregado al informe y su valor entra en la conclusión, pero sus páginas no se imprimen mientras el bloque esté oculto.`,
      duration: 15000,
      action: { label: "Deshacer", onClick: () => latest.current.onUpdateBlock({ enabled: true }) },
    });
  };
  const visibility = { visible: block.enabled, onChange: setVisible };
  const printTitle = { printed: !block.titleHidden, onChange: (printed: boolean) => onUpdateBlock({ titleHidden: printed ? undefined : true }) };
  const titleStyle = blockTitleStyleChoice(block, onUpdateBlock);
  const pageBreak = {
    before: resolvePageBreak(block) === "new-page",
    onChange: (before: boolean) => onUpdateBlock(pageBreakPatch(before ? "new-page" : "auto")),
  };
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: block.id, disabled: readOnly });
  // A hidden block still takes its capture: it leaves the dictamen, not the calculation.
  const shown = block.enabled || Boolean(capture);
  return (
    <BlockCard
      blockId={block.id}
      cardRef={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-xl", market && cn("border-l-4", MARKET_ACCENT[market.type].border), !block.enabled && "opacity-65")}
      tone={tone}
      /* Its chapter number, as any block (video 8.7: «¿cómo sé que este es el bloque 10?»): the dictamen's, or the one it will take. */
      badge={!block.enabled ? "Oculto" : label ? `${label.replace(/\.+$/, "")}.` : waiting || titlePrints(block) ? "Fijo" : "Sin título"}
      dragHandle={
        <span className="contents" {...takes}>
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Mover ${block.title}`} title={locks.move ?? "Arrastrar para reordenar"} disabled={readOnly} {...attributes} {...listeners}>
            <GripVertical />
          </Button>
        </span>
      }
      extraActions={
        <>
          {waiting ? <span className="rounded-full border border-highlight/60 bg-highlight/20 px-2 py-0.5 text-xs font-semibold" data-block-unprinted="">Aún no se imprime</span> : null}
          <BlockTransferMenu
            section={section}
            block={block}
            label="el bloque"
            lock={toolbar.transfer.reason}
            visibility={visibility}
            pageBreak={pageBreak}
            printTitle={printTitle}
            titleStyle={titleStyle}
          />
        </>
      }
      titleContextMenu={!readOnly ? ({ titleRef }) => (
        // The same right-click menu as any block: what the calculation owns stays disabled, with the reason.
        <BlockTitleContextMenu
          section={section}
          block={block}
          label="el bloque"
          name={stripLeadingRomanNumeral(block.title)}
          titleRef={titleRef}
          canRename
          lock={toolbar.transfer.reason}
          hints={{ delete: locks.delete }}
          visibility={visibility}
          pageBreak={pageBreak}
          printTitle={printTitle}
          titleStyle={titleStyle}
        />
      ) : undefined}
      title={stripLeadingRomanNumeral(block.title)}
      /* Its name is the appraiser's, as any block's (videos 8.7 and 8.17), never after intangibles; the calculation keeps it. */
      titleEdit={{
        disabled: readOnly,
        // His own, as he types it: trimmed on every key, its spaces were lost.
        value: hasOwnTitle(block) ? block.title : stripLeadingRomanNumeral(block.title),
        onChange: (title) => onUpdateBlock(generatedTitlePatch(block, title.toUpperCase())),
        refusal: conclusiveLabelRefusal,
      }}
      structuralActions={{
        conceptPresentation: block.conceptPresentation,
        disabled: readOnly,
        itemLabel: BLOCK_TERM,
        locks,
        move: {
          canMoveUp: blockIndex > 0,
          canMoveDown: blockIndex < blockCount - 1,
          onMoveUp: () => onMoveBlock(section.id, block.id, -1),
          onMoveDown: () => onMoveBlock(section.id, block.id, 1),
        },
        onConceptPresentationChange: (next) => onUpdateBlock({ conceptPresentation: next }),
        visibility: { visible: block.enabled, onChange: setVisible },
        pageBreak: { value: resolvePageBreak(block), onChange: (mode) => onUpdateBlock(pageBreakPatch(mode)) },
        // Its wide tables on pages lying on their side, as any block; kept when the calculation writes it again.
        pageOrientation: {
          value: resolvePageOrientation(block),
          onChange: (orientation) => onUpdateBlock({ pageOrientation: orientation === "landscape" ? "landscape" : undefined }),
        },
        deleteAction: { size: "icon", onDelete: () => undefined },
      }}
    >
      {waiting ? <UnprintedNotice>{capture?.reason ?? "El dictamen imprimirá este bloque en cuanto el cálculo tenga resultado."} Mientras tanto lo capturas y lo editas como cualquier bloque: lo mueves, le agregas y le das formato, y así se imprime.</UnprintedNotice> : null}
      <div className="flex flex-wrap items-center gap-2" {...takes}>
        <ActionStrip
          capabilities={{ tables: true, apartados: true }}
          locks={{ add: locks.add, subblock: locks.subblock }}
          readOnly={readOnly}
          conceptControl={null}
          onAddImage={() => undefined}
          onAddApartado={onAddApartado}
          onAddTable={(kind) => onAddTable(undefined, kind)}
          subBlockLabel={ADD_SUBBLOCK_LABEL}
        />
        <span data-generated-block-notice data-capture-block={capture ? (pending ? "pending" : "") : undefined}>
          <ConfigHint label="Cómo se captura este bloque">
            {capture
              ? `Captura aquí mismo, en cada tabla: las celdas en blanco son tuyas y las grises las calcula el sistema${block.images.length ? ` · ${countLabel(block.images.length, "foto")}` : ""}. Encabezados, columnas y filas propias y formato se editan como en cualquier tabla y se conservan al recalcular.`
              : `Las cifras de este bloque las escribe el cálculo y se cambian en su panel${block.images.length ? ` · ${countLabel(block.images.length, "foto")}` : ""}. Sus tablas se editan como cualquier tabla: encabezados, columnas y filas propias, y formato; todo se conserva al recalcular.`}
            {" "}Lo que ocultas o eliminas de aquí sale del dictamen, no del cálculo.
          </ConfigHint>
        </span>
        {!readOnly ? <RemovedApartados block={{ ...block, apartados: savedApartados }} onRestore={(id) => setOut("apartado", id, "removed", false)} /> : null}
      </div>
      {/* A market's fichas, where they print: under the croquis of the annex (video 9.6, 15:31: a table where the photos should be). */}
      {isComparableFichasBlock(block) ? (
        <ComparableFichas block={block} readOnly={readOnly} onUpdateBlock={onUpdateBlock} unprinted={fichasUnprintedReason(block, allSections)} />
      ) : null}
      {block.enabled ? <GeneratedConcepts block={block} readOnly={readOnly} onChange={onUpdateBlock} /> : null}
      {shown ? (
        <GeneratedBlockTables
          block={block}
          capture={Boolean(capture)}
          pending={false}
          readOnly={readOnly}
          onLayoutChange={(contentLayout) => onUpdateBlock({ contentLayout })}
          onUpdateTable={(tableId, updater) => onUpdateTable(tableId, updater)}
          onAddTableColumn={onAddTableColumn}
          onAddTableRow={onAddTableRow}
          onRemoveTable={onRemoveTable}
          onTableOut={onTableOut}
        />
      ) : null}
      {shown && !readOnly ? <RemovedTables removed={block.removedTables} tables={block.tables} onRestore={(id) => setOut("table", id, "removed", false)} /> : null}
      {shown ? (
      <GeneratedApartadoFlow
        block={block}
        shown={shownApartados}
        disabled={readOnly}
        onFlowChange={(blockFlow) => onUpdateBlock({ blockFlow })}
        render={(apartado, index) => isOwnApartado(apartado) ? (
        // A subbloque of his own: concepts, tables and images as in any block; it prints, and the calculation keeps it.
        <GeneratedApartadoFrame key={apartado.id} title={apartado.title}>
        <ContentApartadoEditor
          editor={editor}
          section={section}
          block={block}
          subBlock={apartado}
          siblingIndex={index}
          readOnly={readOnly}
          capabilities={getApartadoEditorCapabilities()}
          displayLabel={apartadoNumber(apartado)}
          conceptReferences={searchedConceptReferences(allSections, block.id, conceptSearch)}
          conceptSearch={conceptSearch}
          onConceptSearchChange={setConceptSearch}
          allWorkspaceConcepts={workspaceConcepts(allSections)}
          move={{
            onMoveUp: () => moveApartado(apartado.id, -1),
            onMoveDown: () => moveApartado(apartado.id, 1),
            canMoveUp: index > 0,
            canMoveDown: index < shownApartados.length - 1,
          }}
        />
        </GeneratedApartadoFrame>
      ) : (
        <GeneratedApartadoFrame key={apartado.id} title={apartado.title}>
          <div className="min-w-0" data-generated-apartado={apartado.id}>
            <GeneratedApartadoCard
              apartado={apartado}
              block={block}
              section={section}
              displayLabel={apartadoNumber(apartado)}
              siblingIndex={index}
              readOnly={readOnly}
              // What the dictamen does not have yet of a block it prints keeps its title and whether it shows; the rest comes with it.
              lock={isPendingApartado(apartado) ? PENDING_BLOCK_REASON : undefined}
              unprinted={pending ? capture?.unprinted[apartado.id] ?? null : unprintedReason(apartado)}
              original={generatedTitleOf(block, apartado.id)}
              canMoveUp={index > 0}
              canMoveDown={index < shownApartados.length - 1}
              onMove={(direction) => moveApartado(apartado.id, direction)}
              onRename={(title) => renameApartado(apartado, title)}
              onChange={(patch) => updateApartado(apartado, patch)}
              onVisibleChange={(visible) => setOut("apartado", apartado.id, "hidden", !visible)}
              onRemove={() => removeContent(apartado) ?? confirmDelete({ ...calculatedSubblockDeletion(apartado.title), onConfirm: () => deleteFromDictamen("apartado", apartado.id, apartado.title) })}
              onAddTable={(kind) => onAddTable(apartado.id, kind)}
              ownContent={isPendingApartado(apartado) ? undefined : { editor, allSections, conceptSearch, onConceptSearchChange: setConceptSearch }}
              onTake={onTake}
            >
              {/* A plain grid (the offer level) is not a table to edit: only the place of what its calculation sets for it. */}
              {capture ? apartado.tables.filter((table) => ensureTableV2(table).schema?.plain).map((table) => (
                <CaptureSlotTarget key={table.id} address={{ table: table.id, part: "before" }} className="grid min-w-0 gap-2 empty:hidden" />
              )) : null}
              {/* Its tables arranged as any block's: dragged to another row or beside another (#172), each with what its capture sets above it. */}
              <GeneratedBlockTables
                block={{ ...block, tables: apartado.tables, contentLayout: apartado.contentLayout, apartados: [] }}
                capture={Boolean(capture)}
                pending={isPendingApartado(apartado)}
                readOnly={readOnly}
                onLayoutChange={(contentLayout) => updateApartado(apartado, { contentLayout })}
                onUpdateTable={(tableId, updater) => onUpdateTable(tableId, updater, apartado.id)}
                onAddTableColumn={(tableId) => onAddTableColumn(tableId, apartado.id)}
                onAddTableRow={(tableId) => onAddTableRow(tableId, apartado.id)}
                onRemoveTable={(tableId) => onRemoveTable(tableId, apartado.id)}
                onTableOut={onTableOut}
              />
              {!readOnly ? <RemovedTables removed={block.removedTables} tables={apartado.tables} onRestore={(id) => setOut("table", id, "removed", false)} /> : null}
            </GeneratedApartadoCard>
          </div>
        </GeneratedApartadoFrame>
      )}
      />
      ) : null}
    </BlockCard>
  );
}

/**
 * A subbloque the calculation writes, in the card of any subbloque with the
 * same controls; what the calculation owns is disabled and says why.
 */
function GeneratedApartadoCard({
  apartado, block, section, displayLabel, siblingIndex, readOnly, lock, unprinted, original, canMoveUp, canMoveDown,
  onMove, onRename, onChange, onVisibleChange, onRemove, onAddTable, ownContent, onTake, children,
}: {
  /** Its block is one the dictamen does not have yet: taken into the document before «Agregar» starts. */
  onTake?: () => void;
  apartado: Apartado;
  block: Block;
  section: AppSection;
  displayLabel: string;
  siblingIndex: number;
  readOnly: boolean;
  /** Why it is not moved nor added to yet. */
  lock?: string;
  /** Why it does not print as it is; null when it does. */
  unprinted: string | null;
  original: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (direction: -1 | 1) => void;
  onRename: (title: string) => void;
  onChange: (patch: Partial<Apartado>) => void;
  onVisibleChange: (visible: boolean) => void;
  onRemove: () => void;
  onAddTable: (kind?: NewTableKind) => void;
  /** What adds and edits concepts and images of his own in it, as in any subbloque; absent while the dictamen does not have it. */
  ownContent?: { editor: ApartadoEditorCallbacks; allSections: AppSection[]; conceptSearch: string; onConceptSearchChange: (search: string) => void };
  children: ReactNode;
}) {
  const hidden = isGeneratedOut(block, "apartado", "hidden", apartado.id);
  const croquisGenerator = useCroquisGenerator();
  const editor = ownContent?.editor;
  const own = apartado.concepts.length + apartado.images.length > 0;
  // «Agregar» offers what any subbloque's does (videos 9.2 and 9.3: «todo lo quiero igual»); they stay when the calculation writes it again.
  const addControl = editor && ownContent ? (
    <ContentCreationControl
      capabilities={{ concepts: true, images: true, tables: true }}
      signatureAddress={{ sectionId: section.id, blockId: block.id, apartadoId: apartado.id }}
      conceptControl={
        <ConceptCreationControl
          conceptReferences={searchedConceptReferences(ownContent.allSections, block.id, ownContent.conceptSearch)}
          conceptSearch={ownContent.conceptSearch}
          readOnly={readOnly}
          triggerClassName="h-10 w-full justify-start text-sm"
          triggerVariant="ghost"
          onAddConcept={(type) => editor.onAddSubConcept(section.id, block.id, apartado.id, type)}
          onAddConceptFromExisting={(concept, mode) => editor.onAddConceptFromExisting(section.id, block.id, concept, mode, apartado.id)}
          onConceptSearchChange={ownContent.onConceptSearchChange}
        />
      }
      readOnly={readOnly}
      onAddFormula={() => editor.onAddSubConcept(section.id, block.id, apartado.id, "formula")}
      onAddImage={(event) => editor.onAddImage(section.id, block.id, event, apartado.id)}
      onAddCroquis={croquisGenerator ? () => croquisGenerator.openInsert({ sectionId: section.id, blockId: block.id, apartadoId: apartado.id }) : undefined}
      croquisLock={croquisInsertLock(section.id)}
      onAddTable={onAddTable}
    />
  ) : <ContentCreationControl capabilities={{ tables: true }} lock={lock} readOnly={readOnly} onAddTable={onAddTable} />;
  const allConcepts = ownContent ? workspaceConcepts(ownContent.allSections) : [];
  const ownIds = new Set([...apartado.concepts, ...apartado.images].map((item) => item.id.toLowerCase()));
  const ownLayout = resolveContentLayout(apartado);
  const ownRows: ContentLayout = { version: 2, rows: ownLayout.rows.filter((row) => row.columns.some((column) => column.items.some((item) => ownIds.has(item.id.toLowerCase())))) };
  const printTitle = { printed: !apartado.titleHidden, onChange: (printed: boolean) => onChange({ titleHidden: printed ? undefined : true }) };
  return (
    <ApartadoEditor
      calculatedTitle={{ original, refusal: conclusiveLabelRefusal }}
      extraActions={
        <>
          {onTake ? <span className="contents" onPointerDownCapture={onTake} onKeyDownCapture={(event) => { if (event.key === "Enter" || event.key === " ") onTake(); }}>{addControl}</span> : addControl}
          <ApartadoTransferMenu
            section={section}
            block={block}
            apartado={apartado}
            label={`el ${SUBBLOCK_TERM}`}
            printTitle={lock ? undefined : printTitle}
            technicalList={{
              on: apartado.presentationMode === "technical-list",
              onChange: (on) => onChange({ presentationMode: on ? "technical-list" : undefined }),
              ...(own ? {} : { lock: GENERATED_APARTADO_CONCEPTS_REASON }),
            }}
            lock={GENERATED_BLOCK_REASON}
          />
        </>
      }
      printTitle={lock ? undefined : printTitle}
      displayLabel={displayLabel}
      readOnly={readOnly}
      // «Mostrar» puts back what was hidden by the subbloque itself; what its tables hide, they show.
      subBlock={{ ...apartado, enabled: !hidden }}
      subBlockTerm={SUBBLOCK_TERM}
      siblingIndex={siblingIndex}
      capabilities={getApartadoEditorCapabilities()}
      locks={{ move: lock, pageBreak: lock, ...(own ? {} : { alignment: GENERATED_APARTADO_CONCEPTS_REASON, design: GENERATED_APARTADO_CONCEPTS_REASON }) }}
      notice={
        !apartado.enabled ? (
          <p className="mb-3 text-xs font-medium text-highlight-strong" data-apartado-hidden="">
            {hidden ? "Oculto: no sale en el dictamen. El cálculo lo sigue usando." : "No sale en el dictamen: todas sus tablas están ocultas o eliminadas."}
          </p>
        )
          : unprinted ? <UnprintedNotice>{unprinted}</UnprintedNotice> : null
      }
      conceptPresentation={apartado.conceptPresentation}
      onConceptPresentationChange={(next) => onChange({ conceptPresentation: next })}
      onPresentationModeChange={(next) => onChange({ presentationMode: next })}
      onRemove={onRemove}
      onTitleChange={onRename}
      onVisibleChange={onVisibleChange}
      onPageBreakChange={(mode) => onChange(pageBreakPatch(mode))}
      onMoveUp={() => onMove(-1)}
      onMoveDown={() => onMove(1)}
      canMoveUp={canMoveUp}
      canMoveDown={canMoveDown}
      deletesAtOnce
    >
      {/* «Duplicar» of the calculation's tables copies them here as his own (video 9.16, 19:46). */}
      {/* Only once the dictamen has its block (`onTake` is there while it does not): the copy goes into it. */}
      <ContentItemSource address={ownContent && !onTake ? { sectionId: section.id, blockId: block.id, apartadoId: apartado.id } : undefined}>{children}</ContentItemSource>
      {/* His concepts and images, edited as in any subbloque, under the calculation's tables. */}
      {editor && own ? (
        <EditableContentLayout
          container={{ ...apartado, tables: [], contentLayout: ownRows }}
          allConcepts={allConcepts}
          allContainers={[apartado]}
          conceptCallbacks={{
            onRemove: (conceptId) => editor.onRemoveSubConcept(section.id, block.id, apartado.id, conceptId),
            onUpdate: (conceptId, patch) => editor.onUpdateSubConcept(section.id, block.id, apartado.id, conceptId, patch),
            onDuplicate: (conceptId) => editor.onDuplicateConcepts(section.id, block.id, [conceptId], apartado.id),
            moveSource: { sectionId: section.id, blockId: block.id, apartadoId: apartado.id },
            onUpdateEverywhere: editor.onUpdateConceptEverywhere,
            onChangeRelation: editor.onChangeConceptRelation,
            onUnlink: editor.onUnlinkConcept,
          }}
          imageCallbacks={{
            onRemove: (imageId) => editor.onRemoveImage(section.id, block.id, imageId, apartado.id),
            onUpdate: (imageId, patch) => editor.onUpdateImage(section.id, block.id, imageId, patch, apartado.id),
          }}
          tableCallbacks={{ onAddColumn: () => undefined, onAddRow: () => undefined, onRemove: () => undefined, onUpdate: () => undefined }}
          readOnly={readOnly}
          enableLayoutControls
          layout="caratulaGrid"
          // The rows of the calculation's tables stay first; his rows follow as he arranges them.
          onContentLayoutChange={(next) => onChange({ contentLayout: { version: 2, rows: [...ownLayout.rows.filter((row) => !ownRows.rows.includes(row)), ...next.rows] } })}
          dndContextMode="standalone"
          containerRef={{ kind: "apartado", blockId: block.id, apartadoId: apartado.id }}
        />
      ) : null}
    </ApartadoEditor>
  );
}

/**
 * The controls of a section's header, the same for every section: hide,
 * rename and delete. A required section shows hide and delete disabled.
 */
function SectionHeaderActions({
  capabilities,
  onRemove,
  onRename,
  onStartRename,
  onVisibleChange,
  readOnly,
  renaming,
  section,
}: {
  capabilities: EditorCapabilities;
  onRemove?: () => void;
  onRename?: (sectionId: string, title: string) => void;
  onStartRename: () => void;
  onVisibleChange: (visible: boolean) => void;
  readOnly: boolean;
  renaming: boolean;
  section: AppSection;
}) {
  const visible = section.enabled !== false;
  const hideLabel = capabilities.visibility ? `${visible ? "Ocultar" : "Mostrar"} sección` : REQUIRED_SECTION_HINT;
  const deleteLabel = capabilities.delete ? "Eliminar la sección con todo su contenido" : REQUIRED_SECTION_HINT;
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-label={hideLabel}
        title={hideLabel}
        disabled={readOnly || !capabilities.visibility}
        onClick={() => onVisibleChange(!visible)}
      >
        {visible ? <EyeOff /> : <Eye />}
        {visible ? "Ocultar" : "Mostrar"}
      </Button>
      {onRename ? (
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="Renombrar sección"
          title="Renombrar sección"
          disabled={readOnly || renaming}
          onClick={onStartRename}
        >
          <PencilLine />
        </Button>
      ) : null}
      {/* Deleting a section takes it whole: a labeled button, not a bare trash can that reads like "clear". */}
      {onRemove ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-label={capabilities.delete ? "Eliminar sección" : REQUIRED_SECTION_HINT}
          title={deleteLabel}
          disabled={readOnly || !capabilities.delete}
          onClick={onRemove}
        >
          <Trash2 />
          Eliminar sección
        </Button>
      ) : null}
    </>
  );
}

/** The section's title as a text box: Enter or the check keeps it, Escape or the cross drops it. */
function SectionTitleField({ title, onCommit, onCancel }: { title: string; onCommit: (title: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(title);
  return (
    <span className="flex items-center gap-1">
      <Input
        autoFocus
        aria-label="Título de la sección"
        className="h-8 max-w-80 font-sans font-semibold tracking-normal uppercase"
        maxLength={SECTION_TITLE_MAX}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onCommit(value);
          } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <Button type="button" size="icon-sm" variant="ghost" aria-label="Guardar el título" onClick={() => onCommit(value)}>
        <Check />
      </Button>
      <Button type="button" size="icon-sm" variant="ghost" aria-label="Cancelar" onClick={onCancel}>
        <X />
      </Button>
    </span>
  );
}

/**
 * Why the fichas of a market do not print: its market is out of the dictamen
 * («Agregar al informe valuatorio» off). Video 9.6, 19:45: «no aparecen
 * terrenos en venta» while the block showed its five photos.
 */
function fichasUnprintedReason(block: Block, sections: AppSection[]): string | null {
  if (!blockLeftOutOfReport(block, excludedReportApproaches(sections))) return null;
  return "Estas fichas no se imprimen: su mercado no está en el dictamen. Actívalo con «Agregar al informe valuatorio» en su sección de cálculo y salen aquí.";
}
