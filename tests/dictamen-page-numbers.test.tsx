/**
 * Video 9.6, 25:34: the page numbers can be placed and left out of the
 * carátula and the annexes (or the annexes in roman numerals), and the
 * preview of a section shows them as they print. Video 9.12, 04:11: the
 * preview of a section had no foot, so its pages had more room than the
 * dictamen's and broke in other places.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { ReportPreview } from "../src/features/valuations/components/report-preview";
import { DocumentPageFooterProvider, DocumentPreviewPage } from "../src/features/valuations/components/document-preview-page";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { CaratulaFormData, Letterhead } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import {
  DEFAULT_PAGE_NUMBERING,
  LEGACY_PAGE_NUMBERING,
  lowerRoman,
  pageNumberKind,
  pageNumberLabels,
  pageNumberOffsetOf,
  readPageNumbering,
  resolvePageNumbering,
  type PageNumberKind,
} from "../src/features/valuations/services/page-numbering";
import { DEFAULT_PAGE_PRESENTATION, documentPagePresentation } from "../src/features/valuations/services/page-presentation";
import { sectionMetadataFromContent, hydrateSectionMetadata } from "../src/features/valuations/metadata";
import "./support/ssr-portal-shim";

const pages: PageNumberKind[] = ["cover", "body", "body", "body", "annex", "annex"];

test("the carátula and the annexes print no number by default, and the count runs over the body", () => {
  assert.deepEqual(pageNumberLabels(pages, DEFAULT_PAGE_NUMBERING), [null, "Página 1 de 3", "Página 2 de 3", "Página 3 de 3", null, null]);
});

test("as every page printed before: the carátula is page 1 and the annexes go on with the count", () => {
  assert.deepEqual(pageNumberLabels(pages, LEGACY_PAGE_NUMBERING), ["Página 1 de 6", "Página 2 de 6", "Página 3 de 6", "Página 4 de 6", "Página 5 de 6", "Página 6 de 6"]);
});

test("the annexes in roman numerals take a count of their own, in each format", () => {
  const roman = { ...DEFAULT_PAGE_NUMBERING, annexes: "roman" as const };
  assert.deepEqual(pageNumberLabels(pages, roman).slice(3), ["Página 3 de 3", "Página i de ii", "Página ii de ii"]);
  assert.deepEqual(pageNumberLabels(pages, { ...roman, format: "number" }), [null, "1", "2", "3", "i", "ii"]);
  assert.deepEqual(pageNumberLabels(pages, { ...roman, format: "page", cover: true }).slice(0, 2), ["Página 1", "Página 2"]);
  assert.equal(lowerRoman(14), "xiv");
});

test("a concluded dictamen keeps the numbers it was issued with; the appraiser's choice wins", () => {
  assert.deepEqual(resolvePageNumbering(undefined, 4), LEGACY_PAGE_NUMBERING);
  assert.deepEqual(resolvePageNumbering(undefined, 5), DEFAULT_PAGE_NUMBERING);
  const chosen = { position: "center" as const, format: "number" as const, cover: true, annexes: "roman" as const };
  assert.deepEqual(resolvePageNumbering(chosen, 4), chosen);
});

test("the choice is kept on the carátula section, checked when it is read", () => {
  const chosen = { position: "left", format: "page", cover: false, annexes: "roman" };
  assert.deepEqual(readPageNumbering(chosen), chosen);
  assert.equal(readPageNumbering({ ...chosen, position: "top" }), undefined);
  const saved = sectionMetadataFromContent({ pageNumbers: chosen as never });
  assert.deepEqual(hydrateSectionMetadata(saved).pageNumbers, chosen);
  assert.deepEqual(documentPagePresentation([{ id: "caratula", pageNumbers: chosen as never }]).pageNumbers, chosen);
});

test("what a section's pages are, for their numbers", () => {
  assert.equal(pageNumberKind({ id: "caratula" }), "cover");
  assert.equal(pageNumberKind({ id: "mapaComparables", blocks: [{ annex: true }] }), "annex");
  assert.equal(pageNumberKind({ id: "otra", documentRole: "annex" }), "annex");
  assert.equal(pageNumberKind({ id: "datos", blocks: [{}] }), "body");
});

test("the foot of the page goes where the document chose", () => {
  const page = (position?: "left" | "center") =>
    renderToStaticMarkup(
      <PagePresentationProvider presentation={{ ...DEFAULT_PAGE_PRESENTATION, ...(position ? { pageNumbers: { ...DEFAULT_PAGE_NUMBERING, position } } : {}) }}>
        <DocumentPageFooterProvider enabled>
          <DocumentPreviewPage header={null} pageNumber={1}>Contenido</DocumentPreviewPage>
        </DocumentPageFooterProvider>
      </PagePresentationProvider>,
    );
  assert.match(page(), /<footer[^>]*text-right[^>]*data-document-page-footer/);
  assert.match(page("left"), /<footer[^>]*text-left/);
  assert.match(page("center"), /<footer[^>]*text-center/);
});

const caratula = {
  tituloInmueble: "Casa", numeroAvaluo: "VLO-0001", folio: "VLO-0001", direccionEmpresa: "", telefonoEmpresa: "", correoEmpresa: "",
  solicitante: "", propietario: "", objeto: "", proposito: "", firmas: [], valorTotal: "1000000", valorConLetra: "UN MILLÓN DE PESOS",
  fechaAvaluo: "2026-11-13", mesesVigencia: 6, fechaVigencia: "",
} as unknown as CaratulaFormData;
const meta = { folio: "VLO-0001", client: "", postalCode: "", location: "", valuationKind: "venta", propertyKind: "casa" } as const;
const letterhead: Letterhead = { name: "Despacho Inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };

test("the preview of a section prints the foot of its pages, as the dictamen does, so its pages break in the same places", () => {
  const datos = createInitialSections().find((section) => section.id === "datos")!;
  const html = renderToStaticMarkup(
    <PrintVersionProvider version={5}>
      <ReportPreview caratula={caratula} letterhead={letterhead} meta={meta} principalCoverImage={null} section={datos} />
    </PrintVersionProvider>,
  );
  assert.match(html, /data-document-page-footer=""/);
  assert.match(html, /data-page-number-kind="body"/);
});

test("video 9.6, 24:15: from print rule 5 the parts of the conclusion go half as far apart; one concluded before keeps its room", async () => {
  const { sectionFlowItems } = await import("../src/features/valuations/components/report-preview");
  const conclusion = createInitialSections().find((section) => section.id === "conclusiones")!;
  const tight = (version: number) => sectionFlowItems(conclusion, false, undefined, version)
    .filter((item) => renderToStaticMarkup(<>{item.node}</>).includes("data-conclusion-tight")).length;
  const items = sectionFlowItems(conclusion, false, undefined, 5);
  assert.ok(items.length > 2);
  assert.ok(tight(5) > 0);
  assert.equal(tight(4), 0);
  assert.ok(items.slice(1).every((item) => item.continuesPrevious || item.startOnNewPage), "every part sits close to the one before it");
});

// QA of video 9.6: the preview of Costos said «Página 1 de 2» for the pages 5 and 6 of the dictamen.
const documentParts = [
  { ids: ["caratula"], kind: "cover" as const, pages: 1 },
  { ids: ["antecedentes", "caracteristicas"], kind: "body" as const, pages: 4 },
  { ids: ["costos"], kind: "body" as const, pages: 2 },
  { ids: ["conclusion"], kind: "body" as const, pages: 3 },
  { ids: ["anexo"], kind: "annex" as const, pages: 2 },
];

test("the preview of a section numbers its pages as the dictamen prints them", () => {
  const offset = pageNumberOffsetOf(documentParts, ["costos"], DEFAULT_PAGE_NUMBERING);
  assert.deepEqual(offset, { mainBefore: 4, mainOthers: 7, romanBefore: 0, romanOthers: 0 });
  assert.deepEqual(pageNumberLabels(["body", "body"], DEFAULT_PAGE_NUMBERING, offset), ["Página 5 de 9", "Página 6 de 9"]);
  // The carátula and the annexes counted, as every page printed before.
  const legacy = pageNumberOffsetOf(documentParts, ["costos"], LEGACY_PAGE_NUMBERING);
  assert.deepEqual(pageNumberLabels(["body", "body"], LEGACY_PAGE_NUMBERING, legacy), ["Página 6 de 12", "Página 7 de 12"]);
  // A section that goes on the pages of the one before it is numbered with its part.
  const joined = pageNumberOffsetOf(documentParts, ["caracteristicas"], DEFAULT_PAGE_NUMBERING);
  assert.deepEqual(pageNumberLabels(["body", "body", "body", "body"], DEFAULT_PAGE_NUMBERING, joined).at(-1), "Página 4 de 9");
});

test("the annexes in roman numerals count apart, after the annexes before them", () => {
  const roman = { ...DEFAULT_PAGE_NUMBERING, annexes: "roman" as const };
  const parts = [...documentParts, { ids: ["anexo-2"], kind: "annex" as const, pages: 1 }];
  const offset = pageNumberOffsetOf(parts, ["anexo-2"], roman);
  assert.deepEqual(pageNumberLabels(["annex"], roman, offset), ["Página iii de iii"]);
});

test("while the rest of the dictamen is not laid out, the preview counts from its own first page", () => {
  const pending = documentParts.map((part) => (part.ids[0] === "conclusion" ? { ...part, pages: null } : part));
  assert.equal(pageNumberOffsetOf(pending, ["costos"], DEFAULT_PAGE_NUMBERING), null);
  assert.equal(pageNumberOffsetOf(documentParts, ["no-impresa"], DEFAULT_PAGE_NUMBERING), null);
  assert.deepEqual(pageNumberLabels(["body", "body"], DEFAULT_PAGE_NUMBERING, null), ["Página 1 de 2", "Página 2 de 2"]);
});
