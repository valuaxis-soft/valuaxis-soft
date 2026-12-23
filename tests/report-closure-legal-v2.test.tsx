/**
 * The report and its closure under the legal documents of 9 Dec 2026 (Terms
 * 4.2, 10.1, 10.2 and 10.3; AI annex 6): the notice on every export screen,
 * the new words of the notice of an unaccredited issuer and of the legend of
 * AI tools (a dictamen concluded before keeps its own), no «Reabrir» nor
 * version 2, the signer's data without an image of a signature, and no
 * download nor print before concluding.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { UNACCREDITED_NOTICE_BODY, UNACCREDITED_NOTICE_TITLE } from "../src/features/accreditation/accreditation-notice";
import { UnaccreditedEditorReminder, UnaccreditedNotice, unaccreditedReminderText } from "../src/features/accreditation/components/unaccredited-notice";
import { AUTH_PERMISSIONS } from "../src/features/auth/model";
import { SignatureLines } from "../src/features/valuations/components/caratula-preview-modules";
import { EXPORT_NOTICE_TEXT } from "../src/features/valuations/components/dictamen/export-notice";
import { CalculationMemoryToolbar } from "../src/features/valuations/components/memory/calculation-memory-toolbar";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { AI_TOOLS_LEGEND } from "../src/features/valuations/legal-notices";
import type { AppSection } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { getCanonicalSectionKey } from "../src/features/valuations/sections/section-registry";
import { aiToolsLegendPlace, ISSUED_AI_TOOLS_LEGEND, sectionWithAiToolsLegend } from "../src/features/valuations/services/ai-tools-legend";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { parseSignatures } from "../src/features/valuations/services/valuation-signatures";
import "./support/ssr-portal-shim";

const source = (path: string) => readFileSync(path, "utf8");
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("the export notice reads as the Terms write it and shows on every export screen of a concluded valuation", () => {
  assert.equal(
    EXPORT_NOTICE_TEXT,
    "El Reporte es suyo. Usted responde de sus datos, criterios, conclusiones y firma, y de conservarlo por el plazo que le exijan sus obligaciones profesionales.",
  );
  const concluded = renderToStaticMarkup(<CalculationMemoryToolbar concluded folio="PRB-0001" valuationId="prb" />);
  assert.match(concluded, new RegExp(`data-export-notice-inline="">${escaped(EXPORT_NOTICE_TEXT)}`));
  for (const path of ["src/features/valuations/components/dictamen/valuation-dictamen.tsx", "src/features/valuations/components/feedback/valuation-error-alert.tsx"]) {
    assert.match(source(path), /data-export-notice-inline=""[^>]*>\{EXPORT_NOTICE_TEXT\}/, path);
  }
});

test("before concluding there is a preview only: no print, no download, no export", () => {
  const draft = renderToStaticMarkup(<CalculationMemoryToolbar concluded={false} folio="PRB-0001" valuationId="prb" />);
  assert.match(draft, /Vista previa\./);
  assert.doesNotMatch(draft, /Imprimir|Descargar|PDF<|data-export-notice-inline/);
  // The dictamen's buttons only when concluded; the server refuses the PDF, memory and .zip before.
  const dictamen = source("src/features/valuations/components/dictamen/valuation-dictamen.tsx");
  assert.match(dictamen, /\{concluded \? \(\s*<ExportPrintButton \/>\s*\) : null\}/);
  assert.match(dictamen, /\{readOnlyVersion \|\| !concluded \? null : \(/);
});

test("the notice of an unaccredited issuer: the Terms' words in a draft, the old ones in a dictamen concluded before", () => {
  const current = renderToStaticMarkup(<UnaccreditedNotice location="caratula" />);
  assert.ok(current.includes(UNACCREDITED_NOTICE_TITLE) && current.includes(UNACCREDITED_NOTICE_BODY));
  assert.match(current, /ante la plataforma una cédula profesional de especialidad, maestría o doctorado en valuación/);

  const issued = renderToStaticMarkup(<PrintVersionProvider version={7}><UnaccreditedNotice location="caratula" /></PrintVersionProvider>);
  assert.match(issued, /AVISO: DOCUMENTO SIN VALIDEZ OFICIAL/);
  assert.match(issued, /una cédula profesional o registro oficial vigente/);
  assert.ok(!issued.includes(UNACCREDITED_NOTICE_BODY));
});

test("on screen the editor only pops up a reminder; the notice itself stays in the preview (22 Dec 2026)", () => {
  for (const issuerIsCurrentUser of [true, false]) {
    assert.equal(renderToStaticMarkup(<UnaccreditedEditorReminder issuerIsCurrentUser={issuerIsCurrentUser} />), "", "nothing fixed over the editor");
    const text = unaccreditedReminderText(issuerIsCurrentUser);
    assert.equal(text.title, UNACCREDITED_NOTICE_TITLE);
    assert.match(text.description, /vista previa y el reporte llevan este aviso/);
  }
  assert.match(unaccreditedReminderText(true).description, /no se puede quitar ni ocultar/);
  const preview = renderToStaticMarkup(<UnaccreditedNotice location="caratula" />);
  assert.ok(preview.includes(UNACCREDITED_NOTICE_BODY), "the preview still carries the whole notice");
});

test("the legend of AI tools: the annex's words now, those it was concluded with before", () => {
  assert.equal(
    AI_TOOLS_LEGEND,
    "En la elaboración de este avalúo se usaron herramientas de software, incluida inteligencia artificial para localizar comparables, bajo la revisión y responsabilidad del valuador que lo firma.",
  );
  const sections = createInitialSections().map((section): AppSection => (getCanonicalSectionKey(section.id) === "CARATULA" ? { ...section, aiToolsLegend: true } : section));
  const legendOf = (version: number) => {
    const place = aiToolsLegendPlace(sections, version);
    assert.ok(place);
    const printed = sections.map((section) => sectionWithAiToolsLegend(section, place));
    return printed.flatMap((section) => section.blocks.flatMap((block) => [...block.concepts, ...block.apartados.flatMap((apartado) => apartado.concepts)]))
      .find((concept) => concept.id === "ai-tools-legend")?.value;
  };
  assert.equal(legendOf(CURRENT_PRINT_VERSION), AI_TOOLS_LEGEND);
  assert.equal(legendOf(7), ISSUED_AI_TOOLS_LEGEND);
  // Off by default.
  assert.equal(aiToolsLegendPlace(createInitialSections(), CURRENT_PRINT_VERSION), null);
});

test("a concluded valuation is closed for good: no «Reabrir», no route nor service to reopen it", () => {
  assert.equal(existsSync("src/app/api/avaluos/[id]/reopen/route.ts"), false);
  assert.ok(!("reopenValuations" in AUTH_PERMISSIONS));
  assert.doesNotMatch(source("src/features/valuations/components/workspace/valuation-top-bar.tsx"), /Reabrir|"reopen"|RotateCcw/);
  assert.doesNotMatch(source("src/features/valuations/components/workspace/valuation-workspace.tsx"), /ReopenValuationDialog|canReopen|setReopenOpen/);
  assert.doesNotMatch(source("src/features/valuations/components/workspace/valuation-lifecycle-dialogs.tsx"), /ReopenValuationDialog|REOPEN_ACCEPTANCE_TEXT/);
  assert.doesNotMatch(source("src/features/valuations/services/valuation-workflow/lifecycle.ts"), /reopenValuation|REABIERT/);
  assert.doesNotMatch(source("src/lib/api-client.ts"), /\/reopen/);
  assert.match(source("src/features/valuations/components/workspace/valuation-lifecycle-dialogs.tsx"), /ya no se podrá editar, reabrir ni usar para otro bien, y su folio no se reutiliza/);
});

test("the report prints the signer's name, cédula and specialty under a blank line, with no image of a signature", () => {
  const html = renderToStaticMarkup(
    <SignatureLines signatures={[{ name: "Ing. Persona Inventada", cedula: "7654321", role: "", specialty: "Especialidad en Valuación Inmobiliaria" }]} />,
  );
  assert.match(html, /Ing\. Persona Inventada/);
  assert.match(html, /Cédula profesional: 7654321/);
  assert.match(html, /Especialidad en Valuación Inmobiliaria/);
  assert.doesNotMatch(html, /<img/);
  // A signature keeps no image: one sent with it is dropped, never stored nor printed.
  const parsed = parseSignatures([{ name: "Ing. Persona Inventada", cedula: "7654321", role: "", image: "data:image/png;base64,AAAA", src: "/uploads/firma.png" }]);
  assert.ok(parsed.ok);
  assert.deepEqual(Object.keys(parsed.value[0]).sort(), ["cedula", "name", "role"]);
});
