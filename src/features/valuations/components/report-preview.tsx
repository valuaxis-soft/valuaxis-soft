import { ChevronLeft, ChevronRight, FileImage } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PreviewViewer } from "./preview-viewer";
import { sectionInView } from "./workspace/model/preview-navigation";
import type {
  AppSection,
  Block,
  CaratulaFormData,
  ImageContent,
  Letterhead,
  PrincipalCoverImage,
  Apartado,
  ValuationMeta,
} from "../model";
import { COMPANY_HEADER_BLOCK_ID } from "@/features/valuations/services/caratula-company-header";
import {
  caratulaBlockPrinting,
  getCaratulaBlockKind,
  primaryCaratulaConclusionId,
} from "@/features/valuations/services/caratula-blocks";
import { getCanonicalSectionKey } from "@/features/valuations/sections/section-registry";
import { DocumentThemeProvider, useDocumentTheme } from "@/features/valuations/components/document-theme";
import { DatosPreview, datosFlowItems } from "./datos-generales-preview";
import { TerrenoPreview, terrenoFlowItems } from "./terreno-preview";
import { isTerrenoSection } from "@/features/valuations/sections/terreno";
import { ConstruccionPreview, construccionFlowItemsInFlow, isConstruccionSection } from "./construccion-preview";
import { usePrintVersion } from "./print-version-context";
import { CURRENT_PRINT_VERSION, printsWith } from "@/features/valuations/services/print-version";
import { isJointSignature, signatureSignerOf } from "@/features/valuations/services/document-signers";
import { withSignatureIds } from "@/features/valuations/services/valuation-signatures";
import { DocumentSignaturesProvider } from "./document-signatures-context";
import { documentBlockFlowItems, inPhotoGrid, inTableHalves, type ApartadoHead } from "./document-block-renderer";
import { DocumentPreviewHeader } from "./document-preview-header";
import {
  AutoPaginatedDocumentFlow,
  computeDocumentLayoutKey,
  DocumentPageFooterProvider,
  PAGE_NUMBER_KIND_ATTRIBUTE,
  useDocumentPageNumbers,
  usePageNumberOffset,
  type DocumentFlowItem,
} from "./document-preview-page";
import { pageNumberKind, resolvePageNumbering } from "@/features/valuations/services/page-numbering";
import {
  AiToolsLegend,
  CaratulaCoverModule,
  CaratulaAssumptionsModule,
  CaratulaBlockHeading,
  CaratulaConclusionModule,
  CaratulaSignaturesModule,
} from "./caratula-preview-modules";
import { conclusionBlockFlowItems } from "./conclusion-preview-modules";
import { useDocumentPaletteStyle, usePagePresentation } from "./page-presentation-context";
import { UnaccreditedNotice, useUnaccreditedNotice } from "@/features/accreditation/components/unaccredited-notice";
import { NOTICE_SECTION_KEYS } from "@/features/accreditation/accreditation-notice";
import { titlePrints } from "@/features/valuations/services/block-title";
import { textScaleOf } from "@/features/valuations/services/document-typography";
import { isPhotoBlock, photoGridBlock, photoGridColumns } from "@/features/valuations/services/photo-layout";

/** The root of a document: always light, with the colours of its palette as CSS variables. */
function DocumentRoot({ children }: { children: ReactNode }) {
  return <div className="light" style={useDocumentPaletteStyle()}>{children}</div>;
}

const PRE_MARKET_LAYOUT_SECTION_KEYS = new Set([
  "CARATULA",
  "DATOS_GENERALES",
  "TERRENO",
  "CONSTRUCCION",
  "CONSIDERACIONES",
  "COSTOS",
]);

type SectionDocumentProps = {
  caratula: CaratulaFormData;
  letterhead: Letterhead;
  meta: ValuationMeta;
  section: AppSection;
  principalCoverImage: PrincipalCoverImage | null;
  documentHeaderImage?: ImageContent | null;
};

/** Browsing the preview to the previous or next section, without changing the editor's active one. */
export type PreviewSectionNavigation = {
  /** Name of the section shown, as the tab reads it. */
  label: string;
  position: { index: number; total: number };
  canPrevious: boolean;
  canNext: boolean;
  /** The sections that share its pages, by id, so scrolling over them names the one in view (video 9.1, 8:13). */
  shared?: Record<string, PreviewSectionPlace>;
  /** `from`: the section in view, when it is not the one shown. */
  onPrevious: (from?: string) => void;
  onNext: (from?: string) => void;
};

/** A section among the ones the preview browses. */
export type PreviewSectionPlace = { label: string; index: number };

export function ReportPreview({
  navigation,
  group,
  ...props
}: SectionDocumentProps & {
  navigation?: PreviewSectionNavigation;
  /**
   * The sections printed on the same pages as this one («Continuar donde
   * terminó la sección anterior»), this one among them: the preview lays them
   * out together, as the dictamen does. Absent or alone: only this section.
   */
  group?: AppSection[];
}) {
  const isCaratula = props.section.id === "caratula";
  const sharedWith = group && group.length > 1 ? group.filter((section) => section.id !== props.section.id) : [];
  const unaccreditedNotice = useUnaccreditedNotice();
  const printVersion = usePrintVersion();
  // A section printed after another on the same pages opens where it starts, not on the group's first page (video 7.1, 2:46).
  const startItemId = sharedWith.length && group && group[0]?.id !== props.section.id
    ? sectionFlowItems(props.section, unaccreditedNotice, undefined, printVersion)[0]?.id ?? null
    : null;
  const documentRef = useRef<HTMLDivElement>(null);
  useScrollToSectionStart(documentRef, startItemId, props.section.id);
  const starts = sharedWith.length && group
    ? group.map((section) => ({ sectionId: section.id, itemId: sectionFlowItems(section, unaccreditedNotice, undefined, printVersion)[0]?.id ?? null }))
    : [];
  const { inView, showStart } = useSectionInView(documentRef, starts, props.section.id);
  const place = navigation?.shared?.[inView];
  const label = place?.label ?? navigation?.label;
  const index = place?.index ?? navigation?.position.index ?? 1;
  const total = navigation?.position.total ?? 1;
  const canPrevious = place ? index > 1 : navigation?.canPrevious;
  const canNext = place ? index < total : navigation?.canNext;
  const browse = (direction: -1 | 1) => {
    const shownPlace = navigation?.shared?.[props.section.id];
    // Back to the section shown, whose pages are already here: only its place.
    if (place && shownPlace && index + direction === shownPlace.index) showStart(props.section.id);
    else (direction === 1 ? navigation?.onNext : navigation?.onPrevious)?.(place ? inView : undefined);
  };

  // A section that prints nothing yet has no page: it says so instead of a blank viewer that reads as still loading (video 9.3, 27:00).
  const printsNothing = !isCaratula && !isDatosSection(props.section) && !sharedWith.length && sectionFlowItems(props.section, unaccreditedNotice, undefined, printVersion).length === 0;
  // The feet of the pages as they print, in the format the document chose, numbered as in the dictamen once the rest is laid out.
  const { pageNumbers } = usePagePresentation();
  useDocumentPageNumbers(documentRef, resolvePageNumbering(pageNumbers, printVersion), `${props.section.id}:${printsNothing}`, usePageNumberOffset());

  return (
    <Card className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg">
      <CardHeader className="shrink-0 border-b">
        <CardTitle className="flex items-center gap-2">
          <FileImage />
          Vista previa de la sección
        </CardTitle>
        {navigation ? (
          <CardAction className="flex items-center gap-1" data-preview-section-navigation>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Sección anterior"
              title="Ver la sección anterior"
              disabled={!canPrevious}
              onClick={() => browse(-1)}
            >
              <ChevronLeft />
            </Button>
            <span className="max-w-56 truncate text-xs text-muted-foreground" title={label}>
              {label}
              <span className="ml-1 tabular-nums">({index}/{total})</span>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Sección siguiente"
              title="Ver la sección siguiente"
              disabled={!canNext}
              onClick={() => browse(1)}
            >
              <ChevronRight />
            </Button>
          </CardAction>
        ) : null}
        {sharedWith.length ? (
          <p className="col-span-full text-xs text-muted-foreground" data-preview-shared-pages="">
            Comparte páginas con {(group ?? []).filter((section) => section.id !== inView).map((section) => section.title).join(", ")}: se muestra como se imprime, una sección
            a continuación de la otra.
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="min-h-0 flex-1 p-0">
        {printsNothing ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-sm text-muted-foreground" role="status" data-preview-empty="">
            <p className="font-medium text-foreground">Esta sección todavía no imprime nada</p>
            <p className="max-w-md">Su contenido está vacío u oculto, o su cálculo aún no tiene resultado. La vista se actualiza sola en cuanto haya algo que imprimir.</p>
          </div>
        ) : (
        <PreviewViewer key={props.section.id} className="h-full">
          <DocumentPageFooterProvider enabled>
          {/* Carátula: no gray background — page fills the desk naturally */}
          <div
            ref={documentRef}
            className={isCaratula ? "min-h-full p-4 sm:p-6 lg:p-8" : "min-h-full bg-muted/40 p-4 sm:p-6 lg:p-8"}
            {...{ [PAGE_NUMBER_KIND_ATTRIBUTE]: pageNumberKind((group && group.length > 1 ? group[0] : undefined) ?? props.section) }}
          >
            {sharedWith.length && group ? (
              <ContinuousSectionsDocument
                caratula={props.caratula}
                letterhead={props.letterhead}
                meta={props.meta}
                sections={group}
                documentHeaderImage={props.documentHeaderImage}
              />
            ) : (
              <SectionDocument {...props} />
            )}
          </div>
          </DocumentPageFooterProvider>
        </PreviewViewer>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Once the shared pages are laid out, brings where the section starts
 * (`startItemId`, its first printed item) to the top of the viewer: once per
 * section shown, so editing it later does not move the view.
 */
function useScrollToSectionStart(rootRef: { current: HTMLElement | null }, startItemId: string | null, sectionId: string) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !startItemId) return;
    const scroll = () => {
      const pagination = root.querySelector("[data-document-pagination]");
      if (pagination?.getAttribute("data-document-pagination") !== "ready") return false;
      const item = startElement(root, startItemId);
      const scroller = item?.closest<HTMLElement>("[data-preview-scroller]");
      if (!item || !scroller) return false;
      // Only the viewer scrolls, to the section's first title (on its page, even halfway down); the editor stays where it is.
      scroller.scrollTop += item.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
      return true;
    };
    if (scroll()) return;
    const observer = new MutationObserver(() => {
      if (scroll()) observer.disconnect();
    });
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-document-pagination"] });
    // Pagination settles in a moment; past that the view stays where the appraiser leaves it.
    const stop = window.setTimeout(() => observer.disconnect(), 5000);
    return () => {
      observer.disconnect();
      window.clearTimeout(stop);
    };
  }, [rootRef, startItemId, sectionId]);
}

/** How far down the view a section has to start to be the one in view. */
const IN_VIEW_LINE = 0.35;

type SectionStart = { sectionId: string; itemId: string | null };

const startElement = (root: HTMLElement | null, itemId: string | null) =>
  itemId === null ? undefined : [...(root?.querySelectorAll<HTMLElement>('[data-document-pagination-content="visible"] [data-document-flow-item-id]') ?? [])]
    .find((element) => element.getAttribute("data-document-flow-item-id") === itemId);

/**
 * The section the appraiser scrolled to, of those that share their pages: the
 * one shown until he moves the preview himself. The preview moving on its own
 * (to where a section starts, to the block edited) names no other.
 */
function useSectionInView(rootRef: { current: HTMLElement | null }, starts: SectionStart[], shownId: string) {
  const [scrolledTo, setScrolledTo] = useState<{ shownId: string; sectionId: string } | null>(null);
  const read = useEffectEvent((scroller: HTMLElement) => {
    const view = scroller.getBoundingClientRect();
    // At the end of the pages the last section is in view, however short.
    const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    const line = atEnd ? view.bottom : view.top + view.height * IN_VIEW_LINE;
    const sectionId = sectionInView(starts.map((start) => ({ sectionId: start.sectionId, top: startElement(rootRef.current, start.itemId)?.getBoundingClientRect().top ?? null })), line);
    if (sectionId) setScrolledTo((current) => (current?.shownId === shownId && current.sectionId === sectionId ? current : { shownId, sectionId }));
  });
  // Another section shown starts over, also when it comes back (adjusted during render).
  if (scrolledTo && scrolledTo.shownId !== shownId) setScrolledTo(null);
  const shares = starts.length > 1;
  useEffect(() => {
    const scroller = rootRef.current?.closest<HTMLElement>("[data-preview-scroller]");
    // The viewer with its toolbar: its page buttons move the pages too.
    const viewer = scroller?.parentElement?.parentElement;
    if (!shares || !scroller || !viewer) return;
    let moved = false;
    let frame = 0;
    const byHand = () => { moved = true; };
    const onScroll = () => {
      if (!moved) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => read(scroller));
    };
    const gestures = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const gesture of gestures) viewer.addEventListener(gesture, byHand, { passive: true });
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      for (const gesture of gestures) viewer.removeEventListener(gesture, byHand);
      scroller.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [rootRef, shares, shownId]);
  const showStart = (sectionId: string) => {
    const item = startElement(rootRef.current, starts.find((start) => start.sectionId === sectionId)?.itemId ?? null);
    const scroller = item?.closest<HTMLElement>("[data-preview-scroller]");
    if (!item || !scroller) return;
    scroller.scrollTop += item.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 24;
  };
  return { inView: scrolledTo?.shownId === shownId && starts.some((start) => start.sectionId === scrolledTo.sectionId) ? scrolledTo.sectionId : shownId, showStart };
}

/**
 * The printed pages of one section. The editor preview shows one at a time;
 * the dictamen stacks every enabled section.
 */
export function SectionDocument({
  caratula,
  letterhead,
  meta,
  section,
  principalCoverImage,
  documentHeaderImage,
}: SectionDocumentProps) {
  const isDatosGenerales = isDatosSection(section);
  const isTerreno = isTerrenoSection(section);
  const isConstruccion = isConstruccionSection(section);
  const header = <DocumentPreviewHeader caratula={caratula} letterhead={letterhead} headerImage={documentHeaderImage} propertyKind={meta.propertyKind} />;

  if (section.id === "caratula") {
    return (
      <DocumentSignaturesProvider signatures={caratula.firmas}>
      <DocumentThemeProvider variant="caratula">
        <DocumentRoot>
          <CaratulaPreview
            caratula={caratula}
            meta={meta}
            section={section}
            principalImage={principalCoverImage}
            header={header}
          />
        </DocumentRoot>
      </DocumentThemeProvider>
      </DocumentSignaturesProvider>
    );
  }

  return (
    <DocumentSignaturesProvider signatures={caratula.firmas}>
    <DocumentThemeProvider variant="standard">
      <DocumentRoot>
        {isDatosGenerales ? (
          <DatosPreview header={header} section={section} />
        ) : isTerreno ? (
          <TerrenoPreview header={header} section={section} />
        ) : isConstruccion ? (
          <ConstruccionPreview header={header} section={section} />
        ) : (
          <ReportSection
            applyConceptLayout={PRE_MARKET_LAYOUT_SECTION_KEYS.has(getCanonicalSectionKey(section.id))}
            caratula={caratula}
            header={header}
            section={section}
          />
        )}
      </DocumentRoot>
    </DocumentThemeProvider>
    </DocumentSignaturesProvider>
  );
}

const isDatosSection = (section: AppSection) => section.id === "datos" || getCanonicalSectionKey(section.id) === "DATOS_GENERALES";

/**
 * The printed items of a section other than the carátula, as its own pages
 * lay them out: to print it on the pages of the section before.
 */
export function sectionFlowItems(
  section: AppSection,
  unaccreditedNotice = false,
  caratula?: Pick<CaratulaFormData, "firmas">,
  printVersion = CURRENT_PRINT_VERSION,
): DocumentFlowItem[] {
  if (isDatosSection(section)) return datosFlowItems(section, printVersion);
  if (isTerrenoSection(section)) return terrenoFlowItems(section, printVersion);
  if (isConstruccionSection(section)) return construccionFlowItemsInFlow(section, printVersion);
  const applyConceptLayout = PRE_MARKET_LAYOUT_SECTION_KEYS.has(getCanonicalSectionKey(section.id));
  return withUnaccreditedNotice(section, sectionBlockItems(section, applyConceptLayout, caratula, printVersion), unaccreditedNotice);
}

/** The room between the parts of the conclusion from print rule 5, instead of the one between the parts of a section. */
const CONCLUSION_GAP = "mt-2";

/**
 * Video 9.6, 24:15: the conclusion (chart, resumen, the text under it,
 * declarations, value and signature) fitted on one page and no longer did:
 * «hay muchos espacios de separación entre la gráfica y un concepto, y luego
 * un subtítulo». From print rule 5 its parts go half as far from each other.
 */
function tightConclusion(items: DocumentFlowItem[]): DocumentFlowItem[] {
  return items.map((item, index) => (index === 0 || item.continuesPrevious || item.startOnNewPage
    ? item
    : { ...item, continuesPrevious: true, node: <div className={CONCLUSION_GAP} data-conclusion-tight="">{item.node}</div> }));
}

/**
 * The blocks of a section other than the carátula. The conclusion's value
 * and its FIRMAS print in the despacho's format (video 7.1).
 */
function sectionBlockItems(section: AppSection, applyConceptLayout: boolean, caratula?: Pick<CaratulaFormData, "firmas">, printVersion = CURRENT_PRINT_VERSION): DocumentFlowItem[] {
  const print = (block: Block, options?: { renderApartadoHead?: (subBlock: Apartado, displayLabel: string) => ApartadoHead | null }) =>
    reportBlockFlowItems(block, applyConceptLayout, { ...options, printVersion });
  const key = getCanonicalSectionKey(section.id);
  const conclusion = key === "CONCLUSIONES";
  // Video 8.16, 18:55: the long, narrow tables of the alternative methods go in two halves side by side.
  const halved = key === "METODOS_ALTERNATIVOS";
  const items = section.blocks
    .filter((block) => block.enabled)
    // FAL-11: the photographs of the subject and of the comparables with their captions; the comparables' two per
    // row, the subject's in the rows of the editor (print rule 13).
    .flatMap((block) => (isPhotoBlock(key, block) ? inPhotoGrid(print(photoGridBlock(block, printVersion)), photoGridColumns(block, printVersion)) : conclusion ? conclusionBlockFlowItems(block, caratula, print) : print(block)));
  if (conclusion && printsWith(printVersion, 5)) return tightConclusion(items);
  return halved ? inTableHalves(items) : items;
}

const NOTICE_SECTIONS: ReadonlySet<string> = new Set(NOTICE_SECTION_KEYS);

/**
 * Consideraciones and Conclusión carry the "DOCUMENTO SIN VALIDEZ OFICIAL"
 * notice of an unaccredited issuer as a fixed item: right under the section's
 * first title, or first when it starts with no title.
 */
function withUnaccreditedNotice(section: AppSection, items: DocumentFlowItem[], show: boolean): DocumentFlowItem[] {
  const key = getCanonicalSectionKey(section.id);
  if (!show || !NOTICE_SECTIONS.has(key)) return items;
  const notice: DocumentFlowItem = {
    id: `${section.id}-unaccredited-notice`,
    node: <UnaccreditedNotice location={key.toLowerCase()} />,
  };
  const at = items[0]?.keepWithNext ? 1 : 0;
  return [...items.slice(0, at), notice, ...items.slice(at)];
}

/**
 * Sections that share their pages ("Continuar donde terminó la sección
 * anterior"): one flow, so each one starts right where the one before ends.
 */
export function ContinuousSectionsDocument({
  caratula,
  letterhead,
  meta,
  sections,
  documentHeaderImage,
}: Omit<SectionDocumentProps, "section" | "principalCoverImage"> & { sections: AppSection[] }) {
  const header = <DocumentPreviewHeader caratula={caratula} letterhead={letterhead} headerImage={documentHeaderImage} propertyKind={meta.propertyKind} />;
  return (
    <DocumentSignaturesProvider signatures={caratula.firmas}>
    <DocumentThemeProvider variant="standard">
      <DocumentRoot>
        <ContinuousSectionsFlow caratula={caratula} header={header} sections={sections} />
      </DocumentRoot>
    </DocumentThemeProvider>
    </DocumentSignaturesProvider>
  );
}

/**
 * «Continuar donde terminó la sección anterior» is what the section's start
 * says: the page break of its first block, or the first thing it prints, does
 * not send it to a page of its own (video 8.16, 00:41: section III kept
 * starting on a new page). The breaks of the rest of it stay.
 */
export function startingWhereThePreviousEnded(items: DocumentFlowItem[]): DocumentFlowItem[] {
  const [first, ...rest] = items;
  return first?.startOnNewPage ? [{ ...first, startOnNewPage: false }, ...rest] : items;
}

function ContinuousSectionsFlow({ caratula, header, sections }: { caratula: CaratulaFormData; header: ReactNode; sections: AppSection[] }) {
  const theme = useDocumentTheme();
  const unaccreditedNotice = useUnaccreditedNotice();
  const printVersion = usePrintVersion();
  const items = sections.flatMap((section, index) => {
    const own = sectionFlowItems(section, unaccreditedNotice, caratula, printVersion);
    return index > 0 && printsWith(printVersion, 2) ? startingWhereThePreviousEnded(own) : own;
  });
  const contentLayoutKey = useMemo(() => sections.map(computeDocumentLayoutKey).join(":"), [sections]);
  return (
    <AutoPaginatedDocumentFlow
      contentClassName={`${theme.sectionGap} ${theme.pagePadding}`}
      contentLayoutKey={contentLayoutKey}
      header={header}
      items={items}
      pageKeyPrefix={`continuous-${sections[0]?.id ?? "report"}`}
    />
  );
}

/**
 * The carátula is one page (24 Nov 2026: a new valuation printed its
 * signatures alone on a second one): when its content overflows the page by
 * a little it prints reduced on it, down to this scale; more than that and it
 * continues on the next page as any section.
 */
const CARATULA_MIN_SCALE = 0.75;

/**
 * The signatures the carátula prints at its end: those without a signature
 * concept of their own in one of its blocks («Agregar → Firma»), so nobody
 * signs twice. Null when they all have one.
 */
function signaturesLeft(caratula: Pick<CaratulaFormData, "firmas">, blocks: Block[]) {
  const placedConcepts = blocks
    .flatMap((block) => [...block.concepts, ...block.apartados.filter((apartado) => apartado.enabled !== false).flatMap((apartado) => apartado.concepts)])
    .filter((concept) => concept.enabled !== false);
  if (placedConcepts.some(isJointSignature)) return null;
  const placed = new Set(placedConcepts.flatMap((concept) => signatureSignerOf(concept) ?? []));
  if (!placed.size) return caratula.firmas;
  const left = withSignatureIds(caratula.firmas).filter((signature) => !placed.has(signature.id));
  return left.length ? left : null;
}

function CaratulaPreview({
  caratula,
  meta,
  section,
  principalImage,
  header,
}: {
  caratula: CaratulaFormData;
  meta: ValuationMeta;
  section: AppSection;
  principalImage: PrincipalCoverImage | null;
  header: ReactNode;
}) {
  const { typography } = usePagePresentation();
  const theme = useDocumentTheme();
  const unaccreditedNotice = useUnaccreditedNotice();
  const printVersion = usePrintVersion();
  const visibleBlocks = section.blocks.filter(
    (block) => block.enabled && block.id !== COMPANY_HEADER_BLOCK_ID,
  );
  // The first conclusion printed carries the commercial value and its words.
  const valueConclusionId = primaryCaratulaConclusionId(visibleBlocks);

  // Carátula editable blocks show titles WITHOUT numeric section labels.
  const caratulaTitleOptions = {
    // A title that only repeats the section's name («CARATULA») prints no bar.
    renderBlockTitle: (block: Block) => (caratulaBlockPrinting(block, section).title
      ? <div className="mt-3"><CaratulaBlockHeading title={block.title} hidden={block.titleHidden} titleStyle={block.titleStyle} /></div>
      : null),
    renderApartadoTitle: (_block: Block, subBlock: Apartado) => (
      titlePrints(subBlock) ? <h3 className={theme.apartadoTitle}>{subBlock.title}</h3> : null
    ),
  };
  // The subbloques of the assumptions and the conclusion print after their texts, as in any block.
  const apartadoItems = (block: Block) =>
    reportBlockFlowItems({ ...block, concepts: [], images: [], tables: [] }, true, { renderTitleBar: false, ...caratulaTitleOptions, printVersion });

  // The blocks print in the editor's order, each with its title, like any section (videos 5.2, 5.5 and 5.6).
  // The title of the value's box written by hand, kept with the carátula's header block (26 Nov 2026).
  const valueTitle = section.blocks.find((block) => block.id === COMPANY_HEADER_BLOCK_ID)?.valueTitle;
  const blockItems = visibleBlocks.flatMap((block): DocumentFlowItem[] => {
    const kind = getCaratulaBlockKind(block);
    if (kind === "assumptions") {
      return [{ id: `caratula-assumptions-${block.id}`, node: <CaratulaAssumptionsModule blocks={[block]} /> }, ...apartadoItems(block)];
    }
    if (kind === "conclusion") {
      const node = <CaratulaConclusionModule blocks={[block]} caratula={caratula} meta={meta} showValue={block.id === valueConclusionId} valueTitle={valueTitle} />;
      return [{ id: `caratula-conclusion-${block.id}`, node }, ...apartadoItems(block)];
    }
    // A block with nothing in it prints nothing, not even its title.
    return caratulaBlockPrinting(block, section).prints ? reportBlockFlowItems(block, true, { ...caratulaTitleOptions, printVersion }) : [];
  });

  // Build all items: fixed modules + editable blocks, paginated as one flow.
  const contentItems: DocumentFlowItem[] = [
    // Fixed: Cover
    { id: "caratula-cover", node: <CaratulaCoverModule caratula={caratula} meta={meta} principalImage={principalImage} headerBlock={section.blocks.find((block) => block.id === COMPANY_HEADER_BLOCK_ID)} /> },
    // Fixed, for an unaccredited issuer: on the cover, under the principal image
    ...(unaccreditedNotice ? [{ id: "caratula-unaccredited-notice", node: <UnaccreditedNotice location="caratula" /> }] : []),
    ...blockItems,
    // With its conclusion hidden, the commercial value still prints, as it always did.
    ...(valueConclusionId ? [] : [{ id: "caratula-conclusion", node: <CaratulaConclusionModule blocks={[]} caratula={caratula} meta={meta} valueTitle={valueTitle} /> }]),
    // Print rule 2: the legend goes with the declarations and limiting conditions; a carátula concluded before keeps it here.
    ...(section.aiToolsLegend && !printsWith(printVersion, 2) ? [{ id: "caratula-ai-tools-legend", node: <AiToolsLegend /> }] : []),
  ];
  const signatures = signaturesLeft(caratula, visibleBlocks);
  const items: DocumentFlowItem[] = !signatures ? contentItems : [
    // What prints last goes with the signatures to a next page, so they never print there alone (24 Nov 2026).
    ...contentItems.map((item, index) => (index === contentItems.length - 1 ? { ...item, keepWithNext: true } : item)),
    // Fixed: Signatures, their own item so many of them can move to the next page
    { id: "caratula-signatures", node: <CaratulaSignaturesModule caratula={{ firmas: signatures }} /> },
  ];

  const contentLayoutKey = useMemo(() => computeDocumentLayoutKey(section), [section]);

  return (
    <AutoPaginatedDocumentFlow
      contentClassName={`${theme.sectionGap} ${theme.pagePadding}`}
      contentLayoutKey={contentLayoutKey}
      header={header}
      items={items}
      pageKeyPrefix="caratula"
      // A larger letter may be reduced as much more to stay on the page.
      fitOnOnePage={CARATULA_MIN_SCALE / Math.max(1, textScaleOf(typography))}
    />
  );
}

function ReportSection({
  applyConceptLayout,
  caratula,
  header,
  section,
}: {
  applyConceptLayout: boolean;
  caratula: CaratulaFormData;
  header: ReactNode;
  section: AppSection;
}) {
  const theme = useDocumentTheme();
  const unaccreditedNotice = useUnaccreditedNotice();
  const printVersion = usePrintVersion();
  const items = withUnaccreditedNotice(section, sectionBlockItems(section, applyConceptLayout, caratula, printVersion), unaccreditedNotice);
  const contentLayoutKey = useMemo(() => computeDocumentLayoutKey(section), [section]);

  return (
    <AutoPaginatedDocumentFlow
      contentClassName={`${theme.sectionGap} ${theme.pagePadding}`}
      contentLayoutKey={contentLayoutKey}
      header={header}
      items={items}
      pageKeyPrefix="report"
    />
  );
}

/**
 * Convert a Block into pagination-friendly DocumentFlowItems for report preview.
 *
 * Delegates to the canonical documentBlockFlowItems which correctly:
 * - Emits the block title bar as its own flow item with block.startOnNewPage
 * - Emits each apartado as its own flow item with subBlock.startOnNewPage
 * - Emits content rows without page-break flags
 * - Handles paired apartados with combined startOnNewPage
 *
 * Key difference from the old implementation: startOnNewPage is NO LONGER
 * gated on applyConceptLayout — a manual page break is a semantic instruction
 * independent of concept layout formatting.
 */
function reportBlockFlowItems(
  block: Block,
  applyConceptLayout: boolean,
  options?: {
    renderTitleBar?: boolean;
    renderBlockTitle?: (block: Block) => ReactNode;
    renderApartadoTitle?: (block: Block, subBlock: Apartado, displayLabel: string) => ReactNode;
    renderApartadoHead?: (subBlock: Apartado, displayLabel: string) => ApartadoHead | null;
    printVersion?: number;
  },
): DocumentFlowItem[] {
  return documentBlockFlowItems(block, {
    printVersion: options?.printVersion,
    applyConceptLayout,
    renderTitleBar: options?.renderTitleBar ?? true,
    renderBlockTitle: options?.renderBlockTitle,
    renderApartadoTitle: options?.renderApartadoTitle,
    renderApartadoHead: options?.renderApartadoHead,
  });
}
