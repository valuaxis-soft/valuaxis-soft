import type { CoverImageFocus, CoverImageSize } from "./services/cover-image-focus";
import type { ValuationSignature } from "./services/valuation-signatures";
import type { PageBreakMode, PageOrientation, SectionDocumentRole, SectionPageBreak } from "./services/document-structure";
import type { ReportApproach } from "./services/report-approaches";
import type { SectionCaptureHeaders } from "./services/capture-headers";

/** Lowercase key of devpware_tipos_operaciones ("venta", "renta", "otra"…): see services/property-kinds.ts. */
export type ValuationKind = string;
/** Lowercase key of devpware_tipos_inmuebles ("casa_habitacion", "terreno", "otro"…): see services/property-kinds.ts. */
export type PropertyKind = string;

/** Apartado document presentation mode. */
export type ApartadoPresentationMode = "normal" | "technical-list";

export type ValuationMeta = {
  folio: string;
  client: string;
  postalCode: string;
  location: string;
  valuationKind: ValuationKind;
  propertyKind: PropertyKind;
  /** The name of a kind of the appraiser's own, when the kind is "otro"/"otra". */
  propertyKindOther?: string;
  valuationKindOther?: string;
  /** «Clase de avalúo» and «¿Qué se está valuando?» (services/appraisal-subject.ts); a valuation of before reads them from its kind. */
  appraisalClass?: "INMUEBLE" | "MAQUINARIA" | "AGROPECUARIO";
  essence?: string;
  /** «Tipo de avalúo» (Comercial, Hipotecario…) by its lowercase key, and the name of its «Otro». */
  appraisalKind?: string;
  appraisalKindOther?: string;
};

export type CaratulaFormData = {
  tituloInmueble: string;
  numeroAvaluo: string;
  folio: string;
  direccionEmpresa: string;
  telefonoEmpresa: string;
  correoEmpresa: string;
  solicitante: string;
  propietario: string;
  objeto: string;
  proposito: string;
  /** Everyone who signs the dictamen, in printing order. */
  firmas: ValuationSignature[];
  valorTotal: string;
  valorConLetra: string;
  fechaAvaluo: string;
  /** Whole months the valuation is valid for, 1 to 12; null until the appraiser chooses. */
  mesesVigencia: number | null;
  /** Validity date of a valuation saved before the validity was captured in months. */
  fechaVigencia: string;
  /** The part of the principal cover image kept in view inside the cover box; centered when absent. */
  enfoqueImagenPrincipal?: CoverImageFocus;
  /** How big the principal image shows in the cover box; absent, it fills the box (kept with the company header block). */
  tamanoImagenPrincipal?: CoverImageSize;
  /** Up to three short label/value pairs of the appraiser's choice (RFC, cédula, sitio web…) printed in the page header. */
  camposEncabezado?: HeaderExtraField[];
  /** Which of the firm's data the header prints, and the name and RFC written here (services/document-header-data.ts). */
  datosEncabezado?: HeaderDataSettings;
};

/** A datum of the firm the page header prints. */
export type HeaderDatumKey = "nombre" | "rfc" | "direccion" | "telefono" | "correo";

/**
 * The firm's data in this valuation's header (video 10.1): the ones hidden,
 * the ones written here (they no longer follow «Datos del despacho», empty
 * too) and the name and RFC written here. Absent: every datum prints and
 * follows the firm unless something was written in it.
 */
export type HeaderDataSettings = {
  hidden?: HeaderDatumKey[];
  own?: HeaderDatumKey[];
  nombre?: string;
  rfc?: string;
};

/** A short datum the appraiser adds to the document header. */
export type HeaderExtraField = { label: string; value: string };

/**
 * The firm's letterhead (Datos del despacho). The document header shows it
 * wherever the valuation's own carátula leaves a field empty.
 */
export type Letterhead = {
  name: string;
  legalName: string | null;
  rfc: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  logoUrl: string | null;
};

/**
 * "paragraph": a free text with no label, printed edge to edge.
 * "list": one of the options the appraiser wrote for the concept (`options`).
 */
export type ConceptType = "text" | "date" | "phone" | "email" | "number" | "currency" | "measurement" | "longText" | "url" | "paragraph" | "list";
/** What "+ Concepto" offers: a type, or a text with a unit already chosen ("percent": a number in %). */
/** "formula": a formula shown, never calculated: a paragraph with `formulaDisplay`. */
export type ConceptCreationKind = ConceptType | "percent" | "formula";
export type ConceptValueFormat =
  | "plain"
  | "mxn"
  /** Pesos with the legal tender mark the dictamen prints: "$2,200,000.00 M.N.". */
  | "mxn-mn"
  /** A unit value in pesos per square meter, "$700.00/m²", and per hectare, "$7,000,000.00/ha" (1 ha = 10,000 m²). */
  | "mxn-m2"
  | "mxn-ha"
  | "m"
  | "m2"
  | "m3"
  | "km"
  | "km2"
  | "cm"
  | "mm"
  | "ha"
  /** Hectares as the agrarian surveys write them, hectares-áreas-centiáreas: 3,857.50 m² is "00-38-57.50 ha". */
  | "ha-a-ca"
  | "in"
  | "ft"
  | "percent"
  | "kg"
  | "g"
  | "l"
  /** The amount in words, as the firm's Excel writes it (CIFRAENLETRAS): «(OCHO MILLONES … PESOS 00/100 M.N.)». */
  | "words"
  | "custom";

export type ConceptDateFormat = "short" | "long" | "normal";

/**
 * «Formato de celda» of a concept (video 9.7, 08:51: «como un formato de
 * celda»): its own, never its neighbour's in the row (video 9.7, 06:20).
 * "shaded": a soft background; "boxed": white with a frame; "shaded-boxed":
 * a soft background with a frame; "color": the document's strong color.
 */
export type ConceptCellStyle = "shaded" | "boxed" | "shaded-boxed" | "color";
/** Where the text of a concept goes inside its own space, not the page's (video 9.8, 05:40). */
export type ConceptAlign = "left" | "center" | "right" | "justify";

export type Concept = {
  id: string;
  label: string;
  value: string;
  type?: ConceptType;
  labelKey?: string;
  valueKey?: string;
  enabled?: boolean;
  layoutSpan?: "full" | "half";
  rowId?: string;
  spacingBefore?: number;
  spacingAfter?: number;
  /** «Formato de celda»; absent, as its row prints (`ContentLayoutRowV2.tagStyle`) or free. */
  cellStyle?: ConceptCellStyle;
  /** The cell's background as wide as its text; absent, as wide as its column (video 9.7, 05:45). */
  cellFit?: "content";
  /** «Alineación»; absent, the title and the value at the guide, as always. */
  align?: ConceptAlign;
  valueFormat?: ConceptValueFormat;
  sourceUnit?: ConceptValueFormat;
  customUnit?: string;
  dateFormat?: ConceptDateFormat;
  /** Only for a "list" concept: the options to choose the value from, in order. */
  options?: string[];
  /**
   * The value is computed from other concepts and table cells; `value` holds
   * the last result, written as the concept's format reads it.
   */
  formula?: import("./services/table").TableFormula;
  /**
   * Only in a block the calculation writes: the label the calculation gave
   * the concept, when the appraiser printed it under a name of their own
   * (`label`). The calculation writing the block again keeps their name.
   */
  generatedLabel?: string;
  /**
   * Only in a concept the conclusion fills (valor concluido, cifra en letras,
   * resumen de valores, the carátula's value): the appraiser wrote it by hand
   * or unlinked it, and the calculation leaves it until he links it again.
   */
  calculationUnlinked?: boolean;
  /**
   * Only in a concept the calculation fills: what it writes there
   * ("conclusion:value", "conclusion:words"…). The concept is found by it, so
   * the appraiser may rename it and it still receives the value.
   */
  calculationKey?: string;
  /**
   * Only in the concept of the concluded value while it prints under the name
   * of its row of the resumen («El valor concluido lleva el nombre de la fila
   * del resumen»): the name the appraiser gave it, which it takes back when
   * the option is turned off.
   */
  ownLabel?: string;
  /** A date of the body linked to the header's (video 7.3): it follows the valuation date or the validity. */
  headerDate?: "valuation" | "validity";
  /**
   * Only in the carátula's company header block: a line of the appraiser's
   * own of «Dictamen valuatorio», printed centred under the location (video
   * 9.1). What else that block holds (the firm's data) is not printed there.
   */
  coverLine?: boolean;
  /**
   * The concept shows a formula, set as in a book (services/formula-notation.ts):
   * its value is the formula as written and its type a paragraph, so code
   * that does not know it prints the line. It never calculates.
   */
  formulaDisplay?: import("./services/formula-notation").FormulaDisplay;
};

export type TableContent = {
  id: string;
  title: string;
  columns: string[];
  columnKeys?: string[];
  rows: string[][];
  boundaryDistanceFormats?: Array<{
    valueFormat?: ConceptValueFormat;
    customUnit?: string;
  }>;
  enabled?: boolean;
  /** When present and === 2, columns/rows are in V2 canonical shape.
   *  Absent or undefined = legacy shape (string[] / string[][]). */
  version?: number;
  /** Optional structural schema — absent = free table */
  schema?: unknown;
};

export type ImageCaptionPosition = "top" | "bottom";
export type ImageCaptionAlign = "left" | "center" | "right";

/** One caption line of an image, printed above or below it. */
export type ImageCaption = {
  id: string;
  text: string;
  position: ImageCaptionPosition;
  align: ImageCaptionAlign;
};

/** Clockwise quarter turns the appraiser gave the image ("Girar"). */
export type ImageRotation = 0 | 90 | 180 | 270;

export type ImageContent = {
  id: string;
  title: string;
  src: string;
  enabled?: boolean;
  layoutWidth?: ImageLayoutWidth;
  layoutWidthPercent?: number;
  terrainSlot?: "macro" | "micro";
  /** Optional visible document caption associated with this image. */
  captionText?: string;
  /** Whether to render the caption. Absent or false = no caption rendered. */
  captionEnabled?: boolean;
  /** Caption position relative to the image. Default when absent: "bottom". */
  captionPosition?: ImageCaptionPosition;
  /** Caption horizontal alignment. Default when absent: "center". */
  captionAlign?: ImageCaptionAlign;
  /**
   * The caption lines, in order. When present they replace the single caption
   * above, whose fields keep a copy of the first line.
   */
  captions?: ImageCaption[];
  /** Turned clockwise in the document. Absent: as the file shows it. */
  rotation?: ImageRotation;
  /** Its place and zoom inside its frame, as the cover image's. Absent: whole and centered. */
  framing?: import("./services/image-framing").ImageFraming;
  /** A croquis of the maps: its kind, frame and street names (`src/features/maps/croquis-marker.ts`). Absent: an ordinary image. */
  croquis?: import("@/features/maps/croquis-marker").CroquisImageMarker;
};

export type ImageLayoutWidth = "normal" | "wide" | "full";

export type PrincipalCoverImage = {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string | null;
  warning?: string;
};

export type ContentLayoutItemType = "concept" | "image" | "table";

/* ------------------------------------------------------------------ */
/*  Content Layout (version 2) — Row/Column semantic layout            */
/* ------------------------------------------------------------------ */

/** Lightweight reference to a content item by type and ID. */
export type ContentLayoutItemRef = {
  type: ContentLayoutItemType;
  id: string;
};

/** A column within a row, containing one or more content item refs. */
export type ContentLayoutColumnV2 = {
  id: string;
  items: ContentLayoutItemRef[];
  /** Optional per-cell presentation override for concept alignment. */
  conceptPresentation?: import("./services/concept-presentation").ConceptPresentation;
};

/**
 * Concepts side by side printed as data labels: each box as wide as its
 * content, with room between them, on a white or a shaded background.
 */
export type ContentRowTagStyle = "white" | "shaded";

/** A row containing 1–3 columns. */
export type ContentLayoutRowV2 = {
  id: string;
  columns: ContentLayoutColumnV2[];
  /** Concepts of the row printed as data labels; absent, as columns of equal width. */
  tagStyle?: ContentRowTagStyle;
};

/** Semantic content layout — explicit row/column structure. */
export type ContentLayout = {
  version: 2;
  rows: ContentLayoutRowV2[];
};

/* ------------------------------------------------------------------ */
/*  BlockFlow V2 — structural-row composition layer inside Block       */
/* ------------------------------------------------------------------ */

/** Reference to a ContentLayoutV2 row within a structural row. */
export type BlockFlowContentRowRef = {
  type: "content-row";
  rowId: string;
};

/** Reference to an Apartado/SubBlock within a structural row. */
export type BlockFlowApartadoRef = {
  type: "apartado";
  apartadoId: string;
  /**
   * Goes under the subbloque before it, on the same side of the row (video
   * 9.7, 16:53): a long subbloque on one side and two or three short ones
   * stacked on the other. Absent: it starts a side of its own.
   */
  stacked?: true;
};

/** A single cell item inside a V2 structural row. */
export type BlockFlowCellItem = BlockFlowContentRowRef | BlockFlowApartadoRef;

/**
 * A structural row in BlockFlow V2.
 *
 * Valid compositions:
 *  - CONTENT ROW: exactly 1 content-row ref
 *  - APARTADO ROW: 1 or 2 sides of apartado refs, each side a stack of up
 *    to 3 (`stacked` refs go under the one before them)
 *
 * Mixed content-row + apartado is NOT valid in this phase.
 */
export type BlockFlowStructuralRow = {
  id: string;
  items: BlockFlowCellItem[];
};

export type BlockFlowV2 = {
  version: 2;
  rows: BlockFlowStructuralRow[];
};

export type Apartado = {
  id: string;
  title: string;
  /** «Imprimir título: no»: the title stays in the editor and the dictamen prints none (video 7.1). */
  titleHidden?: boolean;
  enabled: boolean;
  startOnNewPage?: boolean;
  /** Where it starts on the printed pages; absent, as `startOnNewPage` says. */
  pageBreak?: PageBreakMode;
  concepts: Concept[];
  tables: TableContent[];
  images: ImageContent[];
  contentLayout?: ContentLayout;
  conceptPresentation?: import("./services/concept-presentation").ConceptPresentation;
  presentationMode?: ApartadoPresentationMode;
  flowSpacingBeforePx?: number;
  /**
   * The conclusion's subbloque of the chart of the values (video 8.15, 3:10:
   * «la grafiquita, con alguna personalización, estilo»): it prints the chart
   * of the resumen de valores, moved, hidden and titled as any subbloque.
   */
  valueChart?: boolean;
  /** Its style; absent, vertical bars. */
  valueChartStyle?: ValueChartStyle;
  /** Its size, in % of the width it has (video 8.16, 10:25); absent, the usual one. */
  valueChartWidth?: number;
};

/** The sizes a chart of the values takes; beside the values it never takes more than half the page. */
export const VALUE_CHART_WIDTH = { min: 28, max: 100, beside: 42, besideMax: 50, alone: 56 } as const;

/** How the chart of the values is drawn: vertical bars, bars in relief or horizontal bars. */
export type ValueChartStyle = "bars" | "bars-3d" | "horizontal" | "pie";

/** By block or subbloque of a calculation: the title the appraiser gave it and the one the calculation gives. */
export type OwnTitles = Record<string, { title: string; original: string }>;

export type Block = {
  id: string;
  title: string;
  /** «Imprimir título: no»: the title stays in the editor and the dictamen prints none, nor its number (video 7.1). */
  titleHidden?: boolean;
  /** «Estilo del título»: as a subbloque's, in a bar or on white in a frame; absent («Automático»), as the document's. */
  titleStyle?: import("./services/block-title").BlockTitleStyle;
  sectionLabel: string;
  enabled: boolean;
  required: boolean;
  startOnNewPage?: boolean;
  /** Where it starts on the printed pages; absent, as `startOnNewPage` says. */
  pageBreak?: PageBreakMode;
  /** Its pages lying on their side ("landscape"), for wide tables; absent, upright. */
  pageOrientation?: PageOrientation;
  /**
   * The block belongs to an annex: its apartados carry no number. Set by the
   * numbering of the sections on every change, never saved.
   */
  annex?: boolean;
  concepts: Concept[];
  apartados: Apartado[];
  tables: TableContent[];
  images: ImageContent[];
  contentLayout?: ContentLayout;
  blockFlow?: BlockFlowV2;
  conceptPresentation?: import("./services/concept-presentation").ConceptPresentation;
  flowSpacingBeforePx?: number;
  /** Only the carátula's company header block: the extra header data, kept in its configuration. */
  headerFields?: HeaderExtraField[];
  /** Only the carátula's company header block: the firm's data it prints, hidden or written here. */
  headerData?: HeaderDataSettings;
  /** Only the block of the concluded value: it prints the chart of the values (V7.1-26, off unless chosen). */
  valueChart?: boolean;
  /**
   * Only the carátula's company header block: the title
   * of its box written by hand («VALOR COMERCIAL DE LA RETROEXCAVADORA»);
   * absent, the one of the kind of property (26 Nov 2026).
   */
  valueTitle?: string;
  /** Only the carátula's company header block: the size of the principal cover image. */
  coverImageSize?: CoverImageSize;
  /** Only the carátula's company header block: the stored file of the principal image the appraiser took out of it (cover-lines.ts). */
  coverImageRemoved?: string;
  /** Only the carátula's company header block: the captions of the principal image. */
  coverImageCaptions?: ImageCaption[];
  /**
   * Only a block the calculation writes: the ids of its subbloques the
   * appraiser deleted (video 8.14, 01:47: «ocultar sí, pero eliminar no»).
   * The calculation does not write them again; «Deshacer» brings them back.
   */
  removedApartados?: string[];
  /** Only a block the calculation writes: the ids of its subbloques and tables hidden in the dictamen, and of its tables deleted (generated-visibility.ts). */
  hiddenApartados?: string[];
  hiddenTables?: string[];
  removedTables?: string[];
  /** Only a block the calculation writes: its title and its subbloques' written by the appraiser, with the calculation's (generated-titles.ts). */
  ownTitles?: OwnTitles;
  /** Video 8.14: a block of photographs (the comparables' fichas): how many a row and the size of each, in % of its cell. */
  photoGrid?: PhotoGridSettings;
  /**
   * Only a block of the subject's photographs (video of 15 Dec 2026): its
   * rows are the ones the editor shows, and the dictamen prints them as
   * they are, a photo alone in its row alone. Absent, the photos were never
   * laid out in the editor and print two a row (photo-layout.ts,
   * `arrangedPhotoBlock`).
   */
  photosArranged?: boolean;
  /**
   * Only a block the calculation writes, taken into the document by the
   * appraiser before its calculation's first result (moved, or something of
   * his added to it): it is edited as any block and prints nothing until the
   * calculation writes it, which keeps what he set (QA of videos 9.2 and 9.3).
   */
  awaitingCalculation?: boolean;
};

/**
 * The photos a row (1, 2 or 3) and the size of each (in % of its cell,
 * 50–100) of a block of photographs; for the fichas of comparables, how
 * their photos sit in their frames too (`fit`: fill it, the default, or show
 * the whole photo), as any image offers (video 9.6, 19:01).
 */
export type PhotoGridSettings = { perRow: 1 | 2 | 3; size: number; fit?: "cover" | "contain" };

export const PHOTO_GRID_SIZES = { min: 50, max: 100 } as const;

/** The settings as stored, or undefined when they are not valid. */
export function readPhotoGrid(value: unknown): PhotoGridSettings | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { perRow, size } = value as Record<string, unknown>;
  if (perRow !== 1 && perRow !== 2 && perRow !== 3) return undefined;
  const width = typeof size === "number" && Number.isFinite(size) ? Math.min(PHOTO_GRID_SIZES.max, Math.max(PHOTO_GRID_SIZES.min, Math.round(size))) : 100;
  const { fit } = value as Record<string, unknown>;
  return { perRow, size: width, ...(fit === "cover" || fit === "contain" ? { fit } : {}) };
}

export type AppSection = {
  id: string;
  label: string;
  title: string;
  sourceFile: string;
  enabled: boolean;
  required: boolean;
  startOnNewPage?: boolean;
  flowSpacingBeforePx?: number;
  /**
   * Whether the numbers of the whole document are written with the thousands
   * separator ("40,000" or "40000"). Kept on the carátula section only; absent
   * means with it, as documents saved before the choice existed print.
   */
  thousandsSeparator?: boolean;
  /** The left margin of every page, for binding. Carátula section only; absent means "normal". */
  bindingMargin?: "normal" | "wide";
  /** The title bars of the blocks, blue or outlined. Carátula section only; absent means "filled". */
  titleBars?: "filled" | "outline";
  /** The document's title band under the page header, blue or white with a line. Carátula section only; absent means "filled". */
  titleBand?: "filled" | "outline";
  /** «Marco de las tablas» of the whole document (video 9.10). Carátula section only; absent means none. */
  tableFrame?: "none" | "thin" | "medium" | "thick";
  /** The numbers on the foot of the pages (page-numbering.ts). Carátula section only; absent, the default of its print rules. */
  pageNumbers?: import("./services/page-numbering").PageNumbering;
  /**
   * The name of the document, in the band under the header of every page.
   * Carátula section only; absent, the one of the kind of property
   * («DICTAMEN VALUATORIO»).
   */
  documentTitle?: string;
  /**
   * The colours of the dictamen: a strong one for titles and bars and a pastel
   * one for its tables ("#RRGGBB"). Carátula section only; absent means the
   * blues the document always printed.
   */
  palette?: { strong: string; pastel: string };
  /** The letter of the dictamen and its size (services/document-typography.ts). Carátula section only; absent, the format's. */
  typography?: import("./services/document-typography").DocumentTypography;
  /**
   * Carátula section only: its blocks print in the editor's order. Absent on a
   * carátula saved before they moved freely; reading it puts them in the order
   * it printed then (withCaratulaFreeBlockOrder).
   */
  freeBlockOrder?: boolean;
  /**
   * Carátula section only: the dictamen and the memoria de cálculo print the
   * advertisers' name and phone (matrix 1.5 bis). Absent means they do not:
   * they are seen only by who edits the valuation.
   */
  advertiserData?: boolean;
  /** Carátula section only: the report prints the legend of software and AI tools (matrix 1.7). Absent means it does not. */
  aiToolsLegend?: boolean;
  /**
   * Carátula section only: the version of the format the document was last
   * brought up to (`LAYOUT_VERSION`, services/layout-refresh.ts). Absent on a
   * document never refreshed.
   */
  layoutVersion?: number;
  /**
   * Carátula section only: the texts this valuation took from a template
   * saved before the appraiser chose them («section/concept» → a mark of the
   * text), still to be reviewed (services/template-texts.ts).
   */
  inheritedTexts?: Record<string, string>;
  /** Chapter or annex, as the appraiser chose; absent, an annex when it comes after the conclusion. */
  documentRole?: SectionDocumentRole;
  /** The label an annex prints instead of "ANEXO n", when the appraiser wrote one. */
  annexTitle?: string;
  /** Where the section starts on the printed pages; absent, on a new page. */
  pageBreak?: SectionPageBreak;
  /** The approaches of this section left out of the dictamen ("Agregar al informe valuatorio" off). */
  excludedFromReport?: ReportApproach[];
  /** The headers of the capture tables of its calculation panel (Costos, Ingresos) as the appraiser named and grouped them. */
  captureHeaders?: SectionCaptureHeaders;
  /** «Apuntes»: images the appraiser keeps with the section (video 9.16, 16:14), never printed in the dictamen. */
  workingNotes?: import("./services/working-notes").WorkingNote[];
  /** What the appraiser set on the blocks its calculation has not written yet (titles, what he hid), by id; taken when it does. */
  pendingBlocks?: import("./calculation/generated-visibility").PendingBlocks;
  /** Added by the appraiser; not in the section registry. */
  custom?: boolean;
  /** The appraiser renamed the tab: the stored title wins over the registry label. */
  titleEdited?: boolean;
  /**
   * A registry section the appraiser deleted. It stays in the document, hidden
   * (`enabled: false`) and out of the tab strip, so its calculations keep a
   * place to write to and it can be restored. A section he added is removed
   * from the array instead.
   */
  removed?: boolean;
  blocks: Block[];
};
