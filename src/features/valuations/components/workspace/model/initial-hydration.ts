import { CURRENT_PRINT_VERSION, printsWith } from "@/features/valuations/services/print-version";
import { visibilityListsOf } from "@/features/valuations/calculation/generated-visibility";
import {
  initialMeta,
  type ValuationMeta,
} from "@/features/valuations/services/valuation-constants";
import type {
  DatosImageResponse,
  DocumentHeaderImageResponse,
} from "@/lib/api-client";
import { valuationMetaFromDb } from "@/features/valuations/mappers/transform-valuation";
import type {
  AppSection,
  CaratulaFormData,
  ImageContent,
  TableContent,
} from "@/features/valuations/model";
import { createInitialSections } from "@/features/valuations/sections";
import { ensureTerrenoSections } from "@/features/valuations/sections/terreno";
import {
  COMPANY_HEADER_BLOCK_ID,
  ensureCompanyHeaderFields,
  readCompanyHeaderFields,
} from "@/features/valuations/services/caratula-company-header";
import { isBoundaryDistanceValueFormat } from "@/features/valuations/services/concept-value-format";
import { COVER_IMAGE_FOCUS_CENTER } from "@/features/valuations/services/cover-image-focus";
import { imageMetadataFromContent } from "@/features/valuations/metadata";
import { withLegacyCroquisMarker } from "@/features/maps/croquis-marker";
import { clientFactsOf } from "@/features/valuations/services/template-texts";
import { applyValuationFormulas } from "@/features/valuations/services/valuation-formulas";
import { initializeCaratulaState } from "@/features/valuations/components/workspace/valuation-caratula-state";
import type { ValuationDetail } from "@/features/valuations/repositories/valuation.repository";
import { resequenceSections } from "./section-numbering";
import { withCaratulaFreeBlockOrder } from "@/features/valuations/services/caratula-blocks";

const emptyCaratula: CaratulaFormData = {
  tituloInmueble: "",
  numeroAvaluo: "",
  folio: "",
  direccionEmpresa: "",
  telefonoEmpresa: "",
  correoEmpresa: "",
  solicitante: "",
  propietario: "",
  objeto: "",
  proposito: "",
  firmas: [],
  valorTotal: "",
  valorConLetra: "",
  fechaAvaluo: "",
  mesesVigencia: null,
  fechaVigencia: "",
  camposEncabezado: [],
};

/** The people of a valuation by the names it has for them, who signs included: they never travel to a template or another valuation (personal-data.ts). */
export function personalNamesOf(valuation: Pick<ValuationDetail, "client" | "caratula">, sections: readonly AppSection[]): string[] {
  const names = [valuation.client, valuation.caratula?.solicitante, valuation.caratula?.propietario, ...(valuation.caratula?.firmas ?? []).map((signature) => signature.name)];
  return [...clientFactsOf({ names }, sections).names];
}

export function imageContentFromDocumentHeaderImage(image: DocumentHeaderImageResponse): ImageContent {
  return {
    id: image.id,
    title: image.filename,
    src: image.url ?? "",
    enabled: true,
  };
}

export function mergeDocumentHeaderImage(
  sections: AppSection[],
  image: DocumentHeaderImageResponse | null,
) {
  return ensureCompanyHeaderFields(sections).map((section) => {
    if (section.id !== "caratula") return section;
    return {
      ...section,
      blocks: section.blocks.map((block) =>
        block.id === COMPANY_HEADER_BLOCK_ID
          ? { ...block, images: image ? [imageContentFromDocumentHeaderImage(image)] : [] }
          : block,
      ),
    };
  });
}

/**
 * Give the Datos generales images their fresh URLs from the file service.
 *
 * An image is matched by ID wherever it is in the section: it may have been
 * moved since it was uploaded, and the file service only remembers the Block
 * (and Apartado) it was uploaded to. A stored image the section does not hold
 * anywhere (uploaded, not yet saved) is added to that Block or Apartado.
 */
export function mergeDatosImages(
  sections: AppSection[],
  storedImages: DatosImageResponse[],
) {
  // Placed anywhere in the document: one moved out of Datos with its subbloque (to the photo annex) is not added back to
  // the block it was uploaded to (video 9.12, 04:37: «estas las moví a otra sección… siguen apareciendo aquí»).
  const placedIds = new Set(
    sections.flatMap((section) => section.blocks.flatMap((block) => [
      ...block.images.map((image) => image.id),
      ...block.apartados.flatMap((subBlock) => subBlock.images.map((image) => image.id)),
    ])),
  );
  return sections.map((section) => {
    if (section.id !== "datos" && section.id !== "datosGenerales") return section;

    const storedById = new Map(storedImages.map((image) => [image.id, image]));
    const unplaced = storedImages.filter((image) => !placedIds.has(image.id));

    return {
      ...section,
      blocks: section.blocks.map((block) => ({
        ...block,
        images: mergeStoredImages(
          block.images,
          storedById,
          unplaced.filter((image) => image.blockId === block.id && !image.subBlockId),
        ),
        apartados: block.apartados.map((subBlock) => ({
          ...subBlock,
          images: mergeStoredImages(
            subBlock.images,
            storedById,
            unplaced.filter((image) => image.blockId === block.id && image.subBlockId === subBlock.id),
          ),
        })),
      })),
    };
  });
}

function mergeStoredImages(
  current: ImageContent[],
  storedById: Map<string, DatosImageResponse>,
  added: DatosImageResponse[],
): ImageContent[] {
  return [
    ...current.map((image) => {
      const storedImage = storedById.get(image.id);
      return storedImage ? { ...image, src: storedImage.url ?? "" } : image;
    }),
    ...added.map((image) => ({
      id: image.id,
      title: image.filename,
      src: image.url ?? "",
      enabled: true,
    })),
  ];
}

function parseJsonArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseJsonRows(value: string): string[][] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed)
      ? parsed.map((row) => (Array.isArray(row) ? row.map(String) : []))
      : [];
  } catch {
    return [];
  }
}

function parseJsonBoundaryDistanceFormats(value?: string): NonNullable<TableContent["boundaryDistanceFormats"]> {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.map((format) => {
      if (!format || typeof format !== "object" || Array.isArray(format)) return {};
      const value = format as { valueFormat?: unknown; customUnit?: unknown };
      return {
        ...(isBoundaryDistanceValueFormat(value.valueFormat) ? { valueFormat: value.valueFormat } : {}),
        ...(typeof value.customUnit === "string" ? { customUnit: value.customUnit } : {}),
      };
    });
  } catch {
    return [];
  }
}

type StoredTableDto = ValuationDetail["sections"][number]["blocks"][number]["tables"][number];

/** Stored tables load as the lossless TableV2; code templates load from the legacy string grid. */
function hydrateTable(table: StoredTableDto, enabled: boolean): TableContent {
  const boundaryDistanceFormats = parseJsonBoundaryDistanceFormats(table.boundaryDistanceFormats);
  const formats = boundaryDistanceFormats.length ? { boundaryDistanceFormats } : {};
  if (table.table) {
    return { ...table.table, ...formats, enabled } as unknown as TableContent;
  }
  return {
    id: table.id,
    title: table.title,
    columns: parseJsonArray(table.columns),
    columnKeys: parseJsonArray(table.columnKeys ?? "[]"),
    rows: parseJsonRows(table.rows),
    ...formats,
    enabled,
  };
}

function normalizeInitialSections(initialValuation: Pick<ValuationDetail, "sections">): AppSection[] {
  return initialValuation.sections.map((section) => ({
    id: section.id,
    label: section.label,
    title: section.title,
    sourceFile: `${section.title}.pdf`,
    enabled: section.enabled ?? true,
    required: section.required,
    startOnNewPage: section.startOnNewPage ?? false,
    flowSpacingBeforePx: section.flowSpacingBeforePx,
    thousandsSeparator: section.thousandsSeparator,
    ...(section.bindingMargin ? { bindingMargin: section.bindingMargin } : {}),
    ...(section.titleBars ? { titleBars: section.titleBars } : {}),
    ...(section.titleBand ? { titleBand: section.titleBand } : {}),
    // Left out, «Marco de las tablas» showed «Sin marco» after a reload and the next save wrote it away (QA, 16 Dec 2026).
    ...(section.tableFrame ? { tableFrame: section.tableFrame } : {}),
    ...(section.documentTitle ? { documentTitle: section.documentTitle } : {}),
    ...(section.palette ? { palette: section.palette } : {}),
    ...(section.typography ? { typography: section.typography } : {}),
    ...(section.pageNumbers ? { pageNumbers: section.pageNumbers } : {}),
    ...(section.freeBlockOrder ? { freeBlockOrder: true } : {}),
    ...(section.advertiserData ? { advertiserData: true } : {}),
    ...(section.aiToolsLegend ? { aiToolsLegend: true } : {}),
    ...(section.layoutVersion ? { layoutVersion: section.layoutVersion } : {}),
    ...(section.inheritedTexts ? { inheritedTexts: section.inheritedTexts } : {}),
    ...(section.documentRole ? { documentRole: section.documentRole } : {}),
    ...(section.annexTitle ? { annexTitle: section.annexTitle } : {}),
    ...(section.pageBreak ? { pageBreak: section.pageBreak } : {}),
    ...(section.excludedFromReport?.length ? { excludedFromReport: section.excludedFromReport } : {}),
    ...(section.captureHeaders ? { captureHeaders: section.captureHeaders } : {}),
    ...(section.workingNotes ? { workingNotes: section.workingNotes } : {}),
    ...(section.pendingBlocks ? { pendingBlocks: section.pendingBlocks } : {}),
    ...(section.custom ? { custom: true } : {}),
    ...(section.titleEdited ? { titleEdited: true } : {}),
    ...(section.removed ? { removed: true } : {}),
      blocks: section.blocks.map((block) => ({
      id: block.id,
      title: block.title,
      ...(block.titleHidden ? { titleHidden: true } : {}),
      ...(block.titleStyle ? { titleStyle: block.titleStyle } : {}),
      sectionLabel: block.label,
      enabled: block.enabled,
      required: block.required,
      startOnNewPage: block.startOnNewPage ?? false,
      ...(block.pageBreak ? { pageBreak: block.pageBreak } : {}),
      ...(block.pageOrientation ? { pageOrientation: block.pageOrientation } : {}),
      contentLayout: block.contentLayout,
      blockFlow: block.blockFlow,
      conceptPresentation: block.conceptPresentation,
      concepts: block.concepts,
      flowSpacingBeforePx: block.flowSpacingBeforePx,
      ...(block.headerFields ? { headerFields: block.headerFields } : {}),
      ...(block.headerData ? { headerData: block.headerData } : {}),
      ...(block.coverImageSize ? { coverImageSize: block.coverImageSize } : {}),
      ...(block.coverImageRemoved ? { coverImageRemoved: block.coverImageRemoved } : {}),
      ...(block.coverImageCaptions ? { coverImageCaptions: block.coverImageCaptions } : {}),
      ...(block.photoGrid ? { photoGrid: block.photoGrid } : {}),
      ...(block.photosArranged ? { photosArranged: true } : {}),
      ...(block.awaitingCalculation ? { awaitingCalculation: true } : {}),
      ...(block.valueChart ? { valueChart: true } : {}),
      ...(block.valueTitle ? { valueTitle: block.valueTitle } : {}),
      ...visibilityListsOf(block),
      ...(block.ownTitles ? { ownTitles: block.ownTitles } : {}),
      apartados: block.subBlocks.map((subBlock) => ({
        id: subBlock.id,
        title: subBlock.title,
        ...(subBlock.titleHidden ? { titleHidden: true } : {}),
        ...(subBlock.valueChart ? { valueChart: true } : {}),
        ...(subBlock.valueChartStyle ? { valueChartStyle: subBlock.valueChartStyle } : {}),
        ...(subBlock.valueChartWidth ? { valueChartWidth: subBlock.valueChartWidth } : {}),
        enabled: subBlock.enabled !== false,
        startOnNewPage: subBlock.startOnNewPage ?? false,
        ...(subBlock.pageBreak ? { pageBreak: subBlock.pageBreak } : {}),
        contentLayout: subBlock.contentLayout,
        conceptPresentation: subBlock.conceptPresentation,
        concepts: subBlock.concepts,
        flowSpacingBeforePx: subBlock.flowSpacingBeforePx,
        tables: subBlock.tables.map((table) => hydrateTable(table, table.enabled)),
        images: subBlock.images.map((image) => withLegacyCroquisMarker({
          id: image.id,
          title: image.title,
          src: image.url,
          ...imageMetadataFromContent({ ...image, enabled: true }),
        })),
      })),
      tables: block.tables.map((table) => hydrateTable(table, table.enabled)),
      images: block.images.map((image) => withLegacyCroquisMarker({
        id: image.id,
        title: image.title,
        src: image.url,
        ...imageMetadataFromContent(image),
      })),
    })),
  }));
}

export function caratulaFromValuation(
  initialValuation: ValuationDetail | null | undefined,
  meta: ValuationMeta,
  sections: AppSection[],
): CaratulaFormData {
  return {
    ...emptyCaratula,
    ...readCompanyHeaderFields(sections),
    numeroAvaluo: initialValuation?.caratula?.numeroAvaluo || meta.folio,
    folio: initialValuation?.caratula?.folio || meta.folio,
    solicitante: initialValuation?.caratula?.solicitante || meta.client,
    propietario: initialValuation?.caratula?.propietario || meta.client,
    ...initializeCaratulaState(initialValuation?.caratula),
    proposito: initialValuation?.caratula?.proposito || meta.valuationKind,
    firmas: initialValuation?.caratula?.firmas ?? [],
    valorTotal: initialValuation?.caratula?.valorTotal || "",
    valorConLetra: initialValuation?.caratula?.valorConLetra || "",
    fechaAvaluo: initialValuation?.caratula?.fechaAvaluo || "",
    mesesVigencia: initialValuation?.caratula?.mesesVigencia ?? null,
    fechaVigencia: initialValuation?.caratula?.fechaVigencia || "",
    enfoqueImagenPrincipal: initialValuation?.caratula?.enfoqueImagenPrincipal ?? COVER_IMAGE_FOCUS_CENTER,
  };
}

/** Meta the editor starts from: the stored valuation, or the defaults for a draft. */
export function initialMetaFor(initialValuation: ValuationDetail | null | undefined): ValuationMeta {
  return initialValuation ? valuationMetaFromDb(initialValuation) : initialMeta;
}

function withoutTableFrame(section: AppSection): AppSection {
  if (!section.tableFrame) return section;
  const { tableFrame: _dropped, ...rest } = section;
  return rest;
}

/**
 * Sections the editor and the dictamen start from: the stored valuation, or the
 * code templates for a draft, with their formulas computed.
 */
export function initialSectionsFor(initialValuation: (Pick<ValuationDetail, "sections"> & Partial<Pick<ValuationDetail, "printVersion">>) | null | undefined): AppSection[] {
  // A dictamen concluded before print rule 14 never read its «Marco de las tablas»: it keeps printing without it.
  const tableFrameRead = printsWith(initialValuation?.printVersion ?? CURRENT_PRINT_VERSION, 16);
  return initialSectionsFromDocument(
    initialValuation
      ? normalizeInitialSections(initialValuation).map((section) => withCaratulaFreeBlockOrder(tableFrameRead ? section : withoutTableFrame(section)))
      : createInitialSections(),
    // A dictamen concluded before print rule 3 keeps the zero of a formula of empty cells; before rule 7, bare numbers without units.
    {
      blankAsEmpty: printsWith(initialValuation?.printVersion ?? CURRENT_PRINT_VERSION, 3),
      units: printsWith(initialValuation?.printVersion ?? CURRENT_PRINT_VERSION, 7),
      emptyAnnexesOut: printsWith(initialValuation?.printVersion ?? CURRENT_PRINT_VERSION, 14),
    },
  );
}

/**
 * The editor's sections from a document kept as sections (a template of the
 * firm, edited in «Editar plantilla»), normalized as a valuation's are.
 */
export function initialSectionsFromDocument(sections: AppSection[], options: { blankAsEmpty?: boolean; units?: boolean; emptyAnnexesOut?: boolean } = {}): AppSection[] {
  const { emptyAnnexesOut, ...formulaOptions } = options;
  return applyValuationFormulas(ensureCompanyHeaderFields(ensureTerrenoSections(resequenceSections(sections, { emptyAnnexesOut }))), formulaOptions);
}
