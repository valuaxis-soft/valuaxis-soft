import type { GeneratedVisibility, PendingBlocks, PendingBlockSettings } from "./calculation/generated-visibility";
import { readInheritedTexts } from "@/features/valuations/services/inherited-texts";
import { VALUE_CHART_WIDTH, readPhotoGrid, type PhotoGridSettings } from "@/features/valuations/model";
import type { BlockFlowV2, ConceptAlign, ConceptCellStyle, ConceptDateFormat, ConceptType, ConceptValueFormat, ContentLayout, HeaderDataSettings, HeaderExtraField, ImageCaption, ImageLayoutWidth, ImageRotation, OwnTitles, ApartadoPresentationMode, ValueChartStyle } from "@/features/valuations/model";
import { readStoredCaptions, readStoredRotation } from "@/features/valuations/services/image-captions";
import { isDefaultImageFraming, readStoredImageFraming, type ImageFraming } from "@/features/valuations/services/image-framing";
import { readCroquisMarker, type CroquisImageMarker } from "@/features/maps/croquis-marker";
import { isColumnGaps, withColumnGaps, type ConceptPresentation } from "@/features/valuations/services/concept-presentation";
import { isBlockFlowV2 } from "@/features/valuations/services/block-flow";
import { readFormulaDisplay, type FormulaDisplay } from "@/features/valuations/services/formula-notation";
import { readDocumentTypography, type DocumentTypography } from "@/features/valuations/services/document-typography";
import { readPageNumbering, type PageNumbering } from "@/features/valuations/services/page-numbering";
import { readDocumentPalette, type DocumentPalette } from "@/features/valuations/services/document-palette";
import { normalizeHeaderExtraFields } from "@/features/valuations/services/caratula-company-header";
import { normalizeHeaderData } from "@/features/valuations/services/document-header-data";
import { isDefaultCoverImageSize, normalizeCoverImageSize, type CoverImageSize } from "@/features/valuations/services/cover-image-focus";
import {
  isBindingMargin,
  isTitleBandStyle,
  isDocumentTableFrame,
  type DocumentTableFrame,
  readDocumentTitle,
  isTitleBarStyle,
  type BindingMargin,
  type TitleBandStyle,
  type TitleBarStyle,
} from "@/features/valuations/services/page-presentation";
import { isBlockTitleStyle, type BlockTitleStyle } from "@/features/valuations/services/block-title";
import { isContentLayout, normalizeContentLayout } from "@/features/valuations/services/content-layout";
import { readCaptureHeaders, type SectionCaptureHeaders } from "@/features/valuations/services/capture-headers";
import { readWorkingNotes, type WorkingNote } from "@/features/valuations/services/working-notes";
import {
  isPageBreakMode,
  isPageOrientation,
  isSectionDocumentRole,
  isSectionPageBreak,
  type PageBreakMode,
  type PageOrientation,
  type SectionDocumentRole,
  type SectionPageBreak,
} from "@/features/valuations/services/document-structure";
import { isReportApproach, type ReportApproach } from "@/features/valuations/services/report-approaches";
import { readStoredFormula, type TableFormula } from "@/features/valuations/services/table";

export type ConceptMetadata = {
  enabled: boolean;
  type?: ConceptType;
  labelKey?: string;
  valueKey?: string;
  layoutSpan?: "full" | "half";
  rowId?: string;
  spacingBefore?: number;
  spacingAfter?: number;
  /** «Formato de celda» and «Alineación» of the concept (model.ts). */
  cellStyle?: ConceptCellStyle;
  cellFit?: "content";
  align?: ConceptAlign;
  valueFormat?: ConceptValueFormat;
  sourceUnit?: ConceptValueFormat;
  customUnit?: string;
  dateFormat?: ConceptDateFormat;
  /** The options of a "list" concept. */
  options?: string[];
  /** The concept's value is computed; its references are the ids of concepts, tables, rows and columns. */
  formula?: TableFormula;
  /** The calculation's label of a concept of a generated block the appraiser renamed. */
  generatedLabel?: string;
  /** A concept of the conclusion the appraiser unlinked from the calculation. */
  calculationUnlinked?: boolean;
  /** What the calculation writes in the concept ("conclusion:value"…), whatever its label reads. */
  calculationKey?: string;
  /** The concluded value's own name while it prints under its row's of the resumen. */
  ownLabel?: string;
  /** A date linked to the header's: the valuation date or the validity. */
  headerDate?: "valuation" | "validity";
  /** A line of the appraiser's own of «Dictamen valuatorio» (caratula-company-header.ts). */
  coverLine?: boolean;
  /** How the formula the concept shows prints (formula-notation.ts). */
  formulaDisplay?: FormulaDisplay;
};

export type ImageMetadata = {
  enabled: boolean;
  layoutWidth?: ImageLayoutWidth;
  layoutWidthPercent?: number;
  terrainSlot?: "macro" | "micro";
  captionText?: string;
  captionEnabled?: boolean;
  captionPosition?: "top" | "bottom";
  captionAlign?: "left" | "center" | "right";
  captions?: ImageCaption[];
  rotation?: ImageRotation;
  framing?: ImageFraming;
  /** A croquis generated with the maps (any block, any section). */
  croquis?: CroquisImageMarker;
};

export type SectionMetadata = {
  enabled: boolean;
  startOnNewPage?: boolean;
  flowSpacingBeforePx?: number;
  /** The document's choice, carried by its carátula section. */
  thousandsSeparator?: boolean;
  /** The document's binding margin, carried by its carátula section. */
  bindingMargin?: BindingMargin;
  /** The document's style of title bars, carried by its carátula section. */
  titleBars?: TitleBarStyle;
  /** The document's style of title band, carried by its carátula section. */
  titleBand?: TitleBandStyle;
  /** The frame of the document's tables, carried by its carátula section. */
  tableFrame?: DocumentTableFrame;
  /** The name of the document, in the band of every page, carried by its carátula section. */
  documentTitle?: string;
  /** The document's colours, carried by its carátula section. */
  palette?: DocumentPalette;
  /** The document's letter and its size, carried by its carátula section. */
  typography?: DocumentTypography;
  /** The numbers on the foot of the pages, carried by its carátula section. */
  pageNumbers?: PageNumbering;
  /** The carátula prints its blocks in the editor's order. */
  freeBlockOrder?: boolean;
  /** The document prints the advertisers' name and phone (matrix 1.5 bis), carried by its carátula section. */
  advertiserData?: boolean;
  /** The document prints the legend of software and AI tools (matrix 1.7), carried by its carátula section. */
  aiToolsLegend?: boolean;
  /** The document's format version, carried by its carátula section (services/layout-refresh.ts). */
  layoutVersion?: number;
  /** The texts taken from a template of before, to be reviewed, carried by its carátula section (services/template-texts.ts). */
  inheritedTexts?: Record<string, string>;
  /** Chapter or annex, as the appraiser chose. */
  documentRole?: SectionDocumentRole;
  /** The label the annex prints instead of "ANEXO n". */
  annexTitle?: string;
  /** Whether the section starts on a new page or continues the one before. */
  pageBreak?: SectionPageBreak;
  /** The approaches of the section left out of the dictamen. */
  excludedFromReport?: ReportApproach[];
  /** The headers of the capture tables of its calculation panel, as the appraiser named and grouped them. */
  captureHeaders?: SectionCaptureHeaders;
  /** «Apuntes»: images the appraiser keeps with the section, never printed in the dictamen. */
  workingNotes?: WorkingNote[];
  /** What the appraiser set on the blocks its calculation has not written yet. */
  pendingBlocks?: PendingBlocks;
  /** A section the appraiser added. */
  custom?: boolean;
  /** The appraiser renamed the section's tab. */
  titleEdited?: boolean;
  /** The appraiser deleted the section. */
  removed?: boolean;
};

export type BlockMetadata = {
  enabled: boolean;
  /** The title is not printed («Imprimir título: no»). */
  titleHidden?: boolean;
  /** How the title prints, when the appraiser chose («Estilo del título»). */
  titleStyle?: BlockTitleStyle;
  startOnNewPage?: boolean;
  pageBreak?: PageBreakMode;
  /** Only when "landscape": the block prints on pages lying on their side. */
  pageOrientation?: PageOrientation;
  contentLayout?: ContentLayout;
  blockFlow?: BlockFlowV2;
  conceptPresentation?: ConceptPresentation;
  flowSpacingBeforePx?: number;
  /** The carátula's company header block only: the extra header data. */
  headerFields?: HeaderExtraField[];
  /** The carátula's company header block only: the firm's data hidden or written here (document-header-data.ts). */
  headerData?: HeaderDataSettings;
  /** Video 8.14: a block of photographs, its photos a row and their size. */
  photoGrid?: PhotoGridSettings;
  /** A block of the subject's photographs whose rows are the appraiser's (model.ts). */
  photosArranged?: boolean;
  /** A block of the calculation taken into the document before its first result (model.ts). */
  awaitingCalculation?: boolean;
  /** The carátula's company header block only: the size of the principal cover image. */
  coverImageSize?: CoverImageSize;
  coverImageRemoved?: string;
  coverImageCaptions?: ImageCaption[];
  /** The block of the concluded value only: it prints the chart of the values (V7.1-26). */
  valueChart?: boolean;
  /** The carátula's conclusion only: the title of the value's box written by hand. */
  valueTitle?: string;
  /** A block the calculation writes only: the ids of the subbloques the appraiser deleted. */
  removedApartados?: string[];
  /** And of the subbloques and tables he hid and the tables he deleted (generated-visibility.ts). */
  hiddenApartados?: string[];
  hiddenTables?: string[];
  removedTables?: string[];
  /** A block the calculation writes only: the titles the appraiser gave it and its subbloques. */
  ownTitles?: OwnTitles;
};

export type ApartadoMetadata = {
  enabled: boolean;
  /** The title is not printed («Imprimir título: no»). */
  titleHidden?: boolean;
  startOnNewPage?: boolean;
  pageBreak?: PageBreakMode;
  contentLayout?: ContentLayout;
  conceptPresentation?: ConceptPresentation;
  presentationMode?: ApartadoPresentationMode;
  flowSpacingBeforePx?: number;
  /** The conclusion's subbloque of the chart of the values, and its style. */
  valueChart?: boolean;
  valueChartStyle?: ValueChartStyle;
  valueChartWidth?: number;
};

const VALUE_CHART_STYLES: readonly ValueChartStyle[] = ["bars", "bars-3d", "horizontal", "pie"];
const readValueChartStyle = (value: unknown): ValueChartStyle | undefined =>
  (isRecord(value) && VALUE_CHART_STYLES.includes(value.valueChartStyle as ValueChartStyle) ? value.valueChartStyle as ValueChartStyle : undefined);

const readValueChartWidth = (value: unknown): number | undefined => {
  const width = isRecord(value) ? value.valueChartWidth : undefined;
  return typeof width === "number" && Number.isFinite(width) ? Math.min(VALUE_CHART_WIDTH.max, Math.max(VALUE_CHART_WIDTH.min, Math.round(width))) : undefined;
};

/* ------------------------------------------------------------------ */
/*  Flow spacing canonical capability                                  */
/* ------------------------------------------------------------------ */

/**
 * Resolve flow spacing before a structural element.
 *
 * - undefined → defaultValue (caller supplies the current structural default)
 * - 0 → 0 (explicit zero is valid)
 * - positive finite → same value
 * - negative / NaN / Infinity → defaultValue
 *
 * IMPORTANT: never use `value || defaultValue` because 0 is valid.
 */
export function resolveFlowSpacingBeforePx(
  explicitValue: number | undefined,
  defaultValue: number,
): number {
  if (typeof explicitValue === "number" && Number.isFinite(explicitValue) && explicitValue >= 0) {
    return explicitValue;
  }
  return defaultValue;
}

type ConceptMetadataContent = Partial<Omit<ConceptMetadata, "enabled">> & { enabled?: boolean };
type ImageMetadataContent = Partial<Omit<ImageMetadata, "enabled">> & { enabled?: boolean };
type SectionMetadataContent = Partial<Omit<SectionMetadata, "enabled">> & { enabled?: boolean };
/** The longest title of the carátula value box written by hand. */
export const VALUE_TITLE_MAX = 200;

type BlockMetadataContent = Partial<Omit<BlockMetadata, "enabled">> & { enabled?: boolean };
type ApartadoMetadataContent = Partial<Omit<ApartadoMetadata, "enabled">> & { enabled?: boolean };

export function conceptMetadataFromContent(content: ConceptMetadataContent): ConceptMetadata {
  return {
    enabled: content.enabled !== false,
    layoutSpan: content.layoutSpan,
    rowId: content.rowId,
    spacingBefore: content.spacingBefore,
    spacingAfter: content.spacingAfter,
    ...readConceptCell(content),
    valueFormat: content.valueFormat,
    sourceUnit: content.sourceUnit,
    customUnit: content.customUnit,
    dateFormat: content.dateFormat,
    options: content.options,
    type: content.type,
    labelKey: content.labelKey,
    valueKey: content.valueKey,
    formula: content.formula,
    generatedLabel: content.generatedLabel,
    calculationUnlinked: content.calculationUnlinked || undefined,
    calculationKey: content.calculationKey || undefined,
    ...(content.ownLabel !== undefined ? { ownLabel: content.ownLabel } : {}),
    ...(content.headerDate ? { headerDate: content.headerDate } : {}),
    ...(content.coverLine ? { coverLine: true } : {}),
    ...(readFormulaDisplay(content.formulaDisplay) ? { formulaDisplay: readFormulaDisplay(content.formulaDisplay) } : {}),
  };
}

export function hydrateConceptMetadata(config: unknown): ConceptMetadata {
  return {
    // Hidden in the dictamen by the appraiser (save-payload.ts): `hidden`, never the `enabled` of before.
    enabled: !readConfigMetadata(config, (value) => readBooleanMetadata(value, "hidden")),
    type: conceptTypeMetadata(config),
    labelKey: conceptStringMetadata(config, "labelKey"),
    valueKey: conceptStringMetadata(config, "valueKey"),
    layoutSpan: conceptLayoutSpan(config),
    rowId: conceptStringMetadata(config, "rowId"),
    spacingBefore: conceptNumberMetadata(config, "spacingBefore"),
    spacingAfter: conceptNumberMetadata(config, "spacingAfter"),
    ...(readConfigMetadata(config, (value) => (isRecord(value) && Object.keys(readConceptCell(value)).length ? readConceptCell(value) : undefined)) ?? {}),
    valueFormat: conceptValueFormat(config),
    sourceUnit: conceptSourceUnit(config),
    customUnit: conceptStringMetadata(config, "customUnit"),
    dateFormat: conceptDateFormat(config),
    options: readConfigMetadata(config, readConceptOptions),
    formula: readConfigMetadata(config, (value) => (isRecord(value) ? readStoredFormula(value.formula) : undefined)),
    generatedLabel: conceptStringMetadata(config, "generatedLabel"),
    calculationUnlinked: readConfigMetadata(config, (value) => readBooleanMetadata(value, "calculationUnlinked")) || undefined,
    calculationKey: conceptStringMetadata(config, "calculationKey"),
    ...readOwnLabel(config),
    ...readHeaderDate(config),
    ...(readConfigMetadata(config, (value) => readBooleanMetadata(value, "coverLine")) ? { coverLine: true } : {}),
    ...readStoredFormulaDisplay(config),
  };
}

/** The concluded value's own name, also an empty one. */
function readOwnLabel(config: unknown): { ownLabel?: string } {
  const ownLabel = readConfigMetadata(config, (value) => (isRecord(value) && typeof value.ownLabel === "string" ? value.ownLabel : undefined));
  return ownLabel === undefined ? {} : { ownLabel };
}

function readStoredFormulaDisplay(config: unknown): { formulaDisplay?: FormulaDisplay } {
  const formulaDisplay = readConfigMetadata(config, (value) => (isRecord(value) ? readFormulaDisplay(value.formulaDisplay) : undefined));
  return formulaDisplay ? { formulaDisplay } : {};
}

const CELL_STYLES: readonly ConceptCellStyle[] = ["shaded", "boxed", "shaded-boxed", "color"];
const ALIGNS: readonly ConceptAlign[] = ["left", "center", "right", "justify"];

/** «Formato de celda» and «Alineación» of a concept: known values only, absent otherwise. */
export function readConceptCell(value: { cellStyle?: unknown; cellFit?: unknown; align?: unknown }): Pick<ConceptMetadata, "cellStyle" | "cellFit" | "align"> {
  const cellStyle = CELL_STYLES.find((style) => style === value.cellStyle);
  const align = ALIGNS.find((entry) => entry === value.align);
  return {
    ...(cellStyle ? { cellStyle } : {}),
    ...(cellStyle && value.cellFit === "content" ? { cellFit: "content" as const } : {}),
    ...(align ? { align } : {}),
  };
}

function readHeaderDate(config: unknown): { headerDate?: "valuation" | "validity" } {
  const kind = conceptStringMetadata(config, "headerDate");
  return kind === "valuation" || kind === "validity" ? { headerDate: kind } : {};
}

export function imageMetadataFromContent(content: ImageMetadataContent): ImageMetadata {
  return {
    enabled: content.enabled !== false,
    layoutWidth: content.layoutWidth,
    layoutWidthPercent: content.layoutWidthPercent,
    terrainSlot: content.terrainSlot,
    captionText: content.captionText,
    captionEnabled: content.captionEnabled,
    captionPosition: content.captionPosition,
    captionAlign: content.captionAlign,
    captions: content.captions,
    rotation: content.rotation,
    framing: content.framing && !isDefaultImageFraming(content.framing) ? content.framing : undefined,
    croquis: content.croquis,
  };
}

export function hydrateImageMetadata(config: unknown): ImageMetadata {
  return {
    enabled: true,
    layoutWidth: imageLayoutWidth(config),
    layoutWidthPercent: imageNumberMetadata(config, "layoutWidthPercent"),
    terrainSlot: imageTerrainSlot(config),
    captionText: imageCaptionText(config),
    captionEnabled: imageCaptionEnabled(config),
    captionPosition: imageCaptionPosition(config),
    captionAlign: imageCaptionAlign(config),
    captions: readConfigMetadata(config, (value) => (isRecord(value) ? readStoredCaptions(value.captions) : undefined)),
    rotation: readConfigMetadata(config, (value) => (isRecord(value) ? readStoredRotation(value.rotation) : undefined)),
    framing: readConfigMetadata(config, (value) => (isRecord(value) ? readStoredImageFraming(value.framing) : undefined)),
    croquis: readConfigMetadata(config, (value) => (isRecord(value) ? readCroquisMarker(value.croquis) : undefined)),
  };
}

export function sectionMetadataFromContent(content: SectionMetadataContent): SectionMetadata {
  const palette = readDocumentPalette(content.palette);
  const typography = readDocumentTypography(content.typography);
  return {
    enabled: content.enabled !== false,
    startOnNewPage: content.startOnNewPage,
    flowSpacingBeforePx: content.flowSpacingBeforePx,
    thousandsSeparator: content.thousandsSeparator,
    bindingMargin: content.bindingMargin,
    titleBars: content.titleBars,
    titleBand: content.titleBand,
    ...(isDocumentTableFrame(content.tableFrame) ? { tableFrame: content.tableFrame } : {}),
    ...(readDocumentTitle(content.documentTitle) ? { documentTitle: readDocumentTitle(content.documentTitle) } : {}),
    ...(palette ? { palette } : {}),
    ...(typography ? { typography } : {}),
    ...(readPageNumbering(content.pageNumbers) ? { pageNumbers: readPageNumbering(content.pageNumbers) } : {}),
    ...(content.freeBlockOrder ? { freeBlockOrder: true } : {}),
    ...(content.advertiserData ? { advertiserData: true } : {}),
    ...(content.aiToolsLegend ? { aiToolsLegend: true } : {}),
    ...(isLayoutVersion(content.layoutVersion) ? { layoutVersion: content.layoutVersion } : {}),
    ...(readInheritedTexts(content.inheritedTexts) ? { inheritedTexts: content.inheritedTexts } : {}),
    ...(content.documentRole ? { documentRole: content.documentRole } : {}),
    ...(content.annexTitle?.trim() ? { annexTitle: content.annexTitle.trim() } : {}),
    ...(content.pageBreak ? { pageBreak: content.pageBreak } : {}),
    ...(content.excludedFromReport?.length ? { excludedFromReport: content.excludedFromReport } : {}),
    ...(content.captureHeaders && Object.keys(content.captureHeaders).length ? { captureHeaders: content.captureHeaders } : {}),
    ...(readWorkingNotes(content.workingNotes) ? { workingNotes: readWorkingNotes(content.workingNotes) } : {}),
    ...(readPendingBlocks(content.pendingBlocks) ? { pendingBlocks: readPendingBlocks(content.pendingBlocks) } : {}),
    custom: content.custom,
    titleEdited: content.titleEdited,
    ...(content.removed ? { removed: true } : {}),
  };
}

/** A section the appraiser added and later deleted: kept in the database, never read back. */
export function isRemovedSectionConfig(config: unknown) {
  return isRecord(config) && config.removed === true;
}

export function hydrateSectionMetadata(config: unknown): SectionMetadata {
  return {
    enabled: true,
    startOnNewPage: sectionBooleanMetadata(config, "startOnNewPage"),
    flowSpacingBeforePx: readFlowSpacingBeforePx(config),
    thousandsSeparator: sectionBooleanMetadata(config, "thousandsSeparator"),
    bindingMargin: readConfigMetadata(config, (value) => (isRecord(value) && isBindingMargin(value.bindingMargin) ? value.bindingMargin : undefined)),
    titleBars: readConfigMetadata(config, (value) => (isRecord(value) && isTitleBarStyle(value.titleBars) ? value.titleBars : undefined)),
    titleBand: readConfigMetadata(config, (value) => (isRecord(value) && isTitleBandStyle(value.titleBand) ? value.titleBand : undefined)),
    tableFrame: readConfigMetadata(config, (value) => (isRecord(value) && isDocumentTableFrame(value.tableFrame) ? value.tableFrame : undefined)),
    documentTitle: readConfigMetadata(config, (value) => (isRecord(value) ? readDocumentTitle(value.documentTitle) : undefined)),
    palette: readConfigMetadata(config, (value) => (isRecord(value) ? readDocumentPalette(value.palette) : undefined)),
    typography: readConfigMetadata(config, (value) => (isRecord(value) ? readDocumentTypography(value.typography) : undefined)),
    pageNumbers: readConfigMetadata(config, (value) => (isRecord(value) ? readPageNumbering(value.pageNumbers) : undefined)),
    freeBlockOrder: sectionBooleanMetadata(config, "freeBlockOrder"),
    advertiserData: sectionBooleanMetadata(config, "advertiserData"),
    aiToolsLegend: sectionBooleanMetadata(config, "aiToolsLegend"),
    layoutVersion: readConfigMetadata(config, (value) => (isRecord(value) && isLayoutVersion(value.layoutVersion) ? value.layoutVersion : undefined)),
    inheritedTexts: readConfigMetadata(config, (value) => (isRecord(value) ? readInheritedTexts(value.inheritedTexts) : undefined)),
    documentRole: readConfigMetadata(config, (value) => (isRecord(value) && isSectionDocumentRole(value.documentRole) ? value.documentRole : undefined)),
    annexTitle: readConfigMetadata(config, (value) => (isRecord(value) && typeof value.annexTitle === "string" && value.annexTitle.trim() ? value.annexTitle.trim().slice(0, 60) : undefined)),
    pageBreak: readConfigMetadata(config, (value) => (isRecord(value) && isSectionPageBreak(value.pageBreak) ? value.pageBreak : undefined)),
    excludedFromReport: readConfigMetadata(config, (value) => {
      if (!isRecord(value) || !Array.isArray(value.excludedFromReport)) return undefined;
      const approaches = value.excludedFromReport.filter(isReportApproach);
      return approaches.length ? approaches : undefined;
    }),
    captureHeaders: readConfigMetadata(config, (value) => (isRecord(value) ? readCaptureHeaders(value.captureHeaders) : undefined)),
    workingNotes: readConfigMetadata(config, (value) => (isRecord(value) ? readWorkingNotes(value.workingNotes) : undefined)),
    pendingBlocks: readConfigMetadata(config, (value) => (isRecord(value) ? readPendingBlocks(value.pendingBlocks) : undefined)),
    custom: sectionBooleanMetadata(config, "custom"),
    titleEdited: sectionBooleanMetadata(config, "titleEdited"),
    removed: sectionBooleanMetadata(config, "removed"),
  };
}

export function blockMetadataFromContent(content: BlockMetadataContent): BlockMetadata {
  return {
    enabled: content.enabled !== false,
    ...(content.titleHidden ? { titleHidden: true } : {}),
    ...(isBlockTitleStyle(content.titleStyle) ? { titleStyle: content.titleStyle } : {}),
    startOnNewPage: content.startOnNewPage,
    ...(content.pageBreak ? { pageBreak: content.pageBreak } : {}),
    ...(content.pageOrientation === "landscape" ? { pageOrientation: "landscape" } : {}),
    contentLayout: content.contentLayout,
    blockFlow: content.blockFlow,
    conceptPresentation: content.conceptPresentation,
    flowSpacingBeforePx: content.flowSpacingBeforePx,
    headerFields: content.headerFields,
    ...(normalizeHeaderData(content.headerData) ? { headerData: normalizeHeaderData(content.headerData) } : {}),
    coverImageSize: content.coverImageSize,
    ...(readStoredFileId(content.coverImageRemoved) ? { coverImageRemoved: content.coverImageRemoved } : {}),
    ...(content.coverImageCaptions?.length ? { coverImageCaptions: content.coverImageCaptions } : {}),
    ...(readPhotoGrid(content.photoGrid) ? { photoGrid: readPhotoGrid(content.photoGrid) } : {}),
    ...(content.photosArranged ? { photosArranged: true } : {}),
    ...(content.awaitingCalculation ? { awaitingCalculation: true } : {}),
    valueChart: content.valueChart || undefined,
    ...(content.valueTitle?.trim() ? { valueTitle: content.valueTitle.trim().slice(0, VALUE_TITLE_MAX) } : {}),
    ...readVisibilityLists(content),
    ...(readOwnTitles(content.ownTitles) ? { ownTitles: readOwnTitles(content.ownTitles) } : {}),
  };
}

/** The titles the appraiser gave a block of the calculation and its subbloques: both texts, short, a reasonable number. */
function readOwnTitles(value: unknown): OwnTitles | undefined {
  if (!isRecord(value)) return undefined;
  const titles = Object.entries(value).slice(0, 50).flatMap(([key, entry]): Array<[string, { title: string; original: string }]> => {
    if (key.length > 200 || !isRecord(entry) || typeof entry.title !== "string" || typeof entry.original !== "string" || !entry.title.trim()) return [];
    return [[key, { title: entry.title.slice(0, OWN_TITLE_MAX), original: entry.original.slice(0, OWN_TITLE_MAX) }]];
  });
  return titles.length ? Object.fromEntries(titles) : undefined;
}
const OWN_TITLE_MAX = 220;

/** The public id of a stored file. */
const readStoredFileId = (value: unknown): string | undefined =>
  (typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value) ? value : undefined);

/** What the appraiser hid or deleted of a block the calculation writes. */
function readVisibilityLists(value: Record<string, unknown> | BlockMetadataContent): GeneratedVisibility {
  const lists = value as Record<string, unknown>;
  return Object.fromEntries((["removedApartados", "hiddenApartados", "hiddenTables", "removedTables"] as const).flatMap((list) => {
    const ids = readIdList(lists[list]);
    return ids ? [[list, ids]] : [];
  }));
}

/** What the appraiser set on the blocks a calculation has not written yet, by block id: known fields only. */
function readPendingBlocks(value: unknown): PendingBlocks | undefined {
  if (!isRecord(value)) return undefined;
  const blocks = Object.entries(value).slice(0, 50).flatMap(([id, entry]): Array<[string, PendingBlockSettings]> => {
    if (id.length > 200 || !isRecord(entry)) return [];
    const ownTitles = readOwnTitles(entry.ownTitles);
    const conceptPresentation = parseConceptPresentation(entry);
    const settings: PendingBlockSettings = {
      ...readVisibilityLists(entry),
      ...(typeof entry.title === "string" ? { title: entry.title.slice(0, OWN_TITLE_MAX) } : {}),
      ...(ownTitles ? { ownTitles } : {}),
      ...(entry.enabled === false ? { enabled: false } : {}),
      ...(entry.titleHidden === true ? { titleHidden: true } : {}),
      ...(isBlockTitleStyle(entry.titleStyle) ? { titleStyle: entry.titleStyle } : {}),
      ...(readPageBreak(entry) ? { pageBreak: readPageBreak(entry) } : {}),
      ...(isPageOrientation(entry.pageOrientation) ? { pageOrientation: entry.pageOrientation } : {}),
      ...(conceptPresentation ? { conceptPresentation } : {}),
    };
    return Object.keys(settings).length ? [[id.toLowerCase(), settings]] : [];
  });
  return blocks.length ? Object.fromEntries(blocks) : undefined;
}

/** The ids of subbloques or tables of a block the calculation writes: strings, each once, a reasonable number. */
function readIdList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids = [...new Set(value.filter((id): id is string => typeof id === "string" && id.trim() !== "" && id.length <= 200))].slice(0, 50);
  return ids.length ? ids : undefined;
}

export function hydrateBlockMetadata(config: unknown): BlockMetadata {
  const headerFields = readConfigMetadata(config, (value) => (isRecord(value) && Array.isArray(value.headerFields) ? normalizeHeaderExtraFields(value.headerFields) : undefined));
  const headerData = readConfigMetadata(config, (value) => (isRecord(value) ? normalizeHeaderData(value.headerData) : undefined));
  const coverImageSize = readConfigMetadata(config, (value) => (isRecord(value) && isRecord(value.coverImageSize) ? normalizeCoverImageSize(value.coverImageSize) : undefined));
  const pageBreak = readPageBreak(config);
  const pageOrientation = readConfigMetadata(config, (value) => (isRecord(value) && isPageOrientation(value.pageOrientation) ? value.pageOrientation : undefined));
  const valueTitle = readConfigMetadata(config, (value) => (isRecord(value) && typeof value.valueTitle === "string" && value.valueTitle.trim() ? value.valueTitle.trim().slice(0, VALUE_TITLE_MAX) : undefined));
  const visibility = readConfigMetadata(config, (value) => (isRecord(value) ? readVisibilityLists(value) : undefined));
  const ownTitles = readConfigMetadata(config, (value) => (isRecord(value) ? readOwnTitles(value.ownTitles) : undefined));
  const photoGrid = readConfigMetadata(config, (value) => (isRecord(value) ? readPhotoGrid(value.photoGrid) : undefined));
  const titleStyle = readConfigMetadata(config, (value) => (isRecord(value) && isBlockTitleStyle(value.titleStyle) ? value.titleStyle : undefined));
  const coverImageRemoved = readConfigMetadata(config, (value) => (isRecord(value) ? readStoredFileId(value.coverImageRemoved) : undefined));
  const coverImageCaptions = readConfigMetadata(config, (value) => (isRecord(value) ? readStoredCaptions(value.coverImageCaptions) : undefined));
  return {
    enabled: true,
    ...(coverImageRemoved ? { coverImageRemoved } : {}),
    ...(coverImageCaptions?.length ? { coverImageCaptions } : {}),
    ...(sectionBooleanMetadata(config, "titleHidden") ? { titleHidden: true } : {}),
    ...(titleStyle ? { titleStyle } : {}),
    startOnNewPage: sectionBooleanMetadata(config, "startOnNewPage"),
    ...(pageBreak ? { pageBreak } : {}),
    ...(pageOrientation === "landscape" ? { pageOrientation } : {}),
    contentLayout: parseContentLayout(config),
    blockFlow: parseBlockFlow(config),
    conceptPresentation: parseConceptPresentation(config),
    flowSpacingBeforePx: readFlowSpacingBeforePx(config),
    ...(headerFields?.length ? { headerFields } : {}),
    ...(headerData ? { headerData } : {}),
    ...(coverImageSize && !isDefaultCoverImageSize(coverImageSize) ? { coverImageSize } : {}),
    ...(readConfigMetadata(config, (value) => readBooleanMetadata(value, "valueChart")) ? { valueChart: true } : {}),
    ...(valueTitle ? { valueTitle } : {}),
    ...visibility,
    ...(ownTitles ? { ownTitles } : {}),
    ...(photoGrid ? { photoGrid } : {}),
    ...(readConfigMetadata(config, (value) => (isRecord(value) && value.photosArranged === true ? true : undefined)) ? { photosArranged: true } : {}),
    ...(sectionBooleanMetadata(config, "awaitingCalculation") ? { awaitingCalculation: true } : {}),
  };
}

export function apartadoMetadataFromContent(content: ApartadoMetadataContent): ApartadoMetadata {
  return {
    enabled: content.enabled !== false,
    ...(content.titleHidden ? { titleHidden: true } : {}),
    startOnNewPage: content.startOnNewPage,
    ...(content.pageBreak ? { pageBreak: content.pageBreak } : {}),
    contentLayout: content.contentLayout,
    conceptPresentation: content.conceptPresentation,
    presentationMode: content.presentationMode,
    flowSpacingBeforePx: content.flowSpacingBeforePx,
    ...(content.valueChart ? { valueChart: true } : {}),
    ...(content.valueChart && content.valueChartStyle && content.valueChartStyle !== "bars" ? { valueChartStyle: content.valueChartStyle } : {}),
    ...(content.valueChart && content.valueChartWidth ? { valueChartWidth: content.valueChartWidth } : {}),
  };
}

export function hydrateApartadoMetadata(config: unknown): ApartadoMetadata {
  const pageBreak = readPageBreak(config);
  return {
    // Only an explicit `false` hides it: apartados saved before visibility was stored show.
    enabled: readConfigMetadata(config, (value) => readBooleanMetadata(value, "enabled")) !== false,
    ...(sectionBooleanMetadata(config, "titleHidden") ? { titleHidden: true } : {}),
    startOnNewPage: sectionBooleanMetadata(config, "startOnNewPage"),
    ...(pageBreak ? { pageBreak } : {}),
    contentLayout: parseContentLayout(config),
    conceptPresentation: parseConceptPresentation(config),
    presentationMode: parsePresentationMode(config),
    flowSpacingBeforePx: readFlowSpacingBeforePx(config),
    ...(readConfigMetadata(config, (value) => readBooleanMetadata(value, "valueChart")) ? { valueChart: true } : {}),
    ...(readConfigMetadata(config, readValueChartStyle) ? { valueChartStyle: readConfigMetadata(config, readValueChartStyle) } : {}),
    ...(readConfigMetadata(config, readValueChartWidth) ? { valueChartWidth: readConfigMetadata(config, readValueChartWidth) } : {}),
  };
}

function readPageBreak(config: unknown): PageBreakMode | undefined {
  return readConfigMetadata(config, (value) => (isRecord(value) && isPageBreakMode(value.pageBreak) ? value.pageBreak : undefined));
}

function conceptTypeMetadata(config: unknown): ConceptType | undefined {
  return readConfigMetadata(config, readConceptType);
}

function conceptValueFormat(config: unknown): ConceptValueFormat | undefined {
  return readConfigMetadata(config, readConceptValueFormat);
}

function conceptSourceUnit(config: unknown): ConceptValueFormat | undefined {
  return readConfigMetadata(config, readConceptSourceUnit);
}

function conceptLayoutSpan(config: unknown): "full" | "half" | undefined {
  return readConfigMetadata(config, readLayoutSpan);
}

function conceptDateFormat(config: unknown): ConceptDateFormat | undefined {
  return readConfigMetadata(config, readConceptDateFormat);
}

function conceptNumberMetadata(config: unknown, key: "spacingBefore" | "spacingAfter") {
  return readConfigMetadata(config, (value) => readNumberMetadata(value, key));
}

function conceptStringMetadata(config: unknown, key: "labelKey" | "valueKey" | "customUnit" | "rowId" | "generatedLabel" | "calculationKey" | "headerDate") {
  const value = readConfigMetadata(config, (candidate) => readStringMetadata(candidate, key));
  return value || undefined;
}

function imageLayoutWidth(config: unknown): ImageLayoutWidth | undefined {
  return readConfigMetadata(config, readImageLayoutWidth);
}

function imageTerrainSlot(config: unknown): "macro" | "micro" | undefined {
  return readConfigMetadata(config, readImageTerrainSlot);
}

function imageNumberMetadata(config: unknown, key: "layoutWidthPercent") {
  return readConfigMetadata(config, (value) => readNumberMetadata(value, key));
}

function imageCaptionText(config: unknown): string | undefined {
  return readConfigMetadata(config, (value) => {
    if (!isRecord(value)) return undefined;
    const text = value.captionText;
    return typeof text === "string" ? text : undefined;
  });
}

function imageCaptionEnabled(config: unknown): boolean | undefined {
  return readConfigMetadata(config, (value) => {
    if (!isRecord(value)) return undefined;
    const enabled = value.captionEnabled;
    return typeof enabled === "boolean" ? enabled : undefined;
  });
}

function imageCaptionPosition(config: unknown): "top" | "bottom" | undefined {
  return readConfigMetadata(config, (value) => {
    if (!isRecord(value)) return undefined;
    const pos = value.captionPosition;
    return pos === "top" || pos === "bottom" ? pos : undefined;
  });
}

function imageCaptionAlign(config: unknown): "left" | "center" | "right" | undefined {
  return readConfigMetadata(config, (value) => {
    if (!isRecord(value)) return undefined;
    const align = value.captionAlign;
    return align === "left" || align === "center" || align === "right" ? align : undefined;
  });
}

function isLayoutVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value < 10_000;
}

function sectionBooleanMetadata(config: unknown, key: "startOnNewPage" | "thousandsSeparator" | "freeBlockOrder" | "advertiserData" | "aiToolsLegend" | "custom" | "titleEdited" | "removed" | "titleHidden" | "awaitingCalculation") {
  return readConfigMetadata(config, (value) => readBooleanMetadata(value, key));
}

function readConfigMetadata<T>(config: unknown, reader: (value: unknown) => T | undefined): T | undefined {
  if (!isRecord(config)) return undefined;
  return reader(config.payload) ?? reader(config);
}

function readConceptType(value: unknown): ConceptType | undefined {
  if (!isRecord(value)) return undefined;
  const type = value.type;
  return type === "text" ||
    type === "paragraph" ||
    type === "date" ||
    type === "phone" ||
    type === "email" ||
    type === "number" ||
    type === "currency" ||
    type === "measurement" ||
    type === "longText" ||
    type === "url" ||
    type === "list"
    ? type
    : undefined;
}

/** The options of a "list" concept: the short texts kept, in order; absent when there is no list. */
function readConceptOptions(value: unknown): string[] | undefined {
  if (!isRecord(value) || !Array.isArray(value.options)) return undefined;
  return value.options.filter((option): option is string => typeof option === "string");
}

function readConceptValueFormat(value: unknown): ConceptValueFormat | undefined {
  if (!isRecord(value)) return undefined;
  const valueFormat = value.valueFormat;
  return valueFormat === "plain" ||
    valueFormat === "mxn" ||
    valueFormat === "mxn-mn" ||
    valueFormat === "mxn-m2" ||
    valueFormat === "mxn-ha" ||
    valueFormat === "m" ||
    valueFormat === "m2" ||
    valueFormat === "m3" ||
    valueFormat === "km" ||
    valueFormat === "km2" ||
    valueFormat === "cm" ||
    valueFormat === "mm" ||
    valueFormat === "ha" ||
    valueFormat === "ha-a-ca" ||
    valueFormat === "in" ||
    valueFormat === "ft" ||
    valueFormat === "percent" ||
    valueFormat === "kg" ||
    valueFormat === "g" ||
    valueFormat === "l" ||
    valueFormat === "words" ||
    valueFormat === "custom"
    ? valueFormat
    : undefined;
}

function readConceptSourceUnit(value: unknown): ConceptValueFormat | undefined {
  if (!isRecord(value)) return undefined;
  const sourceUnit = value.sourceUnit;
  return sourceUnit === "plain" ||
    sourceUnit === "mxn" ||
    sourceUnit === "mxn-mn" ||
    sourceUnit === "mxn-m2" ||
    sourceUnit === "mxn-ha" ||
    sourceUnit === "m" ||
    sourceUnit === "m2" ||
    sourceUnit === "m3" ||
    sourceUnit === "km" ||
    sourceUnit === "km2" ||
    sourceUnit === "cm" ||
    sourceUnit === "mm" ||
    sourceUnit === "ha" ||
    sourceUnit === "ha-a-ca" ||
    sourceUnit === "in" ||
    sourceUnit === "ft" ||
    sourceUnit === "percent" ||
    sourceUnit === "kg" ||
    sourceUnit === "g" ||
    sourceUnit === "l" ||
    sourceUnit === "custom"
    ? sourceUnit
    : undefined;
}

function readLayoutSpan(value: unknown) {
  if (!isRecord(value)) return undefined;
  const layoutSpan = value.layoutSpan;
  return layoutSpan === "full" || layoutSpan === "half" ? layoutSpan : undefined;
}

function readConceptDateFormat(value: unknown): ConceptDateFormat | undefined {
  if (!isRecord(value)) return undefined;
  const dateFormat = value.dateFormat;
  return dateFormat === "short" || dateFormat === "long" || dateFormat === "normal"
    ? dateFormat
    : undefined;
}

function readImageLayoutWidth(value: unknown): ImageLayoutWidth | undefined {
  if (!isRecord(value)) return undefined;
  const layoutWidth = value.layoutWidth;
  return layoutWidth === "normal" || layoutWidth === "wide" || layoutWidth === "full"
    ? layoutWidth
    : undefined;
}

function readImageTerrainSlot(value: unknown): "macro" | "micro" | undefined {
  if (!isRecord(value)) return undefined;
  const terrainSlot = value.terrainSlot;
  return terrainSlot === "macro" || terrainSlot === "micro" ? terrainSlot : undefined;
}

function readNumberMetadata(value: unknown, key: "spacingBefore" | "spacingAfter" | "layoutWidthPercent") {
  if (!isRecord(value)) return undefined;
  const metadata = value[key];
  return typeof metadata === "number" && Number.isFinite(metadata) && metadata >= 0 ? metadata : undefined;
}

function readFlowSpacingBeforePx(config: unknown): number | undefined {
  return readConfigMetadata(config, (value) => {
    if (!isRecord(value)) return undefined;
    const v = value.flowSpacingBeforePx;
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
    return undefined;
  });
}

function readStringMetadata(value: unknown, key: "labelKey" | "valueKey" | "customUnit" | "rowId" | "generatedLabel" | "calculationKey" | "headerDate") {
  if (!isRecord(value)) return undefined;
  const metadata = value[key];
  return typeof metadata === "string" ? metadata : undefined;
}

function readBooleanMetadata(value: unknown, key: "enabled" | "startOnNewPage" | "thousandsSeparator" | "freeBlockOrder" | "advertiserData" | "aiToolsLegend" | "custom" | "titleEdited" | "removed" | "calculationUnlinked" | "valueChart" | "titleHidden" | "coverLine" | "awaitingCalculation" | "hidden") {
  if (!isRecord(value)) return undefined;
  const metadata = value[key];
  return typeof metadata === "boolean" ? metadata : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Safely parse a stored contentLayout from JConfiguracion JSONB.
 *
 * Only the row/column format (`version: 2`) is accepted; it is normalized
 * on the way in. Anything else (absent, malformed, or an obsolete flat
 * array) returns undefined, so the resolver bootstraps a layout from the
 * container's concepts/tables/images. Never mutates the input.
 */
function parseContentLayout(config: unknown): ContentLayout | undefined {
  if (!isRecord(config)) return undefined;

  const raw = config.contentLayout ?? (isRecord(config.payload) ? config.payload.contentLayout : undefined);
  if (!isContentLayout(raw)) return undefined;
  return normalizeContentLayout(raw);
}

/**
 * Safely parse a stored blockFlow from JConfiguracion JSONB.
 *
 * Only the structural-row format (`version: 2`) is accepted. Anything else
 * returns undefined, so the resolver falls back to the implicit order
 * (content rows, then apartados). Never mutates the input.
 */
function parseBlockFlow(config: unknown): BlockFlowV2 | undefined {
  if (!isRecord(config)) return undefined;
  const raw = config.blockFlow ?? (isRecord(config.payload) ? config.payload.blockFlow : undefined);
  return isBlockFlowV2(raw) ? raw : undefined;
}

/**
 * Safely parse a stored presentationMode from JConfiguracion JSONB.
 *
 * Returns undefined when absent or malformed. Never mutates the input.
 */
function parsePresentationMode(config: unknown): ApartadoPresentationMode | undefined {
  if (!isRecord(config)) return undefined;
  const raw = config.presentationMode ?? (isRecord(config.payload) ? config.payload.presentationMode : undefined);
  if (typeof raw === "string" && (raw === "normal" || raw === "technical-list")) {
    return raw;
  }
  return undefined;
}

/**
 * Safely parse a stored conceptPresentation from JConfiguracion JSONB.
 *
 * Supports both new format (mode/labelGuidePx) and legacy format
 * (labelGuidePreset/labelGuidePercent) for backward compatibility.
 *
 * Returns undefined when absent or malformed. Never mutates the input.
 */
function parseConceptPresentation(config: unknown): ConceptPresentation | undefined {
  if (!isRecord(config)) return undefined;
  const raw = config.conceptPresentation ?? (isRecord(config.payload) ? config.payload.conceptPresentation : undefined);
  if (!raw || !isRecord(raw)) return undefined;
  // «Quitar huecos por columna» goes with the sangría, whichever it is.
  return withColumnGaps(parseLabelGuide(raw), isColumnGaps(raw.columnGaps) ? raw.columnGaps : undefined);
}

function parseLabelGuide(raw: Record<string, unknown>): ConceptPresentation | undefined {

  const DEFAULT_PX = 120; // match concept-presentation.ts

  // New format: mode + labelGuideOffsetPx
  const mode = raw.mode;
  if (mode === "custom") {
    const offset = raw.labelGuideOffsetPx;
    if (typeof offset === "number" && Number.isFinite(offset)) {
      return { mode: "custom", labelGuideOffsetPx: offset };
    }
    // Legacy V3: mode=custom with absolute labelGuidePx → convert to offset
    const absolutePx = raw.labelGuidePx;
    if (typeof absolutePx === "number" && Number.isFinite(absolutePx)) {
      return { mode: "custom", labelGuideOffsetPx: absolutePx - DEFAULT_PX };
    }
    return undefined;
  }

  // Legacy format: labelGuidePreset + labelGuidePercent → convert to offset
  const preset = raw.labelGuidePreset;
  if (preset === "custom") {
    const percent = raw.labelGuidePercent;
    if (typeof percent === "number" && Number.isFinite(percent)) {
      const absolutePx = Math.round(690 * (percent / 100));
      return { mode: "custom", labelGuideOffsetPx: absolutePx - DEFAULT_PX };
    }
    return undefined;
  }

  // Legacy preset (compact/normal/wide) → convert to offset
  if (typeof preset === "string" && ["compact", "normal", "wide"].includes(preset)) {
    const percentMap: Record<string, number> = { compact: 36, normal: 42, wide: 48 };
    const percent = percentMap[preset];
    const absolutePx = Math.round(690 * (percent / 100));
    return { mode: "custom", labelGuideOffsetPx: absolutePx - DEFAULT_PX };
  }

  return undefined;
}
