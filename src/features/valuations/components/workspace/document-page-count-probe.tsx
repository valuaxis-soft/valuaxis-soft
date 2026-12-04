"use client";

/**
 * The pages of every part of the dictamen, laid out out of sight as the
 * dictamen lays them out, so the preview of one section numbers its pages
 * with the numbers they print with (QA of video 9.6: «Página 1 de 2» in the
 * preview of Costos, pages 5 and 6 of the dictamen). It lays the document out
 * again only after the editing pauses, and a part whose content did not
 * change is not drawn again.
 */
import { memo, useEffect, useMemo, useRef, useState } from "react";

import type { AppSection, CaratulaFormData, ImageContent, Letterhead, PrincipalCoverImage } from "@/features/valuations/model";
import type { ValuationMeta } from "@/features/valuations/services/valuation-constants";
import { pageNumberKind, type PageNumberKind } from "@/features/valuations/services/page-numbering";
import { printableSectionGroups } from "@/features/valuations/services/printable-sections";
import { aiToolsLegendPlace, sectionWithAiToolsLegend } from "@/features/valuations/services/ai-tools-legend";
import { flattenSectionConcepts, resolveSectionConceptsForDisplay } from "./model/section-content";
import { ContinuousSectionsDocument, SectionDocument } from "../report-preview";
import { DocumentPageFooterProvider } from "../document-preview-page";

/** A part of the dictamen: the sections printed on the same pages, what its pages are and how many it has (null: not laid out yet). */
export type DocumentPart = { ids: string[]; kind: PageNumberKind; pages: number | null };

/** The pause after the last change before the rest of the document is laid out again. */
const SETTLE_MS = 1500;

type Shared = {
  caratula: CaratulaFormData;
  letterhead: Letterhead;
  meta: ValuationMeta;
  principalCoverImage: PrincipalCoverImage | null;
  documentHeaderImage?: ImageContent | null;
};

const PROBE_PART = "data-page-probe-part";

export function DocumentPageCountProbe({
  sections,
  unaccreditedNotice,
  printVersion,
  shown,
  onParts,
  ...shared
}: Shared & {
  sections: AppSection[];
  unaccreditedNotice: boolean;
  printVersion: number;
  /** The sections the preview shows: their part is laid out there, not here. */
  shown: readonly string[];
  onParts: (parts: DocumentPart[]) => void;
}) {
  // The document as it was when the editing paused.
  const [settled, setSettled] = useState(sections);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(sections), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [sections]);
  // As the dictamen prints it: its parts, the approaches left out, the links and the legend resolved.
  const parts = useMemo(() => {
    const allConcepts = flattenSectionConcepts(settled);
    const legendPlace = aiToolsLegendPlace(settled, printVersion);
    return printableSectionGroups(settled, { unaccreditedNotice, printVersion })
      .map((group) => group.map((section) => sectionWithAiToolsLegend(resolveSectionConceptsForDisplay(section, allConcepts), legendPlace)))
      .map((group) => ({ group, key: JSON.stringify(group) }));
  }, [printVersion, settled, unaccreditedNotice]);

  const containerRef = useRef<HTMLDivElement>(null);
  const reported = useRef("");
  const report = useRef(onParts);
  useEffect(() => {
    report.current = onParts;
  });
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const read = () => {
      const counted: DocumentPart[] = parts.map(({ group }, index) => {
        const element = container.querySelector(`[${PROBE_PART}="${index}"]`);
        // Every flow of the part measured (the carátula lays out its own page).
        const flows = element ? [...element.querySelectorAll("[data-document-pagination]")] : [];
        const laidOut = Boolean(element) && flows.every((flow) => flow.getAttribute("data-document-pagination") === "ready");
        const pages = element ? element.querySelectorAll("article[data-document-page]").length : 0;
        return { ids: group.map((section) => section.id), kind: pageNumberKind(group[0]), pages: laidOut ? pages : null };
      });
      const text = JSON.stringify(counted);
      if (text === reported.current) return;
      reported.current = text;
      report.current(counted);
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-document-pagination"] });
    return () => observer.disconnect();
  }, [parts]);

  return (
    <div ref={containerRef} aria-hidden="true" className="hidden" data-page-count-probe="">
      <DocumentPageFooterProvider enabled>
        {parts.map(({ group, key }, index) => (
          <div key={group.map((section) => section.id).join("+")} {...{ [PROBE_PART]: index }}>
            {group.some((section) => shown.includes(section.id)) ? null : <ProbePart group={group} contentKey={key} {...shared} />}
          </div>
        ))}
      </DocumentPageFooterProvider>
    </div>
  );
}

/** One part, drawn again only when what it prints or the document's data changed. */
const ProbePart = memo(function ProbePart({ group, ...shared }: Shared & { group: AppSection[]; contentKey: string }) {
  return group.length === 1
    ? <SectionDocument {...shared} section={group[0]} />
    : <ContinuousSectionsDocument {...shared} sections={group} />;
}, (before, after) => before.contentKey === after.contentKey
  && before.caratula === after.caratula && before.letterhead === after.letterhead && before.meta === after.meta
  && before.principalCoverImage === after.principalCoverImage && before.documentHeaderImage === after.documentHeaderImage);
