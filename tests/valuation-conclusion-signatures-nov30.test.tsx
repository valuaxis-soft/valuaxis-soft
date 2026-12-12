/**
 * Video 8.16 of Álvaro (30 Nov 2026): «CONCLUSIÓN» of the carátula as a
 * subbloque, contradictory figures, the chart beside the values, the rows of
 * the editor as they print, texts pasted with blank lines, signatures apart
 * and the legend of software and AI tools. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  CONCLUSION_KEYS,
  conclusionValues,
  summaryRowFigure,
  withConceptValues,
  withSharedValuesSettled,
  withSummaryRowConcepts,
} from "../src/features/valuations/calculation/conclusion-document";
import { conclusionInput, type ConclusionCalculationDto } from "../src/features/valuations/calculation/conclusion-types";
import { CaratulaConclusionModule } from "../src/features/valuations/components/caratula-preview-modules";
import { pairedChartColumns } from "../src/features/valuations/components/document-block-renderer";
import { DocumentThemeProvider } from "../src/features/valuations/components/document-theme";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { SectionDocument } from "../src/features/valuations/components/report-preview";
import { concludeValue } from "../src/features/valuations/engine/conclusion";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { AI_TOOLS_LEGEND } from "../src/features/valuations/legal-notices";
import { apartadoMetadataFromContent, hydrateApartadoMetadata } from "../src/features/valuations/metadata";
import type { Apartado, AppSection, Block, CaratulaFormData, Concept, ValuationMeta } from "../src/features/valuations/model";
import { conclusionesSection } from "../src/features/valuations/sections/conclusiones";
import { aiToolsLegendPlace, aiToolsLegendTarget, sectionWithAiToolsLegend } from "../src/features/valuations/services/ai-tools-legend";
import { resolveBlockFlowV2 } from "../src/features/valuations/services/block-flow";
import { conclusionMismatches } from "../src/features/valuations/services/conclusion-mismatches";
import { resolveContentLayout, withOwnRowConcepts } from "../src/features/valuations/services/content-layout";
import {
  linkedToSigner,
  printedSignatures,
  signatureConcept,
  signerEntries,
  withSignatureRow,
  withSignatureSeparated,
  withSignerValues,
} from "../src/features/valuations/services/document-signers";
import { LAYOUT_STEPS, refreshDocumentLayout, revertLayoutRefresh } from "../src/features/valuations/services/layout-refresh";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { cleanText, hasTextToClean } from "../src/features/valuations/services/text-cleanup";
import { parseSignatures, withSignatureIds } from "../src/features/valuations/services/valuation-signatures";

const FIRMAS = [
  { name: "Ing. Persona Inventada Uno", cedula: "11112222", role: "Perito valuador" },
  { name: "Arq. Persona Inventada Dos", cedula: "33334444", role: "", specialty: "Maestría en Valuación" },
];

const calculation: ConclusionCalculationDto = {
  values: { costos: 8510000, mercado: 8260000, ingresos: 3670000 },
  marketSource: "INMUEBLE_VENTA",
  method: { kind: "single", approach: "mercado" },
  justification: null,
  configured: true,
  locked: false,
  summaryRows: [
    { source: "mercado-inmuebles", label: "Valor por enfoque de mercado" },
    { source: "ingresos", label: "Valor por enfoque de ingresos" },
    { source: "costos", label: "Valor por enfoque de costos" },
  ],
  available: { "mercado-inmuebles": 8260000, ingresos: 3670000, costos: 8510000 },
};

const concept = (id: string, label: string, value = "", extra: Partial<Concept> = {}): Concept => ({ id, label, value, enabled: true, ...extra });
const apartado = (id: string, title: string, concepts: Concept[], extra: Partial<Apartado> = {}): Apartado => ({ id, title, enabled: true, concepts, tables: [], images: [], ...extra });
const block = (id: string, title: string, extra: Partial<Block> = {}): Block => ({ id, title, sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra });
const section = (id: string, blocks: Block[], extra: Partial<AppSection> = {}): AppSection => ({ id, label: "", title: id.toUpperCase(), sourceFile: "", enabled: true, required: true, blocks, ...extra });

const conclusionSection = (summary: Concept[], value: Concept[], extra: Block[] = []) => section("conclusiones", [
  block("b1", "RESUMEN DE VALORES", { apartados: [apartado("res", "RESUMEN DE VALORES", summary), apartado("graf", "GRÁFICA DE VALORES", [], { valueChart: true })] }),
  block("b2", "CONCLUSIÓN DE VALOR", { apartados: [apartado("val", "VALOR CONCLUIDO", value)] }),
  ...extra,
]);

const caratula = (extra: Partial<CaratulaFormData> = {}) => ({
  tituloInmueble: "Casa", numeroAvaluo: "", folio: "", direccionEmpresa: "", telefonoEmpresa: "", correoEmpresa: "", solicitante: "", propietario: "", objeto: "", proposito: "",
  firmas: FIRMAS, valorTotal: "8260000", valorConLetra: "(OCHO MILLONES DOSCIENTOS SESENTA MIL PESOS 00/100 M.N.)", fechaAvaluo: "", mesesVigencia: null, fechaVigencia: "", ...extra,
}) as CaratulaFormData;

/* ── 1. The carátula's «CONCLUSIÓN» ─────────────────────────────── */

const caratulaConclusion = (version: number) => renderToStaticMarkup(createElement(PrintVersionProvider, { version }, 
  <DocumentThemeProvider variant="caratula">
    <CaratulaConclusionModule blocks={[block("caratula-conclusion", "CONCLUSION")]} caratula={caratula()} meta={{ propertyKind: "casa" } as ValuationMeta} />
  </DocumentThemeProvider>));

test("00:00–00:35: «CONCLUSIÓN» of the carátula prints as a subbloque's title, with its rule and no fill; a concluded one keeps its bar", () => {
  const now = caratulaConclusion(CURRENT_PRINT_VERSION);
  assert.match(now, /<h3[^>]*data-title-style="subblock"[^>]*>CONCLUSIÓN<\/h3>/);
  assert.match(now, /after:border-b-2/);
  const heading = now.match(/<h3[^>]*data-title-style="subblock"[^>]*>/)![0];
  assert.doesNotMatch(heading, /bg-\[var\(--caratula-dark-blue/);
  assert.match(caratulaConclusion(1), /<h2[^>]*data-title-style="filled"[^>]*>CONCLUSIÓN<\/h2>/);
});

/* ── 2. Contradictory figures ───────────────────────────────────── */

const hisConclusion = () => conclusionSection(
  [
    concept("conclusion-resumen-1", "Valor por enfoque de mercado", "8260000.00", { type: "currency", valueFormat: "mxn" }),
    concept("conclusion-resumen-2", "Valor por enfoque de ingresos", "3670000.00", { type: "currency", valueFormat: "mxn" }),
    concept("conclusion-resumen-3", "Valor por enfoque de costos", "8530000.00", { type: "currency", valueFormat: "mxn", calculationUnlinked: true }),
  ],
  [
    concept("v1", "Valor concluido", "8260000.00", { type: "currency", valueFormat: "mxn", calculationKey: CONCLUSION_KEYS.value, calculationUnlinked: true }),
    concept("v2", "Valor concluido con letra", "(OCHO MILLONES QUINIENTOS TREINTA MIL PESOS 00/100 M.N.)", { calculationKey: CONCLUSION_KEYS.words, calculationUnlinked: true }),
  ],
);
const sync = (target: AppSection, dto = calculation) =>
  withConceptValues(withSummaryRowConcepts(target, dto), conclusionValues(dto, concludeValue(conclusionInput(dto), DEFAULT_ENGINE_CONFIG)));
const conceptsOf = (target: AppSection) => target.blocks.flatMap((item) => [...item.concepts, ...item.apartados.flatMap((sub) => sub.concepts)]);
const valueOf = (target: AppSection, id: string) => conceptsOf(target).find((item) => item.id === id)?.value;
const relink = (target: AppSection, id: string): AppSection => ({
  ...target,
  blocks: target.blocks.map((item) => ({ ...item, apartados: item.apartados.map((sub) => ({ ...sub, concepts: sub.concepts.map((each) => (each.id === id ? { ...each, calculationUnlinked: undefined } : each)) })) })),
});

test("08:55–09:30: the unlinked figures that contradict the calculation are listed, and only those; linked again, every amount agrees", () => {
  const synced = sync(hisConclusion());
  assert.equal(valueOf(synced, "conclusion-resumen-3"), "8530000.00", "what he wrote stays until he links it again");
  const listed = conclusionMismatches([synced], caratula(), calculation);
  assert.deepEqual(listed.map((item) => item.conceptId), ["conclusion-resumen-3", "v2"], "the concluded value, unlinked with the same figure, is no contradiction");
  assert.match(listed[0].text, /dice \$8,530,000\.00; el cálculo da \$8,510,000\.00\.$/);
  assert.match(listed[1].text, /OCHO MILLONES DOSCIENTOS SESENTA MIL PESOS/);

  const linked = sync(["conclusion-resumen-3", "v1", "v2"].reduce(relink, synced));
  assert.equal(valueOf(linked, "conclusion-resumen-3"), "8510000.00");
  assert.equal(valueOf(linked, "v1"), "8260000.00");
  assert.equal(valueOf(linked, "v2"), "(OCHO MILLONES DOSCIENTOS SESENTA MIL PESOS 00/100 M.N.)");
  assert.deepEqual(conclusionMismatches([linked], caratula(), calculation), []);
});

test("the words still linked read the value written by hand; other words are listed, and so is a carátula with another value", () => {
  const written = sync(relink(hisConclusion(), "v2"));
  const byHand: AppSection = { ...written, blocks: written.blocks.map((item) => ({ ...item, apartados: item.apartados.map((sub) => ({ ...sub, concepts: sub.concepts.map((each) => (each.id === "v1" ? { ...each, value: "$8,500,000.00" } : each)) })) })) };
  const next = sync(byHand);
  assert.equal(valueOf(next, "v2"), "(OCHO MILLONES QUINIENTOS MIL PESOS 00/100 M.N.)");
  const texts = conclusionMismatches([next], caratula(), calculation).map((item) => item.text);
  assert.ok(texts.some((text) => /«Valor concluido» dice/.test(text)));
  assert.ok(texts.some((text) => /La carátula imprime \$8,260,000\.00 y la conclusión \$8,500,000\.00/.test(text)));
  assert.ok(!texts.some((text) => /con letra» dice/.test(text)), "the words agree with the printed value");
  assert.equal(conclusionMismatches([next], caratula(), null).filter((item) => item.conceptId).length, 0, "without a calculation nothing is compared with it");
});

test("the panel lists each value with the figure it prints", () => {
  assert.equal(summaryRowFigure({}, "ingresos", 3674000), 3674000, "as its approach printed it");
  assert.equal(summaryRowFigure({}, "regresion", 3674000), 3670000);
  assert.equal(summaryRowFigure({}, "ingresos", null), null);
});

test("two values the calculation fills stop sharing a datum when they differ; the others that share it take it", () => {
  const shared = section("conclusiones", [block("b", "B", { concepts: [
    concept("m", "Mercado", "8260000.00", { calculationKey: CONCLUSION_KEYS.mercado, valueKey: "k" }),
    concept("v", "Valor concluido", "8510000.00", { calculationKey: CONCLUSION_KEYS.value, valueKey: "k" }),
    concept("o", "Copia", "1", { valueKey: "k" }),
  ] })]);
  const [settled] = withSharedValuesSettled([shared], (_section, item) => Boolean(item.calculationKey));
  assert.equal(conceptsOf(settled)[1].valueKey, undefined);
  assert.equal(conceptsOf(settled)[1].value, "8510000.00");
  assert.equal(conceptsOf(settled)[2].value, "8260000.00");
  assert.equal(withSharedValuesSettled([settled], (_section, item) => Boolean(item.calculationKey))[0], settled, "idempotent");
});

/* ── 3 and 4. The chart beside the values; the rows as they print ── */

test("09:49: the chart and the resumen share their row, the chart at the left; side by side already, they stay; it is undone", () => {
  const step = LAYOUT_STEPS.filter((item) => item.id === "conclusion-chart-beside");
  const before = [sync(hisConclusion())];
  const { sections, changes } = refreshDocumentLayout(before, step);
  const rows = resolveBlockFlowV2(sections[0].blocks[0])!.rows.map((row) => row.items.map((item) => (item.type === "apartado" ? item.apartadoId : item.rowId)));
  assert.deepEqual(rows, [["graf", "res"]]);
  assert.equal(refreshDocumentLayout(sections, step).changes.length, 0, "idempotent");
  assert.deepEqual(resolveBlockFlowV2(revertLayoutRefresh(sections, changes)[0].blocks[0])!.rows.length, 2);
  const his = before.map((item) => ({ ...item, blocks: item.blocks.map((each, index) => (index ? each : { ...each, blockFlow: { version: 2 as const, rows: [{ id: "x", items: [{ type: "apartado" as const, apartadoId: "res" }, { type: "apartado" as const, apartadoId: "graf" }] }] } })) }));
  assert.equal(refreshDocumentLayout(his, step).changes.length, 0, "his own order stays");
});

test("12:51: the chart takes its size and the values the rest; its size is saved", () => {
  const [res, graf] = hisConclusion().blocks[0].apartados;
  assert.equal(pairedChartColumns(graf, res), "42% minmax(0, 1fr)");
  assert.equal(pairedChartColumns(res, { ...graf, valueChartWidth: 80 }), "minmax(0, 1fr) 50%", "never more than half the page beside them");
  assert.equal(pairedChartColumns({ ...graf, enabled: false }, res), "minmax(0, 1fr)", "hidden, the values take the page");
  assert.equal(pairedChartColumns(res, res), null);
  const stored = apartadoMetadataFromContent({ enabled: true, valueChart: true, valueChartWidth: 46 } as never);
  assert.equal(hydrateApartadoMetadata(stored).valueChartWidth, 46);
});

test("10:25: the values of the resumen, the concluded value and its words keep a row each in the editor, as they print", () => {
  const sub = apartado("a", "A", [
    concept("conclusion-resumen-1", "Mercado"), concept("conclusion-resumen-2", "Ingresos"),
    concept("v1", "Valor", "", { calculationKey: CONCLUSION_KEYS.value }), concept("v2", "Letra", "", { calculationKey: CONCLUSION_KEYS.words }),
    concept("x", "Otro"), concept("y", "Otro más"),
  ]);
  const layout = resolveContentLayout(sub);
  assert.deepEqual(layout.rows.map((row) => row.columns.map((column) => column.items[0].id)), [["conclusion-resumen-1"], ["conclusion-resumen-2"], ["v1"], ["v2"], ["x", "y"]]);
  // Dropped beside another one, stored and read again: one per row, and no row repeats its id.
  const dropped = { version: 2 as const, rows: [
    { id: "r-0", columns: [{ id: "c1", items: [{ type: "concept" as const, id: "conclusion-resumen-2" }] }, { id: "c2", items: [{ type: "concept" as const, id: "conclusion-resumen-1" }] }] },
    { id: "r-0-own-1", columns: [{ id: "c3", items: [{ type: "concept" as const, id: "v1" }] }, { id: "c4", items: [{ type: "concept" as const, id: "v2" }] }] },
  ] };
  const ids = withOwnRowConcepts(sub.concepts, dropped).rows.map((row) => row.id);
  assert.equal(new Set(ids).size, 4);
});

/* ── 6. Text cleanup ────────────────────────────────────────────── */

test("13:05–14:40: «Quitar espacios y renglones de más» leaves one space, no blank lines and nothing after the last letter", () => {
  assert.equal(cleanText("  No tengo  interés  presente.   \r\n\r\n\r\n   Segundo\trenglón    \n\n"), "No tengo interés presente.\nSegundo renglón");
  assert.equal(cleanText("sin punto final    "), "sin punto final");
  assert.equal(cleanText("<b>Texto  en negrita   </b>\n\n<i> otro </i>"), "<b>Texto en negrita</b>\n<i>otro</i>", "its bold and italic stay");
  const clean = "Ya limpio.\nDos renglones.";
  assert.equal(cleanText(clean), clean);
  for (const type of ["text", "longText", "paragraph"] as const) assert.equal(hasTextToClean({ type, value: "a  b" }), true, type);
  assert.equal(hasTextToClean({ type: "currency", value: "1  0" }), false);
  assert.equal(hasTextToClean({ type: "paragraph", value: clean }), false);
});

/* ── 7. Signatures ──────────────────────────────────────────────── */

const oldSignatures = () => conclusionSection([], [], [block("b3", "FIRMAS", { concepts: [
  concept("f1", "Valuador", "Ing. Persona Inventada Uno, Arq. Persona Inventada Dos", { calculationKey: CONCLUSION_KEYS.signerName }),
  concept("f2", "Cédula profesional", "11112222, 33334444", { calculationKey: CONCLUSION_KEYS.signerCedula }),
  concept("f3", "Registro", "R-1"),
] })]);

test("14:48: two valuers in one concept become one signature each, side by side; by hand, they stay; it is undone", () => {
  const step = LAYOUT_STEPS.filter((item) => item.id === "conclusion-signatures");
  const { sections, changes } = refreshDocumentLayout([oldSignatures()], step);
  const signed = withSignerValues(sections[0], FIRMAS);
  const firmas = signed.blocks[2];
  assert.deepEqual(firmas.concepts.map((item) => [item.label, item.value]), [["Firma", FIRMAS[0].name], ["Firma", FIRMAS[1].name], ["Registro", "R-1"]]);
  const row = resolveContentLayout(firmas).rows[0];
  assert.equal(row.columns.length, 2, "in the same row, to be moved apart");
  assert.equal(withSignerValues(signed, FIRMAS), signed, "nothing changed: the same section");
  const reverted = revertLayoutRefresh([signed], changes)[0].blocks[2];
  assert.deepEqual(reverted.concepts.map((item) => item.id).sort(), ["f1", "f2", "f3"]);

  const byHand = oldSignatures();
  byHand.blocks[2].concepts[0].calculationUnlinked = true;
  assert.equal(refreshDocumentLayout([byHand], step).changes.length, 0);
  // With one signer it follows the list; a second one gets his own later.
  const one = withSignerValues(sections[0], FIRMAS.slice(0, 1)).blocks[2];
  assert.equal(one.concepts.filter((item) => item.label === "Firma").length, 1);
});

test("16:48: deleted, a signature comes back with «Agregar → Firma»; it follows its signer when the list is reordered or corrected", () => {
  const ids = withSignatureIds(FIRMAS);
  assert.deepEqual(ids.map((item) => item.id), ["f1", "f2"]);
  const added = signatureConcept("nueva", "f2", FIRMAS);
  assert.equal(added.value, FIRMAS[1].name);
  const container = withSignatureRow(apartado("val", "VALOR", []), [added]);
  assert.deepEqual(container.concepts, [added]);
  const reordered = [ids[1], { ...ids[0] }];
  assert.equal(printedSignatures(added, reordered)[0].cedula, "33334444");
  const target = section("conclusiones", [block("b", "B", { concepts: [added] })]);
  assert.equal(conceptsOf(withSignerValues(target, [ids[0], { ...ids[1], name: "Arq. Corregida" }]))[0].value, "Arq. Corregida");
  // No longer in the carátula: it prints nothing, nobody else signs in its place.
  assert.equal(conceptsOf(withSignerValues(target, [ids[0]]))[0].value, "");
  assert.deepEqual(printedSignatures(added, [ids[0]]), []);
  // The ids are kept when saved.
  const parsed = parseSignatures(ids);
  assert.ok(parsed.ok && parsed.value[1].id === "f2");
  // One for all of them, separated.
  const joint = signatureConcept("todas", "all", FIRMAS);
  const [apart] = withSignatureSeparated([section("conclusiones", [block("b", "B", { concepts: [joint] })])], "todas", FIRMAS);
  assert.deepEqual(conceptsOf(apart).map((item) => item.value), FIRMAS.map((item) => item.name));
});

test("15:54: name, cédula, especialidad and cargo of each signer are found to link a concept with them", () => {
  const entries = signerEntries(FIRMAS);
  assert.deepEqual(entries.map((item) => item.value), ["Ing. Persona Inventada Uno", "11112222", "Perito valuador", "Arq. Persona Inventada Dos", "33334444", "Maestría en Valuación"]);
  const specialty = entries.find((item) => item.label.startsWith("Especialidad"))!;
  const linked = linkedToSigner(concept("x", "Mi dato", "antes", { valueKey: "k", formula: {} as never }), specialty.key, FIRMAS);
  assert.deepEqual([linked.label, linked.value, linked.valueKey, linked.formula], ["Mi dato", "Maestría en Valuación", undefined, undefined]);
  const datos = section("datos", [block("b", "B", { concepts: [linked] })]);
  assert.equal(conceptsOf(withSignerValues(datos, [FIRMAS[0], { ...FIRMAS[1], specialty: "Otra" }]))[0].value, "Otra", "in any section");
  const byHand = section("datos", [block("b", "B", { concepts: [{ ...linked, value: "a mano", calculationUnlinked: true }] })]);
  assert.equal(conceptsOf(withSignerValues(byHand, FIRMAS))[0].value, "a mano");
});

const print = (target: AppSection, data = caratula()) => renderToStaticMarkup(createElement(SectionDocument, {
  caratula: data, letterhead: { name: "Despacho", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null }, meta: { propertyKind: "casa" } as ValuationMeta, section: target, principalCoverImage: null,
}));

test("a signature prints the carátula's format where it is; in the carátula nobody signs twice", () => {
  const html = print(section("conclusiones", [block("b", "FIRMAS", { concepts: [signatureConcept("s", "f2", FIRMAS)] })]));
  assert.match(html, /data-document-signature="signature:f2"/);
  assert.match(html, /Cédula profesional: 33334444/);
  assert.match(html, /Maestría en Valuación/);
  assert.ok(!html.includes(FIRMAS[0].name));
  const cover = print(section("caratula", [block("propio", "DATOS", { concepts: [signatureConcept("s", "f2", FIRMAS)] })]));
  assert.equal(cover.split(FIRMAS[1].name).length - 1, 1);
  assert.equal(cover.split(FIRMAS[0].name).length - 1, 1);
  const missing = conclusionMismatches([section("conclusiones", [block("b", "FIRMAS", { concepts: [signatureConcept("s", "f2", FIRMAS)] })])], caratula({ valorTotal: "" }), null);
  assert.match(missing[0].text, /Persona Inventada Uno firma en la carátula y no en la conclusión/);
});

/* ── 8. The legend of software and AI tools ─────────────────────── */

const declarations = () => [
  section("caratula", [], { aiToolsLegend: true }),
  section("consideraciones", [block("c", "CONSIDERACIONES", { apartados: [apartado("com", "COMENTARIOS GENERALES, SUPUESTOS Y CONDICIONES LIMITANTES DEL AVALÚO", [concept("c1", "1", "Uno."), concept("c2", "2", "Dos."), concept("c3", "3")])] })]),
  section("conclusiones", [block("d", "CONSIDERACIONES PREVIAS", { apartados: [apartado("decl", "DECLARACIONES, SUPUESTOS Y CONDICIONES LIMITANTES.", [concept("d1", "", "Verdadero.", { type: "paragraph" })])] }), block("z", "CONCLUSIÓN DE VALOR", {})]),
];

test("17:35: the legend is one more item of the declarations, its text literal; numbered in a numbered list; never on the carátula", () => {
  const sections = declarations();
  const place = aiToolsLegendPlace(sections, CURRENT_PRINT_VERSION);
  assert.deepEqual(place, { sectionId: "conclusiones", blockId: "d", apartadoId: "decl", legend: AI_TOOLS_LEGEND });
  const printed = sectionWithAiToolsLegend(sections[2], place);
  const items = printed.blocks[0].apartados[0].concepts;
  assert.deepEqual([items.at(-1)!.type, items.at(-1)!.value], ["paragraph", AI_TOOLS_LEGEND]);
  assert.match(print(printed), new RegExp(AI_TOOLS_LEGEND));
  assert.equal(sections[2].blocks[0].apartados[0].concepts.length, 1, "nothing is written in the valuation");
  assert.ok(!print(sections[0]).includes(AI_TOOLS_LEGEND));

  const onlyComments = [sections[0], sections[1], section("conclusiones", [block("z", "CONCLUSIÓN DE VALOR", {})])];
  const numbered = sectionWithAiToolsLegend(onlyComments[1], aiToolsLegendTarget(onlyComments));
  assert.deepEqual(numbered.blocks[0].apartados[0].concepts.at(-1)!.label, "3", "after the last one that prints");
  assert.deepEqual(aiToolsLegendTarget([section("conclusiones", [block("z", "CONCLUSIÓN DE VALOR", {})])]), { sectionId: "conclusiones", blockId: "z" });
  assert.equal(aiToolsLegendPlace([section("caratula", []), ...sections.slice(1)], CURRENT_PRINT_VERSION), null, "off by default");
  assert.equal(aiToolsLegendPlace(sections, 1), null, "a valuation concluded before keeps it on its carátula");
});

test("a new valuation's conclusion starts with the chart beside the values and a signature per signer", () => {
  const [conclusion] = conclusionesSection.blocks;
  const rows = resolveBlockFlowV2(conclusion)!.rows.map((row) => row.items.map((item) => (item.type === "apartado" ? item.apartadoId : item.rowId)));
  assert.deepEqual(rows[0], ["conclusiones-grafica-de-valores", "conclusiones-resumen-de-valores"]);
  assert.equal(refreshDocumentLayout([structuredClone(conclusionesSection)]).changes.length, 0, "it needs no refresh");
});
