"use client";

import { ArrowLeft } from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DownloadDictamenPdfButton } from "./download-dictamen-pdf-button";
import { EXPORT_NOTICE_TEXT, ExportPrintButton } from "./export-notice";
import { UnaccreditedNoticeProvider } from "@/features/accreditation/components/unaccredited-notice";
import { SendDictamenEmailDialog } from "./send-dictamen-email-dialog";
import { NumberPresentationProvider } from "@/features/valuations/components/number-presentation-context";
import { ContinuousSectionsDocument, SectionDocument } from "@/features/valuations/components/report-preview";
import { DocumentPageFooterProvider, PAGE_NUMBER_KIND_ATTRIBUTE, useDocumentPageNumbers } from "@/features/valuations/components/document-preview-page";
import { pageNumberKind, resolvePageNumbering } from "@/features/valuations/services/page-numbering";
import { aiToolsLegendPlace, sectionWithAiToolsLegend } from "@/features/valuations/services/ai-tools-legend";
import { DOCUMENT_SECTION_ATTRIBUTE, UNAVAILABLE_IMAGE_SRC } from "@/features/valuations/services/missing-images";
import { STORED_IMAGES_ATTRIBUTE } from "@/features/valuations/services/pagination-state";
import { printableSectionGroups } from "@/features/valuations/services/printable-sections";
import { documentNumberPresentation } from "@/features/valuations/services/number-presentation";
import { PagePresentationProvider } from "@/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "@/features/valuations/components/print-version-context";
import { documentPagePresentation } from "@/features/valuations/services/page-presentation";
import {
  caratulaFromValuation,
  initialMetaFor,
  initialSectionsFor,
} from "@/features/valuations/components/workspace/model/initial-hydration";
import {
  flattenSectionConcepts,
  getDocumentHeaderImage,
  resolveSectionConceptsForDisplay,
} from "@/features/valuations/components/workspace/model/section-content";
import { useStoredValuationImages } from "@/features/valuations/components/workspace/hooks/use-stored-images";
import type { ValuationDetail } from "@/features/valuations/repositories/valuation.repository";
import type { Letterhead } from "@/features/valuations/model";
import { DELIVERABLES_NEED_CONCLUSION } from "@/features/valuations/lifecycle-rules";
import { cn } from "@/lib/utils";

/**
 * The whole dictamen as saved: every enabled section, in order, with the same
 * pages the editor preview shows. Printing it (or saving it as PDF from the
 * print dialog) gives one Letter page per document page.
 */
export function ValuationDictamen({
  canShare,
  letterhead,
  initialValuation,
  valuationId,
  unaccreditedNotice,
  readOnlyVersion = null,
  concluded,
}: {
  /** Not concluded: the page is a preview on screen, with no print, PDF, .zip or email (the client's rule, lifecycle-rules.ts). */
  concluded: boolean;
  /** An earlier version opened from «Historial»: shown as saved, to read and print; no PDF or email of it. */
  readOnlyVersion?: number | null;
  canShare: boolean;
  letterhead: Letterhead;
  initialValuation: ValuationDetail;
  valuationId: string;
  /** The issuer is not accredited: every copy prints "DOCUMENTO SIN VALIDEZ OFICIAL" (docs/ACREDITACION.md). */
  unaccreditedNotice: boolean;
}) {
  const [initial] = useState(() => {
    const sections = initialSectionsFor(initialValuation);
    const meta = initialMetaFor(initialValuation);
    return {
      caratula: caratulaFromValuation(initialValuation, meta, sections),
      meta,
      sections,
    };
  });
  const [sections, setSections] = useState(initial.sections);
  const { principalCoverImage, imagesState } = useStoredValuationImages({ setSections, valuationId, withoutAddress: UNAVAILABLE_IMAGE_SRC });
  const documentHeaderImage = getDocumentHeaderImage(sections);
  // "Página n de m" across every section (or the numbering the document chose): written whenever the pages change, as each section paginates on its own.
  const documentRef = useRef<HTMLElement | null>(null);
  const pagePresentation = documentPagePresentation(sections);
  useDocumentPageNumbers(documentRef, resolvePageNumbering(pagePresentation.pageNumbers, initialValuation.printVersion));

  // The approaches left out of the dictamen do not print, and a section that continues the one before shares its pages.
  const printableGroups = useMemo(() => {
    const allConcepts = flattenSectionConcepts(sections);
    const legendPlace = aiToolsLegendPlace(sections, initialValuation.printVersion);
    return printableSectionGroups(sections, { unaccreditedNotice, printVersion: initialValuation.printVersion })
      .map((group) => group.map((section) => sectionWithAiToolsLegend(resolveSectionConceptsForDisplay(section, allConcepts), legendPlace)));
  }, [initialValuation.printVersion, sections, unaccreditedNotice]);

  return (
    <div className="min-h-dvh bg-muted/40 print:bg-white">
      <header className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur print:hidden">
        <DictamenToolbar
          backHref={`/workspace?id=${valuationId}`}
          folio={readOnlyVersion ? `${initial.meta.folio} · versión V${readOnlyVersion}` : initial.meta.folio}
          note={readOnlyVersion
            ? "Solo lectura: así quedó guardada esta versión. Para cambiar algo, trabaja en la versión actual."
            : concluded ? undefined : "Así se verá el dictamen. Regresa al editor para cambiar algo."}
        >
          {concluded ? (
            <ExportPrintButton />
          ) : null}
          {readOnlyVersion || !concluded ? null : (
            <>
              {canShare ? <SendDictamenEmailDialog valuationId={valuationId} folio={initial.meta.folio} firmName={letterhead.name} /> : null}
              <DownloadDictamenPdfButton kind="memoria" variant="outline" valuationId={valuationId} />
              <DownloadDictamenPdfButton valuationId={valuationId} />
              <DownloadDictamenPdfButton kind="entregables" variant="outline" valuationId={valuationId} />
            </>
          )}
        </DictamenToolbar>
        {readOnlyVersion ? (
          <p role="status" className="border-t bg-highlight/15 px-4 py-2 text-center text-sm" data-readonly-version={readOnlyVersion}>
            Estás viendo la <strong>versión V{readOnlyVersion}</strong> en solo lectura. Su PDF guardado, si se generó, está en «Historial».
          </p>
        ) : null}
        {concluded && !readOnlyVersion ? (
          <p className="border-t px-4 py-2 text-center text-sm text-muted-foreground" data-export-notice-inline="">{EXPORT_NOTICE_TEXT}</p>
        ) : null}
        {!concluded ? (
          <p role="status" className="border-t bg-highlight/15 px-4 py-2 text-center text-sm" data-preview-only="">
            <strong>Vista previa.</strong> {DELIVERABLES_NEED_CONCLUSION}
          </p>
        ) : null}
      </header>
      {/* Printing from the browser is a way to the document too: before concluding, the paper says why it is empty. */}
      {!concluded ? <p className="hidden p-8 text-center text-sm print:block" data-preview-print-notice="">{DELIVERABLES_NEED_CONCLUSION}</p> : null}

      <main data-print-document {...{ [STORED_IMAGES_ATTRIBUTE]: imagesState }} className={cn("overflow-x-auto py-8 print:overflow-visible print:p-0", !concluded && "print:hidden")} ref={documentRef}>
        <DocumentPageFooterProvider enabled>
        <UnaccreditedNoticeProvider show={unaccreditedNotice}>
        <NumberPresentationProvider presentation={documentNumberPresentation(sections)}>
        <PagePresentationProvider presentation={pagePresentation}>
        <PrintVersionProvider version={initialValuation.printVersion}>
          <DictamenPages>
            {printableGroups.map((group) => (
              // Where an image that could not be loaded is, for the PDF to say it.
              <div
                className="contents"
                key={group.map((section) => section.id).join("+")}
                {...{ [DOCUMENT_SECTION_ATTRIBUTE]: group.map((section) => section.title).join(" / "), [PAGE_NUMBER_KIND_ATTRIBUTE]: pageNumberKind(group[0]) }}
              >{group.length === 1 ? (
              <SectionDocument
                caratula={initial.caratula}
                letterhead={letterhead}
                documentHeaderImage={documentHeaderImage}
                meta={initial.meta}
                principalCoverImage={principalCoverImage}
                section={group[0]}
              />
            ) : (
              <ContinuousSectionsDocument
                caratula={initial.caratula}
                letterhead={letterhead}
                documentHeaderImage={documentHeaderImage}
                meta={initial.meta}
                sections={group}
              />
            )}</div>
            ))}
          </DictamenPages>
        </PrintVersionProvider>
        </PagePresentationProvider>
        </NumberPresentationProvider>
        </UnaccreditedNoticeProvider>
        </DocumentPageFooterProvider>
      </main>
    </div>
  );
}

/**
 * The column of pages. On screen it is as wide as its widest page, so a
 * landscape page scrolls sideways with the others centered. In print it is
 * the width of an upright page: Chromium shrinks the whole document until
 * its widest box fits the page, so a column as wide as a landscape page made
 * every page of the PDF print at 77 %. A landscape page still prints whole,
 * on its own sheet lying on its side (`@page landscape` in globals.css).
 */
export function DictamenPages({ children }: { children: ReactNode }) {
  return <div className="flex w-fit min-w-full flex-col gap-6 px-4 print:w-full print:gap-0 print:p-0">{children}</div>;
}

/**
 * The bar over the dictamen. The title keeps a readable width and the buttons
 * wrap as one group below it, so a narrow window or a zoomed-out page never
 * squeezes the title into a column of single words (video 5.3).
 */
export function DictamenToolbar({ backHref, children, folio, note }: { backHref: string; children: ReactNode; folio: string; note?: string }) {
  return (
    <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      {/* A full load: this page keeps the strict CSP of a printed document, and the editor needs Google's for its map. */}
      <Button variant="ghost" size="sm" nativeButton={false} render={<a href={backHref} />}>
        <ArrowLeft data-icon="inline-start" />
        Volver al editor
      </Button>
      <div className="min-w-64 flex-1" data-dictamen-title>
        <h1 className="truncate text-sm font-semibold">Dictamen {folio}</h1>
        <p className="text-xs text-muted-foreground">
          {note ?? "El PDF se genera en el servidor y queda guardado con el avalúo."}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2" data-dictamen-actions>
        {children}
      </div>
    </div>
  );
}
