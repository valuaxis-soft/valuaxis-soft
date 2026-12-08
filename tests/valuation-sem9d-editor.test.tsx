/**
 * Videos 9.16 and 9.17 and the audios of 4 Dec 2026, the editor's part:
 * M.N. by default (R2), the annexes counted in the total of «Página 1 de 13»
 * (R4, 9.16.6), the annexes always last (A5), the valuation date before today
 * when concluding (A4), the bars dragged out of the way (9.16.9), the notes
 * of the calculation «Justo debajo» (9.17.7) and the «Apuntes» of every
 * section (9.16.12). Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { layoutOf, sourceOf, tableNotesOf } from "../src/features/valuations/calculation/generated-table-layout";
import { generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { CalculationMemoryDocument } from "../src/features/valuations/components/memory/calculation-memory-document";
import { buildCalculationMemory } from "../src/features/valuations/memory/calculation-memory";
import type { AppSection, CaratulaFormData, Letterhead } from "../src/features/valuations/model";
import { clampedOffset } from "../src/features/valuations/components/editor/draggable-bar";
import { WorkingNotesButton } from "../src/features/valuations/components/editor/working-notes-button";
import { MisplacedAnnexesNotice, PastValuationDateNotice } from "../src/features/valuations/components/workspace/valuation-lifecycle-dialogs";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { hydrateConceptMetadata, hydrateSectionMetadata, sectionMetadataFromContent } from "../src/features/valuations/metadata";
import { createInitialSections } from "../src/features/valuations/sections";
import { sectionKeyToWorkspaceId } from "../src/features/valuations/sections/section-registry";
import { conceptCreationPreset } from "../src/features/valuations/services/concept-types";
import { conceptValueFormatOptions, withPrintedCurrency } from "../src/features/valuations/services/concept-value-format";
import { annexesAmongChapters, withAnnexesLast } from "../src/features/valuations/services/document-structure";
import { buildDocumentTemplate } from "../src/features/valuations/services/document-template";
import { valuationDateBeforeToday } from "../src/features/valuations/services/header-dates";
import {
  ANNEX_PAGE_NUMBER_LABELS,
  DEFAULT_PAGE_NUMBERING,
  pageNumberLabels,
  pageNumberOffsetOf,
  resolvePageNumbering,
  storedPageNumbering,
} from "../src/features/valuations/services/page-numbering";
import { CURRENT_PRINT_VERSION, printsWith } from "../src/features/valuations/services/print-version";
import { readWorkingNotes, sectionsWithWorkingNotes, workingNotesForSave, workingNotesLabel } from "../src/features/valuations/services/working-notes";
import { saveFullValuationSchema } from "../src/features/valuations/validations/valuation-api.schemas";
// Must load after the components so client-only libraries still see no DOM at import time.
import "./support/ssr-portal-shim";

test("print rules 6 hold in the current ones; a dictamen concluded with 5 prints as before", () => {
  assert.ok(CURRENT_PRINT_VERSION >= 6);
  assert.equal(printsWith(5, 6), false);
});

test("R2 / 9.16.17: a «Moneda» concept is born M.N. and «M.N.» is offered first; MXN only for one that has it", () => {
  assert.deepEqual(conceptCreationPreset("currency"), { type: "currency", valueFormat: "mxn-mn" });
  const offered = conceptValueFormatOptions().map((option) => option.value);
  assert.ok(offered.indexOf("mxn-mn") === offered.indexOf("plain") + 1, "M.N. right after «Sin formato»");
  assert.ok(!offered.includes("mxn"), "MXN is not offered to a new choice");
  assert.ok(conceptValueFormatOptions("mxn").some((option) => option.value === "mxn"), "a concept in MXN keeps its choice");
});

test("R2: an amount that never chose its unit prints «M.N.» from print rules 6; one in MXN and every one of before keep «MXN»", () => {
  const implicit = { type: "currency" as const, value: "1500", valueFormat: undefined };
  assert.equal(withPrintedCurrency(implicit, "$1,500.00", { legalTender: true }), "$1,500.00 M.N.");
  assert.equal(withPrintedCurrency(implicit, "$1,500.00"), "$1,500.00 MXN", "a dictamen of print rules 5 is not changed");
  assert.equal(withPrintedCurrency({ ...implicit, valueFormat: "mxn" }, "$1,500.00", { legalTender: true }), "$1,500.00 MXN");
});

test("R4 / 9.16.6: «Página 1 de 13» by default, and the annexes without a number count in the total from print rules 6", () => {
  assert.equal(DEFAULT_PAGE_NUMBERING.format, "page-of");
  assert.match(ANNEX_PAGE_NUMBER_LABELS.none, /cuentan en el total/);
  const kinds = ["cover", "body", "body", "annex", "annex"] as const;
  const now = resolvePageNumbering(undefined, 6);
  assert.deepEqual(pageNumberLabels(kinds, now), [null, "Página 1 de 4", "Página 2 de 4", null, null]);
  const before = resolvePageNumbering(undefined, 5);
  assert.deepEqual(pageNumberLabels(kinds, before), [null, "Página 1 de 2", "Página 2 de 2", null, null], "concluded with rules 5: as issued");
  // Section by section (the preview): the annexes of the other sections count in the total, not before the body.
  const offset = pageNumberOffsetOf([{ ids: ["terreno"], kind: "body", pages: 2 }, { ids: ["fotos"], kind: "annex", pages: 3 }], ["terreno"], now);
  assert.deepEqual(offset, { mainBefore: 0, mainOthers: 3, romanBefore: 0, romanOthers: 0 });
  assert.deepEqual(pageNumberLabels(["body", "body"], now, offset), ["Página 1 de 5", "Página 2 de 5"]);
  // What the print rules add is not stored with the appraiser's choice.
  assert.deepEqual(storedPageNumbering(now), { position: "right", format: "page-of", cover: false, annexes: "none" });
});

const conclusionId = sectionKeyToWorkspaceId("CONCLUSIONES");
const ordered = (ids: string[], annexes: string[] = []) => ids.map((id) => ({ id, ...(annexes.includes(id) ? { documentRole: "annex" as const } : {}) }));

test("A5: an annex left before the conclusion is among the chapters; sending the annexes last keeps every order", () => {
  const sections = ordered(["caratula", "fotos", "terreno", conclusionId, "anexoB"], ["fotos"]);
  assert.equal(annexesAmongChapters(sections), true);
  assert.deepEqual(withAnnexesLast(sections).map((section) => section.id), ["caratula", "terreno", conclusionId, "fotos", "anexoB"]);
  const fine = ordered(["caratula", "terreno", conclusionId, "fotos"], ["fotos"]);
  assert.equal(annexesAmongChapters(fine), false);
  assert.equal(withAnnexesLast(fine), fine, "nothing moves: the same sections");
  // A deleted annex does not print and does not count.
  assert.equal(annexesAmongChapters([{ ...sections[1], removed: true }, ...sections.filter((section) => section.id !== "fotos")]), false);
});

test("A5: the dialog of conclusion warns of an annex among the chapters and sends them to the end with one click", () => {
  const html = renderToStaticMarkup(<MisplacedAnnexesNotice misplaced={{ onMoveToEnd: () => undefined }} />);
  assert.match(html, /data-misplaced-annexes/);
  assert.match(html, /Enviar los anexos al final/);
  assert.equal(renderToStaticMarkup(<MisplacedAnnexesNotice misplaced={null} />), "");
});

test("A4: a valuation date before today is told in the dialog, with the button that moves it to today", () => {
  assert.equal(valuationDateBeforeToday({ fechaAvaluo: "2026-12-01" }, "2026-12-06"), "2026-12-01");
  assert.equal(valuationDateBeforeToday({ fechaAvaluo: "2026-12-06" }, "2026-12-06"), null);
  assert.equal(valuationDateBeforeToday({ fechaAvaluo: "" }, "2026-12-06"), null);
  const html = renderToStaticMarkup(<PastValuationDateNotice pastDate={{ date: "2026-12-01", today: "2026-12-06", onUseToday: () => undefined }} />);
  assert.match(html, /El avalúo tiene fecha anterior a hoy \(1 de diciembre de 2026\); no es posible concluirlo con esa fecha\. ¿Cambiarla al día de\s+hoy/);
  assert.match(html, /data-use-today[^>]*>[\s\S]*Cambiar la fecha a hoy/);
});

test("9.16.9: a bar dragged out of the way never leaves the window", () => {
  const box = { left: 100, top: 500, width: 300, height: 40 };
  const view = { width: 1200, height: 800 };
  assert.deepEqual(clampedOffset({ x: 0, y: 0 }, { x: 50, y: -200 }, box, view), { x: 50, y: -200 });
  // Too far up and left: it stops 8 px from the edge.
  assert.deepEqual(clampedOffset({ x: 0, y: 0 }, { x: -500, y: -900 }, box, view), { x: -92, y: -492 });
  // Already moved: the limits count from where it was born.
  assert.deepEqual(clampedOffset({ x: 20, y: 0 }, { x: 2000, y: 0 }, { ...box, left: 120 }, view), { x: 792, y: 0 });
});

test("9.16.12: the «Apuntes» are saved with the section by their storage key, read back checked, and say how many", () => {
  const notes = [
    { id: "n1", src: "/api/archivos/imagen?key=uploads%2F2026-12%2Fa.png", title: "Tabla de Caires" },
    { id: "n2", src: "uploads/2026-12/b.png" },
  ];
  assert.deepEqual(workingNotesForSave(notes), [
    { id: "n1", src: "uploads/2026-12/a.png", title: "Tabla de Caires" },
    { id: "n2", src: "uploads/2026-12/b.png" },
  ]);
  assert.deepEqual(readWorkingNotes([...notes, { id: "", src: "x" }, "basura"]), notes);
  assert.equal(readWorkingNotes([]), undefined);
  assert.equal(workingNotesLabel(notes), "Apuntes (2)");
  assert.equal(workingNotesLabel(undefined), "Apuntes");
  const stored = sectionMetadataFromContent({ workingNotes: notes });
  assert.deepEqual(hydrateSectionMetadata(stored).workingNotes, notes);
});

test("9.16.12: the save carries the notes, the API checks them, and a template never takes them", () => {
  const sections: AppSection[] = createInitialSections().map((section, index) => (index === 1 ? { ...section, workingNotes: [{ id: "n1", src: "uploads/x.png" }] } : section));
  const payload = buildSectionsPayload(sections);
  assert.deepEqual(payload[1].workingNotes, [{ id: "n1", src: "uploads/x.png" }]);
  assert.ok(saveFullValuationSchema.safeParse({ sections: [{ id: "terreno", workingNotes: [{ id: "n1", src: "uploads/x.png" }] }] }).success);
  assert.ok(!saveFullValuationSchema.safeParse({ sections: [{ id: "terreno", workingNotes: [{ id: "n1", src: "" }] }] }).success);
  const template = buildDocumentTemplate(sections, { includeData: true, includeImages: true, ownTexts: true });
  assert.ok(template.sections.every((section) => section.workingNotes === undefined));
  assert.deepEqual(sectionsWithWorkingNotes(sections).map((section) => [section.id, section.notes.length]), [[sections[1].id, 1]]);
});

test("9.16.12: the button at the head of the section says how many notes it has", () => {
  const html = renderToStaticMarkup(
    <WorkingNotesButton sectionTitle="Terreno" notes={[{ id: "n1", src: "uploads/x.png" }, { id: "n2", src: "uploads/y.png" }]} readOnly={false} canUpload onChange={() => undefined} />,
  );
  assert.match(html, /data-working-notes-count="2"/);
  assert.match(html, /Apuntes \(2\)/);
});

test("9.17.7: a note the appraiser left where the calculation used to write it follows it «Justo debajo»; his own text stays", () => {
  const written = generatedTable("motor-x-tabla", "Tabla", [textColumn("DATO")], [["a"]], { notes: [{ position: "table", text: "Nota del cálculo." }] });
  const source = sourceOf(written);
  assert.deepEqual(tableNotesOf(source, layoutOf(written)).map((note) => note.position), ["table"]);
  const moved = tableNotesOf(source, { notes: [{ key: "bottom||Nota del cálculo.", position: "bottom", text: "Nota del cálculo." }] });
  assert.deepEqual(moved.map((note) => [note.position, note.text]), [["table", "Nota del cálculo."]]);
  const edited = tableNotesOf(source, { notes: [{ key: "bottom||Nota del cálculo.", position: "bottom", text: "A mi modo.", edited: true }] });
  assert.deepEqual(edited.map((note) => note.text), ["A mi modo."], "edited, kept once and not written again");
});

const caratula: CaratulaFormData = {
  tituloInmueble: "Casa", numeroAvaluo: "VLO-0001", folio: "VLO-0001", direccionEmpresa: "", telefonoEmpresa: "", correoEmpresa: "",
  solicitante: "", propietario: "", objeto: "", proposito: "", firmas: [], valorTotal: "1000000", valorConLetra: "UN MILLÓN DE PESOS",
  fechaAvaluo: "2026-12-06", mesesVigencia: 6, fechaVigencia: "",
};
const letterhead: Letterhead = { name: "Despacho", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null };

test("9.16.12: the calculation memory ends with the «Apuntes» of every section, after the figures", () => {
  const memory = buildCalculationMemory({
    sections: createInitialSections(),
    calculations: { markets: [], cost: null, income: null, machinery: null, conclusion: null },
    stored: [],
    folio: "VLO-0001",
    valuationDate: "2026-12-06",
    firmName: "Despacho",
    concluded: false,
    generatedAt: new Date("2026-12-06T18:00:00Z"),
  });
  const render = (workingNotes?: Parameters<typeof CalculationMemoryDocument>[0]["workingNotes"]) => renderToStaticMarkup(
    <CalculationMemoryDocument caratula={caratula} headerImage={null} letterhead={letterhead} memory={memory} propertyKind="casa" workingNotes={workingNotes} />,
  );
  const html = render([{ id: "terreno", title: "Terreno", notes: [{ id: "n1", src: "/uploads/x.png", title: "Tabla de Caires" }] }]);
  assert.match(html, /data-memory-working-notes[\s\S]*Terreno[\s\S]*src="\/uploads\/x\.png"[\s\S]*Tabla de Caires/);
  assert.match(html, /href="#memoria-apuntes">Apuntes<\/a> \(1\)/, "in the index too");
  assert.ok(html.lastIndexOf("data-memory-working-notes") > html.indexOf("data-memory-index"));
  assert.doesNotMatch(render(), /data-memory-working-notes/);
});

test("9.16.7: a concept hidden in the dictamen («Ocultar en el dictamen», a formula too) is saved so and read back hidden", () => {
  const sections = createInitialSections();
  const at = sections.findIndex((section) => section.blocks.length > 0);
  const hiddenFormula = { id: "f1", label: "t/T", value: "=A1/B1", enabled: false, type: "paragraph" as const };
  const shown = { id: "c1", label: "Uso", value: "Habitacional", enabled: true };
  const withConcepts = sections.map((section, index) => (index !== at ? section : {
    ...section,
    blocks: [{ ...section.blocks[0], concepts: [hiddenFormula, shown] }, ...section.blocks.slice(1)],
  }));
  const [first, second] = buildSectionsPayload(withConcepts)[at].blocks[0].concepts;
  assert.equal((first as { hidden?: boolean }).hidden, true);
  assert.equal((second as { hidden?: boolean }).hidden, undefined);
  assert.equal(hydrateConceptMetadata(first).enabled, false);
  assert.equal(hydrateConceptMetadata(second).enabled, true);
  // A concept saved before with `enabled: false` keeps printing, as it always did.
  assert.equal(hydrateConceptMetadata({ enabled: false }).enabled, true);
});
