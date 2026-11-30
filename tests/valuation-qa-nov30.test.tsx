/**
 * QA of integra/nov30 (30 Nov 2026): B2, B4, B10, B11 and the pair of
 * subbloques with one left.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { conclusionesSection } from "../src/features/valuations/sections/conclusiones";
import { indirectosSection } from "../src/features/valuations/sections/indirectos";
import { withOpeningSigners } from "../src/features/valuations/calculation/conclusion-document";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { rateChangeText } from "../src/features/valuations/components/calculation/income-calculation-panel";
import { sectionFlowItems } from "../src/features/valuations/components/report-preview";
import { previewGroupIds } from "../src/features/valuations/components/workspace/model/preview-follow";
import type { Apartado, AppSection, Block, Concept } from "../src/features/valuations/model";
import { sectionPrintsNothing } from "../src/features/valuations/services/hidden-content";
import { printableSectionGroups } from "../src/features/valuations/services/printable-sections";
import { describeSaveConflict, saveConflictOf, saveMarkOf } from "../src/features/valuations/services/save-marks";
import { inSaveOrder, saveMark, setSaveMark } from "../src/lib/save-marks-client";

const concept = (id: string, value = "x"): Concept => ({ id, label: "Dato", value, enabled: true });
const block = (id: string, extra: Partial<Block> = {}): Block => ({
  id, title: id.toUpperCase(), sectionLabel: "", enabled: true, concepts: [concept(`${id}-c`)], images: [], tables: [], apartados: [], ...extra,
} as Block);
const section = (id: string, blocks: Block[], extra: Partial<AppSection> = {}): AppSection => ({ id, label: "", title: id, enabled: true, blocks, ...extra }) as AppSection;
const emptyIndirectos = (extra: Partial<AppSection> = {}) => ({ ...structuredClone(indirectosSection), enabled: true, ...extra }) as AppSection;
const groups = (sections: AppSection[], options = {}) => printableSectionGroups(sections, options).map((group) => group.map((item) => item.id));

/* ── B2 ─────────────────────────────────────────────────────────── */

test("B2: the conclusion continues the section before though an empty INDIRECTOS that starts on a new page is between them", () => {
  const sections = [
    section("caratula", [block("portada")]),
    section("factHomologacion", [block("factores")]),
    emptyIndirectos({ pageBreak: "new-page" }),
    section("conclusiones", [block("valor")], { pageBreak: "continue" }),
  ];
  assert.deepEqual(groups(sections), [["caratula"], ["factHomologacion", "conclusiones"]]);
  assert.deepEqual(previewGroupIds(sections, "conclusiones"), ["factHomologacion", "conclusiones"], "the preview beside the editor too");
  // With something written it prints, and what it says holds.
  const written = emptyIndirectos({ pageBreak: "new-page" });
  written.blocks = [block("indirectos-escrito")];
  assert.deepEqual(groups([sections[0], sections[1], written, sections[3]]), [["caratula"], ["factHomologacion"], ["indirectos", "conclusiones"]]);
  // A dictamen concluded before keeps its pages.
  assert.deepEqual(groups(sections, { printVersion: 1 }), [["caratula"], ["factHomologacion"], ["indirectos", "conclusiones"]]);
});

test("B2: hidden, empty or out of the report, first, last or several: never between two that continue", () => {
  const a = section("terreno", [block("a")]);
  const b = section("construccion", [block("b")], { pageBreak: "continue" });
  const hidden = section("consideraciones", [block("h")], { enabled: false, pageBreak: "new-page" });
  const allHidden = section("fotosSujeto", [block("h2", { enabled: false })], { pageBreak: "new-page" });
  const hiddenConcepts = section("croquisComparables", [block("h3", { concepts: [{ ...concept("k"), enabled: false }] })], { pageBreak: "new-page" });
  const noBlocks = section("custom-1", [], { pageBreak: "new-page" });
  const leftOut = section("costos", [block("motor-costos-enfoque")], { excludedFromReport: ["costos"], pageBreak: "new-page" });
  for (const between of [hidden, allHidden, hiddenConcepts, noBlocks, leftOut, emptyIndirectos({ pageBreak: "new-page" })]) {
    assert.deepEqual(groups([a, between, b]), [["terreno", "construccion"]], between.id);
  }
  assert.deepEqual(groups([a, hidden, allHidden, noBlocks, b]), [["terreno", "construccion"]], "several in a row");
  assert.deepEqual(groups([emptyIndirectos(), a, b]), [["terreno", "construccion"]], "first");
  assert.deepEqual(groups([a, b, emptyIndirectos({ pageBreak: "continue" })]), [["terreno", "construccion"]], "last");
  assert.deepEqual(groups([section("caratula", [block("p")]), emptyIndirectos(), b]), [["caratula"], ["construccion"]], "never onto the carátula");
  // The notice of an unaccredited issuer prints in its sections though they are empty.
  const empty = section("consideraciones", [], {});
  assert.deepEqual(groups([a, empty, b], { unaccreditedNotice: true }).flat().includes("consideraciones"), true);
});

test("B2: what is taken as printing nothing has nothing to lay out, and the other way around", () => {
  const cases = [
    emptyIndirectos(), section("indirectos", [block("x")]), section("custom-2", []), section("custom-3", [block("t", { concepts: [], title: "SOLO TÍTULO" })]),
    section("custom-4", [block("t", { concepts: [], title: "" })]), section("custom-5", [block("t", { concepts: [], titleHidden: true })]), section("custom-6", [block("e", { concepts: [concept("k", "")] })]),
  ];
  for (const item of cases) assert.equal(sectionPrintsNothing(item), sectionFlowItems(item).length === 0, JSON.stringify(item.blocks.map((entry) => entry.title)));
});

/* ── One of a pair left ─────────────────────────────────────────── */

test("a subbloque whose pair was deleted, hidden or prints nothing takes the width of the page", () => {
  const apartado = (id: string, extra: Partial<Apartado> = {}): Apartado => ({ id, title: id, enabled: true, concepts: [concept(`${id}-c`)], images: [], tables: [], ...extra }) as Apartado;
  const blockFlow = { version: 2, rows: [{ id: "r", items: [{ type: "apartado", apartadoId: "uno" }, { type: "apartado", apartadoId: "dos" }] }] } as Block["blockFlow"];
  const html = (apartados: Apartado[]) => renderToStaticMarkup(createElement(PrintVersionProvider, { version: 2 } as Parameters<typeof PrintVersionProvider>[0],
    createElement(Fragment, null, ...documentBlockFlowItems(block("b", { concepts: [], apartados, blockFlow })).map((item) => createElement("div", { key: item.id }, item.node)))));
  assert.match(html([apartado("uno"), apartado("dos")]), /grid-cols-2/);
  for (const left of [[apartado("uno")], [apartado("uno"), apartado("dos", { enabled: false })], [apartado("uno", { enabled: false }), apartado("dos")]]) {
    const markup = html(left);
    assert.doesNotMatch(markup, /grid-cols-2/);
  }
});

/* ── B4 ─────────────────────────────────────────────────────────── */

test("B4: a save based on an older state is said, with who and when; a tab never conflicts with itself", () => {
  const mark = { n: 5, tab: "B", userId: 2, at: "2026-11-30T16:52:00.000Z" };
  const configuration = { decimals: 4, guardados: { DOCUMENTO: mark, COSTOS: { n: "x" } } };
  assert.deepEqual(saveMarkOf(configuration, "DOCUMENTO"), mark);
  assert.equal(saveMarkOf(configuration, "COSTOS"), null);
  assert.equal(saveMarkOf(null, "DOCUMENTO"), null);
  const sent = { key: "DOCUMENTO", tab: "A", base: 4, userId: 1 };
  const conflict = { ...saveConflictOf(mark, sent)!, name: "Ana Inventada" };
  assert.deepEqual(conflict, { key: "DOCUMENTO", mark: 5, name: "Ana Inventada", sameUser: false, at: mark.at });
  assert.match(describeSaveConflict(conflict, new Date("2026-11-30T18:00:00.000Z")), /^Ana Inventada guardó el documento hoy a las 10:52/);
  assert.match(describeSaveConflict(conflict, new Date("2026-12-02T18:00:00.000Z")), /el 30\/11\/2026/);
  assert.equal(saveConflictOf(mark, { ...sent, base: 5 }), null, "it has seen it: «Guardar lo mío de todos modos» sends that base");
  assert.equal(saveConflictOf(mark, { ...sent, tab: "B" }), null, "its own");
  assert.equal(saveConflictOf(mark, { ...sent, base: null }), null, "a client that says no base saves as always");
  assert.equal(saveConflictOf(null, sent), null);
  const own = { ...saveConflictOf(mark, { ...sent, userId: 2 })!, name: "" };
  assert.match(describeSaveConflict({ ...own, key: "INGRESOS" }), /^Guardaste el enfoque de ingresos desde otra pestaña/);
});

test("B4: the saves of a part go one after the other, each based on the mark before", async () => {
  const order: string[] = [];
  const run = (name: string, ms: number) => inSaveOrder("v", "INGRESOS", async () => {
    order.push(`${name}:${saveMark("v", "INGRESOS")}`);
    await new Promise((resolve) => setTimeout(resolve, ms));
    setSaveMark("v", "INGRESOS", (saveMark("v", "INGRESOS") ?? 0) + 1);
  });
  setSaveMark("v", "INGRESOS", 3);
  await Promise.all([run("uno", 20), run("dos", 1)]);
  assert.deepEqual(order, ["uno:3", "dos:4"]);
  setSaveMark("v", "INGRESOS", 1, { onlyFirst: true });
  assert.equal(saveMark("v", "INGRESOS"), 5, "a read of the sync does not move what the panel is based on");
  await assert.rejects(inSaveOrder("v", "COSTOS", () => Promise.reject(new Error("x"))));
  assert.equal(await inSaveOrder("v", "COSTOS", () => Promise.resolve("sigue")), "sigue");
});

/* ── B10 and B11 ────────────────────────────────────────────────── */

test("B10: counting the rows in the calculation says the rate it changes", () => {
  assert.equal(rateChangeText(0.084286, 0.09), "Los renglones cuentan en el cálculo: la tasa resultante pasó de 8.4286 % a 9.0000 %.");
  assert.match(rateChangeText(0.09, 0.09), /sigue en 9\.0000 %/);
});

test("B11: a new valuation of a firm with signers opens with each signature in its place, so opening changes nothing", () => {
  const signers = [{ id: "f1", name: "Ing. Uno", cedula: "1", role: "" }, { id: "f2", name: "Arq. Dos", cedula: "2", role: "" }];
  const opened = withOpeningSigners([structuredClone(conclusionesSection)], signers);
  assert.notDeepEqual(opened[0], conclusionesSection);
  assert.equal(withOpeningSigners(opened, signers)[0], opened[0], "the sync of the editor finds nothing to change");
  const none = [structuredClone(conclusionesSection)];
  assert.equal(withOpeningSigners(none, []), none);
});
