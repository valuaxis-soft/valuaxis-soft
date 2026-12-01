/**
 * The letter of the whole document (video 9.2, 4:18): its typeface and size
 * travel with the carátula, the firm's default is taken by new documents, and
 * a document that chose nothing prints exactly as before.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { withFirmDocumentTypography } from "../src/features/firm/document-typography.service";
import { firmDocumentTypographySchema } from "../src/features/firm/firm-schemas";
import { DocumentPreviewPage } from "../src/features/valuations/components/document-preview-page";
import { DocumentTypographyPicker } from "../src/features/valuations/components/editor/document-typography-picker";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import { SectionDocument } from "../src/features/valuations/components/report-preview";
import { hydrateSectionMetadata, sectionMetadataFromContent } from "../src/features/valuations/metadata";
import type { AppSection, CaratulaFormData, Letterhead } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import {
  DOCUMENT_TYPEFACES,
  TEXT_SCALES,
  documentTypographySchema,
  readDocumentTypography,
  typographyProps,
  type DocumentTypography,
} from "../src/features/valuations/services/document-typography";
import { DEFAULT_PAGE_PRESENTATION, documentPagePresentation } from "../src/features/valuations/services/page-presentation";
import { MIN_TABLE_FONT_PX, TABLE_FIT_STEPS, planTablePrintFit } from "../src/features/valuations/services/table-print-fit";
import { saveFullValuationSchema } from "../src/features/valuations/validations/valuation-api.schemas";
import "./support/ssr-portal-shim";

const LETTER: DocumentTypography = { typeface: "carlito", textScale: 118 };
const page = (typography?: DocumentTypography) => renderToStaticMarkup(
  <PagePresentationProvider presentation={{ ...DEFAULT_PAGE_PRESENTATION, ...(typography ? { typography } : {}) }}>
    <DocumentPreviewPage header={null}>x</DocumentPreviewPage>
  </PagePresentationProvider>,
);

test("without a choice, or with the format's own, a page carries nothing of the letter", () => {
  assert.doesNotMatch(page(), /style=|data-document-text-scale|data-document-typeface|--font-document/);
  assert.equal(page({ typeface: "geist", textScale: 100 }), page());
  assert.deepEqual(typographyProps(undefined), { style: {} });
  assert.equal(readDocumentTypography({ typeface: "geist", textScale: 100 }), undefined);
});

test("chosen, the page sets its letter and its scale, only of the ones offered", () => {
  assert.match(page(LETTER), /--font-document:&#x27;Carlito&#x27;/);
  assert.match(page(LETTER), /--doc-text-scale:1.18/);
  assert.match(page(LETTER), /data-document-text-scale="118"/);
  for (const bad of [{ typeface: "Comic" }, { textScale: 300 }, { textScale: "118" }, { typeface: "carlito;color:red" }]) {
    assert.equal(documentTypographySchema.safeParse(bad).success, false, JSON.stringify(bad));
    assert.equal(readDocumentTypography(bad), undefined);
  }
  assert.equal(documentTypographySchema.safeParse(LETTER).success, true);
  assert.equal(firmDocumentTypographySchema.safeParse({ typography: null }).success, true);
  assert.equal(saveFullValuationSchema.shape.sections.safeParse([{ id: "caratula", typography: { typeface: "x" } }]).success, false);
});

test("it is kept on the carátula and read for the whole document", () => {
  const stored = JSON.parse(JSON.stringify(sectionMetadataFromContent({ typography: LETTER })));
  assert.deepEqual(hydrateSectionMetadata(stored).typography, LETTER);
  assert.equal("typography" in sectionMetadataFromContent({}), false);
  const cover = { id: "caratula", typography: LETTER } as AppSection;
  assert.deepEqual(documentPagePresentation([cover]).typography, LETTER);
  assert.equal("typography" in documentPagePresentation([{ id: "caratula" } as AppSection]), false);
});

test("a new document takes the firm's letter unless it brings its own", () => {
  const sections = [{ id: "caratula" }, { id: "datos" }] as Array<{ id: string; typography?: unknown }>;
  assert.deepEqual(withFirmDocumentTypography(sections, LETTER)[0].typography, LETTER);
  assert.equal(withFirmDocumentTypography(sections, null), sections);
  const own = [{ id: "caratula", typography: { typeface: "jost" } }];
  assert.equal(withFirmDocumentTypography(own, LETTER), own);
});

test("«Restablecer a la del formato» is offered only when something was chosen", () => {
  const picker = (value?: DocumentTypography) => renderToStaticMarkup(<DocumentTypographyPicker value={value} disabled={false} onChange={() => undefined} />);
  assert.match(picker(), /disabled=""[^>]*>(?:<svg.*?<\/svg>)?Restablecer|<button[^>]*disabled=""[\s\S]*Restablecer a la del formato/);
  assert.match(picker(LETTER), /Carlito/);
  assert.equal(DOCUMENT_TYPEFACES.length, 7);
  assert.equal(TEXT_SCALES.filter((scale) => scale.value === 100).length, 1);
});

test("a table too wide for the page starts from the document's letter and goes down to the same legible floor", () => {
  const columns = Array.from({ length: 14 }, (_, index) => ({ header: `Columna ${index}`, cells: ["1,234,567.89"], noWrap: true }));
  const normal = planTablePrintFit(columns, 752);
  const large = planTablePrintFit(columns, 752, { textScale: 1.27 });
  assert.ok(normal.kind === "fit" && large.kind === "fit");
  assert.ok(large.fontPx >= MIN_TABLE_FONT_PX);
  // The first step of a large letter is that letter; the last, the floor.
  const wide = planTablePrintFit([{ header: "A", cells: ["b"] }], 752, { textScale: 1.27, fromStep: 1 });
  assert.ok(wide.kind === "fit" && Math.abs(wide.fontPx - 11 * 1.27) < 0.01);
  const last = planTablePrintFit([{ header: "A", cells: ["b"] }], 752, { textScale: 1.27, fromStep: TABLE_FIT_STEPS.length });
  assert.ok(last.kind === "fit" && last.fontPx === MIN_TABLE_FONT_PX);
  // Normal as always.
  assert.deepEqual(planTablePrintFit(columns, 752, { textScale: 1 }), normal);
});

test("every size of text a page prints has its scaled rule", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  const scaled = new Set([...css.matchAll(/\.text-\\\[([\d\\.]+)px\\\] \{ font-size: calc\(([\d.]+)px \* var\(--doc-text-scale, 1\)\); \}/g)].map((match) => {
    assert.equal(match[1].replace(/\\/g, ""), match[2]);
    return match[2];
  }));
  const caratula = { folio: "INV-0001", fechaAvaluo: "2026-11-22", mesesVigencia: 6, fechaVigencia: "", camposEncabezado: [], firmas: [] } as unknown as CaratulaFormData;
  const letterhead: Letterhead = { name: "Despacho Inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };
  const meta = { folio: "INV-0001", client: "", postalCode: "", location: "", valuationKind: "venta", propertyKind: "casa" } as const;
  const used = new Set<string>();
  for (const section of createInitialSections()) {
    const html = renderToStaticMarkup(<SectionDocument caratula={caratula} letterhead={letterhead} documentHeaderImage={null} meta={meta} principalCoverImage={null} section={section} />);
    for (const match of html.matchAll(/(?<![\w-])text-\[([\d.]+)px\]/g)) used.add(match[1]);
  }
  assert.ok(used.has("11"));
  assert.deepEqual([...used].filter((size) => !scaled.has(size)), []);
});
