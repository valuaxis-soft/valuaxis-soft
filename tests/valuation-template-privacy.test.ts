/**
 * What the dialogs promise is what happens (QA, 30 Nov 2026: a template
 * carried the paragraph of the conclusion of one valuation into another):
 * every free text, table, note and box of every section, with each option of
 * «Guardar como plantilla» and «Importar»; and the appraiser chooses which of
 * his texts travel. All the texts are invented.
 */
import assert from "node:assert/strict";
import test from "node:test";

import type { Apartado, AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { InheritedTextsNotice, TemplateTextsPicker } from "../src/features/valuations/components/workspace/template-texts-picker";
import { importDataOptionTexts } from "../src/features/valuations/components/workspace/template-dialogs";
import { initialSectionsFromDocument } from "../src/features/valuations/components/workspace/model/initial-hydration";
import { createInitialSections } from "../src/features/valuations/sections";
import { CONCLUSION_REASONING_TEXT } from "../src/features/valuations/sections/conclusiones";
import {
  buildDocumentTemplate,
  importableTemplateSections,
  readDocumentTemplate,
  stripClientDataFromSections,
  valuationTextsAfterEdit,
  type DocumentTemplateContent,
} from "../src/features/valuations/services/document-template";
import { NAME_LEFT_OUT, withoutNames } from "../src/features/valuations/services/personal-data";
import { hydrateSectionMetadata, sectionMetadataFromContent } from "../src/features/valuations/metadata";
import { clientFactsOf, clientReason } from "../src/features/valuations/services/client-facts";
import { inheritedTextsOf, proposedTexts, templateTexts, textsToReview, withTextsReviewed } from "../src/features/valuations/services/template-texts";
import { EMPTY_SELECTION, importStructure, importTree, planImport, sectionLeaves, toggleLeaves } from "../src/features/valuations/services/structure-import";

const SECRET = "SECRETO";
const PERSON = "María Inventada Pérez";
const NAMES = [PERSON];
const TYPES: Array<NonNullable<Concept["type"]>> = ["text", "date", "phone", "email", "number", "currency", "measurement", "longText", "url", "paragraph", "list"];

const table = (id: string): TableContent => ({
  id, title: "Tabla", version: 2,
  columns: [{ id: "a", name: "Concepto" }, { id: "b", name: "Valor" }, { id: "c", name: "Teléfono" }],
  rows: [
    { id: "r1", cells: { a: { kind: "value", value: `${SECRET} celda de ${PERSON}` }, b: { kind: "value", value: `${SECRET} 12` }, c: { kind: "value", value: "33 1234 5678" } } },
    { id: "r2", cells: { a: { kind: "value", value: "Propietario" }, b: { kind: "value", value: `${SECRET} otra persona` }, c: { kind: "value", value: "" } } },
    { id: "r3", cells: {
      a: { kind: "value", value: `${SECRET} renglón` },
      b: { kind: "formula", formula: { expression: { type: "constant", value: 987654 } } },
      c: { kind: "formula", formula: { expression: { type: "operand", operand: { type: "cell", rowId: "r1", columnId: "b" } } } },
    } },
  ],
  formulaResults: { "r3:b": { ok: true, value: 987654 }, "r3:c": { ok: true, value: 4242 } },
  schema: {
    zones: [],
    notes: [{ position: "bottom", text: `${SECRET} nota de ${PERSON}, tel. 33 1234 5678` }],
    summaryBoxes: [{ id: "caja", position: "bottom", rows: [{ label: "Total", value: `${SECRET} caja` }] }],
    generated: { source: { id: "x", title: "", version: 2, columns: [], rows: [{ id: "g", cells: { a: { kind: "value", value: `${SECRET} generada` } } }] }, layout: { extraRows: [], cellTexts: { "g:a": `${SECRET} texto` } } },
  },
}) as unknown as TableContent;

const concepts = (prefix: string): Concept[] => TYPES.map((type) => ({ id: `${prefix}-${type}`, label: `Dato ${type}`, value: `${SECRET} ${type} de ${PERSON}`, type, enabled: true }));

const apartado = (id: string): Apartado => ({
  id, title: "SUBBLOQUE PROPIO", enabled: true, tables: [table(`${id}-t`)],
  concepts: [
    ...concepts(id),
    { id: `${id}-formula`, label: "Cifra", value: "316075", type: "number", enabled: true, formula: { expression: { type: "binary", operator: "MULTIPLY", left: { type: "constant", value: 1345 }, right: { type: "constant", value: 235 } } } },
    { id: `${id}-firma`, label: "Firma", value: `${SECRET} Arq. Firmante`, calculationKey: "signature:f1", enabled: true },
  ],
  images: [{ id: `${id}-img`, title: `Foto de ${PERSON}`, src: "uploads/2026-11/foto.jpg", captionText: `Fachada de ${PERSON}`, captions: [{ id: "l1", text: `Fachada de ${PERSON}`, position: "bottom", align: "center" }] }],
} as Apartado);

const block = (id: string): Block => ({
  id, title: "BLOQUE PROPIO", sectionLabel: "", enabled: true, required: false, concepts: concepts(id), apartados: [apartado(`${id}-ap`)], tables: [table(`${id}-t`)], images: [],
  headerFields: [{ label: "Clave catastral", value: `${SECRET} clave` }, { label: "Contacto", value: `${SECRET} contacto` }],
});

/** Every section of a valuation, each with a block of its own with everything in it, and the conclusion's paragraph rewritten. */
function written(): AppSection[] {
  return [
    ...createInitialSections().map((section): AppSection => ({
      ...section,
      blocks: [
        ...section.blocks.map((item) => ({
          ...item,
          apartados: item.apartados.map((sub) => (sub.id === "conclusiones-como-se-concluye"
            ? { ...sub, title: "CONSIDERACIONES DEL VALUADOR", concepts: sub.concepts.map((concept) => (concept.type === "paragraph" ? { ...concept, label: "Otro nombre", value: `${SECRET}. Texto propio del valuador` } : concept)) }
            : sub)),
        })),
        block(`${section.id}-propio`),
      ],
    })),
    { id: "custom-1", label: "", title: "SECCIÓN PROPIA", sourceFile: "", enabled: true, required: false, custom: true, blocks: [block("custom-propio")] },
    { id: "custom-2", label: "", title: "SECCIÓN QUITADA", sourceFile: "", enabled: false, required: false, custom: true, removed: true, blocks: [block("quitada-propio")] },
  ];
}

const considerations = (sections: AppSection[]) => sections.find((section) => section.id === "consideraciones")!;
const without = (sections: AppSection[], id: string) => sections.filter((section) => section.id !== id);
const paragraphOf = (sections: AppSection[]) => sections.find((section) => section.id === "conclusiones")!.blocks
  .flatMap((item) => item.apartados).find((sub) => sub.id === "conclusiones-como-se-concluye")!.concepts.find((concept) => concept.type === "paragraph")!.value;
/** The template as the database gives it back. */
const stored = (content: DocumentTemplateContent) => readDocumentTemplate(JSON.parse(JSON.stringify(content)))!;

test("without data: no free text, table, note, box, header datum or figure of the valuation, in any section, stored or not; Consideraciones keeps its texts", () => {
  for (const includeImages of [false, true]) {
    const template = stored(buildDocumentTemplate(written(), { includeData: false, includeImages, personalNames: NAMES }));
    const json = JSON.stringify(without(template.sections, "consideraciones"));
    assert.doesNotMatch(json, /SECRETO/, `con imágenes: ${includeImages}`);
    assert.doesNotMatch(json, /María Inventada|33 1234 5678|987654|316075|1345/);
    assert.deepEqual(template.valuationTexts, []);
    // The structure stays: titles, types, a formula that reads its table, the subbloque renamed.
    const conclusion = template.sections.find((section) => section.id === "conclusiones")!;
    assert.ok(conclusion.blocks.flatMap((item) => item.apartados).some((sub) => sub.title === "CONSIDERACIONES DEL VALUADOR"));
    assert.equal(paragraphOf(template.sections), CONCLUSION_REASONING_TEXT, "the paragraph goes back to the system's wording");
    assert.equal(conclusion.blocks.at(-1)!.concepts.length, TYPES.length);
    assert.match(JSON.stringify(conclusion.blocks.at(-1)!.tables[0]), /"kind":"formula"/);
    assert.equal(conclusion.blocks.at(-1)!.apartados[0].images.length, includeImages ? 1 : 0);

    const own = considerations(template.sections).blocks.at(-1)!;
    const value = (id: string) => own.concepts.find((concept) => concept.id.endsWith(id))!.value;
    assert.equal(value("-paragraph"), `${SECRET} paragraph de ${NAME_LEFT_OUT}`, "its texts, without the people's names");
    assert.deepEqual(["-date", "-number", "-currency", "-measurement", "-phone", "-email"].map(value), ["", "", "", "", "", ""]);
    assert.doesNotMatch(JSON.stringify(considerations(template.sections).blocks.flatMap((item) => [...item.tables, ...item.apartados.flatMap((sub) => sub.tables)])), /SECRETO|987654/);
    assert.doesNotMatch(JSON.stringify(considerations(template.sections)), /María Inventada|33 1234 5678|Arq\. Firmante/);
  }
});

test("«Incluir datos del inmueble»: every text and value but the people; a new valuation made with it takes none of them", () => {
  const template = stored(buildDocumentTemplate(written(), { includeData: true, includeImages: true, personalNames: NAMES }));
  const json = JSON.stringify(template.sections);
  assert.match(json, /SECRETO longText/);
  assert.equal(paragraphOf(template.sections), `${SECRET}. Texto propio del valuador`);
  assert.doesNotMatch(json, /María Inventada|33 1234 5678|Arq\. Firmante|otra persona|SECRETO contacto/, "never names, phones or emails");
  assert.match(json, /SECRETO clave/);
  assert.ok(template.valuationTexts!.length > 0);

  const started = stripClientDataFromSections(template.sections, { includeImages: true, valuationTexts: template.valuationTexts });
  assert.doesNotMatch(JSON.stringify(without(started, "consideraciones")), /SECRETO|987654|316075/);
  assert.equal(paragraphOf(started), CONCLUSION_REASONING_TEXT);
  // «Importar» from it brings what it keeps.
  assert.equal(importableTemplateSections(template), template.sections);
});

test("the appraiser chooses: a chosen text starts the valuations made with the template, the rest go back to the system's wording or blank", () => {
  const texts = templateTexts(written(), clientFactsOf({ names: NAMES }, written()));
  const reasoning = texts.find((text) => text.text.includes("Texto propio del valuador"))!;
  assert.equal(reasoning.place, "CONCLUSIÓN › CONSIDERACIONES DEL VALUADOR", "section › subbloque as they are named");
  assert.equal(reasoning.client, null);
  assert.ok(texts.every((text) => !text.key.startsWith("consideraciones/") && !text.key.startsWith("custom-2/")), "Consideraciones always travels; a section taken out never");
  const marked = texts.find((text) => text.key === "custom-1/custom-propio-longText")!;
  assert.equal(marked.client, "menciona a una persona o al cliente");
  assert.deepEqual(proposedTexts(texts), texts.filter((text) => !text.client).map((text) => text.key));

  for (const includeData of [false, true]) {
    const template = stored(buildDocumentTemplate(written(), { includeData, includeImages: false, personalNames: NAMES, chosenTexts: [reasoning.key, marked.key] }));
    const started = stripClientDataFromSections(template.sections, { includeImages: true, valuationTexts: template.valuationTexts });
    assert.equal(paragraphOf(started), `${SECRET}. Texto propio del valuador`);
    const custom = started.find((section) => section.id === "custom-1")!.blocks[0].concepts;
    const value = (type: string) => custom.find((concept) => concept.type === type)!.value;
    assert.equal(value("longText"), `${SECRET} longText de ${NAME_LEFT_OUT}`, "chosen by him though marked: without the names");
    assert.equal(value("paragraph"), "", "not chosen");
    assert.equal(value("text"), "", "the data never travel");
    assert.doesNotMatch(JSON.stringify(started), /María Inventada|33 1234 5678/);
  }
});

test("what seems the client's: people, the address, the folio, phones and amounts of that valuation", () => {
  const source = createInitialSections();
  const facts = clientFactsOf({
    names: ["Arq. Ana Ruiz Inventada", "Grupo Ejemplar"], locations: ["Calle Inventada 45, Col. Ficticia, 44100 Zapopan, Jalisco"], folios: ["VLO-0031", ""],
  }, [...source, { blocks: [{ ...block("x"), concepts: [{ id: "p", label: "Propietario", value: "Luis Supuesto Gómez" }, { id: "f", label: "Fraccionamiento", value: "Bosques Falsos" }, { id: "t", label: "Teléfono del propietario", value: "33 1111 2222" }] }] }]);
  const reason = (text: string) => clientReason(text, facts);
  assert.equal(reason("Declaro que no tengo interés en el bien valuado, conforme a la ley de Jalisco, en Zapopan."), null);
  assert.equal(reason("El valor se concluye por el enfoque que mejor lo sustenta, con 4 comparables y 3 recámaras."), null);
  assert.match(reason("A petición de ana ruiz inventada")!, /persona/);
  assert.match(reason("Propiedad de LUIS SUPUESTO GOMEZ")!, /persona/);
  assert.match(reason("El inmueble de la calle inventada 45")!, /dirección/);
  assert.match(reason("Ubicado sobre Inventada, en esquina".replace("Inventada", "Calle Inventada No. 45"))!, /dirección/);
  assert.match(reason("En el fraccionamiento Bosques Falsos")!, /dirección/);
  assert.match(reason("Ver avalúo VLO-0031")!, /folio/);
  assert.match(reason("Llamar al 33 1234 5678")!, /teléfono/);
  for (const text of ["Vale $ 2,200,000.00", "son 850,000 de terreno", "de 360 m²", "(DOS MILLONES DE PESOS 00/100 M.N.)"]) assert.match(reason(text)!, /importe/, text);
});

test("a template saved before the choice keeps passing on its texts, without phones or emails, and the valuation lists them to be reviewed", () => {
  const sections = written().map((section) => (section.id !== "custom-1" ? section : {
    ...section, blocks: section.blocks.map((item) => ({ ...item, concepts: item.concepts.map((concept) => (concept.type === "longText" ? { ...concept, value: "Llamar al 33 1234 5678 o a x@ejemplo.test. Queda así." } : concept)) })),
  }));
  const legacy = stored({ format: 1, includeData: false, includeImages: false, sections });
  assert.equal(legacy.valuationTexts, undefined);
  const started = stripClientDataFromSections(legacy.sections, { includeImages: true, valuationTexts: legacy.valuationTexts });
  assert.equal(paragraphOf(started), `${SECRET}. Texto propio del valuador`);
  assert.equal(started.find((section) => section.id === "custom-1")!.blocks[0].concepts.find((concept) => concept.type === "longText")!.value, "Llamar al o a. Queda así.");
  assert.doesNotMatch(JSON.stringify(without(started, "consideraciones")), /SECRETO (text|number|currency) /, "the data do not");
  assert.equal(paragraphOf(importableTemplateSections(legacy)), `${SECRET}. Texto propio del valuador`);

  const inherited = inheritedTextsOf(started)!;
  const valuation = started.map((section) => (section.id === "caratula" ? { ...section, inheritedTexts: inherited } : section));
  const listed = textsToReview(valuation);
  assert.ok(listed.some((text) => text.sectionId === "conclusiones" && text.place.endsWith("CONSIDERACIONES DEL VALUADOR")));
  const reasoning = listed.find((text) => text.text.includes("Texto propio"))!;
  // Rewritten, it is reviewed; reviewed by section or dismissed, the notice goes.
  const rewritten = valuation.map((section) => (section.id !== "conclusiones" ? section : {
    ...section, blocks: section.blocks.map((item) => ({ ...item, apartados: item.apartados.map((sub) => ({ ...sub, concepts: sub.concepts.map((concept) => (concept.id === reasoning.conceptId ? { ...concept, value: "Otro texto" } : concept)) })) })),
  }));
  assert.equal(textsToReview(rewritten).length, listed.length - 1);
  assert.equal(textsToReview(withTextsReviewed(valuation, [reasoning.key])).length, listed.length - 1);
  assert.deepEqual(textsToReview(withTextsReviewed(valuation)), []);
  assert.equal(withTextsReviewed(valuation).find((section) => section.id === "caratula")!.inheritedTexts, undefined);
  // They are saved and read back with the carátula, and are not of a template saved from that valuation.
  assert.deepEqual(hydrateSectionMetadata(sectionMetadataFromContent({ enabled: true, inheritedTexts: inherited })).inheritedTexts, inherited);
  assert.doesNotMatch(JSON.stringify(buildDocumentTemplate(valuation, { includeImages: false })), /inheritedTexts/);
  assert.equal(inheritedTextsOf(createInitialSections()), undefined, "the system's wording is nobody's");
});

test("in the template's editor: a text written there is the template's; the texts are chosen; one of before stays so until then", () => {
  const rewrite = (sections: AppSection[], text: string) => sections.map((section) => (section.id !== "conclusiones" ? section : {
    ...section,
    blocks: section.blocks.map((item) => ({ ...item, apartados: item.apartados.map((sub) => ({ ...sub, concepts: sub.concepts.map((concept) => (concept.label === "Otro nombre" ? { ...concept, value: text } : concept)) })) })),
  }));
  const save = (template: DocumentTemplateContent, sections: AppSection[], chosen?: string[]) => {
    const { valuationTexts: _none, ...content } = buildDocumentTemplate(sections, { includeData: template.includeData, includeImages: true, ownTexts: true });
    const valuationTexts = valuationTextsAfterEdit(template, content.sections, chosen);
    return stored({ ...content, ...(valuationTexts ? { valuationTexts } : {}) });
  };
  const start = (template: DocumentTemplateContent) => stripClientDataFromSections(template.sections, { includeImages: true, valuationTexts: template.valuationTexts });

  const base = stored(buildDocumentTemplate(written(), { includeData: false, includeImages: false, personalNames: NAMES }));
  const edited = save(base, rewrite(base.sections, "Texto de la plantilla."));
  assert.deepEqual(edited.valuationTexts, []);
  assert.equal(paragraphOf(start(edited)), "Texto de la plantilla.");
  assert.equal(paragraphOf(importableTemplateSections(edited)), "Texto de la plantilla.");

  // «Con datos»: what was left as it was is still the valuation's; what was rewritten, or chosen, is the template's.
  const withData = stored(buildDocumentTemplate(written(), { includeData: true, includeImages: false, personalNames: NAMES }));
  assert.equal(paragraphOf(start(save(withData, withData.sections))), CONCLUSION_REASONING_TEXT);
  assert.equal(paragraphOf(start(save(withData, rewrite(withData.sections, "Texto de la plantilla.")))), "Texto de la plantilla.");
  const reasoning = templateTexts(withData.sections, { names: [], places: [], folios: [] }).find((text) => text.text.includes("Texto propio"))!;
  const chosen = save(withData, withData.sections, [reasoning.key]);
  assert.equal(paragraphOf(start(chosen)), `${SECRET}. Texto propio del valuador`);
  assert.equal(start(chosen).find((section) => section.id === "custom-1")!.blocks[0].concepts.find((concept) => concept.type === "longText")!.value, "");

  // Of before: saving something else does not settle it; choosing does, and what is left out stays in the template but does not travel.
  const legacy = stored({ format: 1, includeData: false, includeImages: false, sections: written() });
  assert.equal(save(legacy, legacy.sections).valuationTexts, undefined);
  const settled = save(legacy, legacy.sections, []);
  assert.equal(paragraphOf(settled.sections), `${SECRET}. Texto propio del valuador`);
  assert.equal(paragraphOf(start(settled)), CONCLUSION_REASONING_TEXT);
  assert.equal(paragraphOf(importableTemplateSections(settled)), CONCLUSION_REASONING_TEXT, "nor with «Importar» from a template without data");
  assert.equal(paragraphOf(start(save(settled, settled.sections))), CONCLUSION_REASONING_TEXT, "and later saves keep the choice");
});

test("the picker says where each text is, its first words and which seem the client's; the notice lists the sections", () => {
  const texts = templateTexts(written(), clientFactsOf({ names: NAMES }, written()));
  const picker = renderToStaticMarkup(createElement(TemplateTextsPicker, { texts, chosen: new Set(proposedTexts(texts)), onChange: () => undefined }));
  assert.match(picker, /CONCLUSIÓN › CONSIDERACIONES DEL VALUADOR/);
  assert.match(picker, /Texto propio del valuador/);
  assert.match(picker, /parece del cliente/);
  assert.match(picker, /Seleccionar todos.*Ninguno/);
  const sections = written();
  const inherited = inheritedTextsOf(sections)!;
  const notice = (document: AppSection[]) => renderToStaticMarkup(createElement(InheritedTextsNotice, { sections: document, onReviewed: () => undefined }));
  assert.match(notice(sections.map((section) => (section.id === "caratula" ? { ...section, inheritedTexts: inherited } : section))), /Esta plantilla trae textos de otro avalúo: revísalos[\s\S]*CONCLUSIÓN[\s\S]*Ya lo revisé[\s\S]*Descartar aviso/);
  assert.equal(notice(sections), "");
});

/* ------------------------------------------------------------------ */
/*  Importar                                                           */
/* ------------------------------------------------------------------ */

function imported(options: { includeData: boolean; includeImages?: boolean }, source = written()) {
  const destination = initialSectionsFromDocument(createInitialSections());
  const tree = importTree(source, destination.find((section) => section.id === "terreno"));
  let selection = EMPTY_SELECTION;
  for (const item of tree.filter((candidate) => candidate.section.id !== "caratula")) selection = toggleLeaves(selection, tree, sectionLeaves(item), true);
  const result = importStructure(destination, "terreno", planImport(tree, selection, destination), { ...options, withoutPersonalData: true, personalNames: NAMES });
  assert.equal(result.changed, true, result.reason);
  const before = new Set(destination.find((section) => section.id === "terreno")!.blocks.map((item) => item.id));
  return result.sections.find((section) => section.id === "terreno")!.blocks.filter((item) => !before.has(item.id));
}

test("«Importar» without data brings only the structure, of every section", () => {
  const blocks = imported({ includeData: false });
  assert.ok(blocks.length > 10);
  const json = JSON.stringify(blocks);
  assert.doesNotMatch(json, /SECRETO|María Inventada|33 1234 5678|987654|316075/);
  assert.equal(blocks.every((item) => item.images.length === 0 && item.apartados.every((sub) => sub.images.length === 0)), true);
});

test("«Importar» with data brings every text, value, note and figure but the people, and a new one of each id", () => {
  const blocks = imported({ includeData: true, includeImages: true });
  const own = blocks.filter((item) => item.title === "BLOQUE PROPIO");
  for (const item of own) {
    assert.deepEqual(item.concepts.map((concept) => concept.value), TYPES.map((type) => (type === "email" ? "" : `${SECRET} ${type} de ${NAME_LEFT_OUT}`)), "«Dato email» is personal by its title");
    const [cells, note] = [item.tables[0].rows as unknown as Array<{ cells: Record<string, { kind: string; value?: string }> }>, JSON.stringify(item.tables[0].schema)];
    assert.deepEqual(cells.map((row) => row.cells.b.value ?? row.cells.b.kind), [`${SECRET} 12`, "", "formula"]);
    assert.equal(cells[0].cells.c.value, "", "a column of phones");
    assert.match(note, /SECRETO nota de ________/);
    assert.match(note, /SECRETO caja/);
    assert.equal(item.apartados[0].images.length, 1);
    assert.equal(item.apartados[0].concepts.find((concept) => concept.label === "Firma")!.value, "", "a signature is who signs this valuation");
  }
  assert.doesNotMatch(JSON.stringify(blocks), /María Inventada|33 1234 5678|Arq\. Firmante|otra persona/);
  assert.match(JSON.stringify(blocks), /Texto propio del valuador/, "the conclusion's text too: it is another valuation's data, asked for");
});

test("«Importar» with data: a formula that reads what does not come brings its figure; without data it stays only if this valuation has what it reads", () => {
  const reads = (id: string): Concept["formula"] => ({ expression: { type: "operand", operand: { type: "concept", conceptId: id } } });
  const source: AppSection[] = [{
    id: "custom-x", label: "", title: "ORIGEN", sourceFile: "", enabled: true, required: false, custom: true,
    blocks: [{
      id: "origen", title: "ORIGEN", sectionLabel: "", enabled: true, required: false, apartados: [], images: [], tables: [{
        id: "tabla-origen", title: "T", version: 2, columns: [{ id: "a", name: "A" }], schema: undefined,
        rows: [{ id: "f", cells: { a: { kind: "formula", formula: reads("fuera") } } }], formulaResults: { "f:a": { ok: true, value: 77 } },
      } as unknown as TableContent],
      concepts: [
        { id: "dentro", label: "Dentro", value: "5", enabled: true },
        { id: "lee-dentro", label: "Lee dentro", value: "5", enabled: true, formula: reads("dentro") },
        { id: "lee-fuera", label: "Lee fuera", value: "123", enabled: true, formula: reads("fuera") },
        { id: "lee-destino", label: "Lee destino", value: "9", enabled: true, formula: reads("destino") },
      ],
    }],
  }];
  const destination: AppSection[] = [{
    id: "custom-y", label: "", title: "DESTINO", sourceFile: "", enabled: true, required: false, custom: true,
    blocks: [{ id: "d", title: "D", sectionLabel: "", enabled: true, required: false, apartados: [], images: [], tables: [], concepts: [{ id: "destino", label: "Destino", value: "1", enabled: true }] }],
  }];
  const run = (includeData: boolean) => {
    const tree = importTree(source, destination[0]);
    const selection = toggleLeaves(EMPTY_SELECTION, tree, sectionLeaves(tree[0]), true);
    return importStructure(destination, "custom-y", planImport(tree, selection, destination), { includeData, withoutPersonalData: true }).sections[0].blocks[1];
  };
  const withData = run(true);
  const by = (item: Block, label: string) => item.concepts.find((concept) => concept.label === label)!;
  assert.deepEqual([by(withData, "Lee fuera").value, by(withData, "Lee fuera").formula], ["123", undefined]);
  assert.deepEqual([by(withData, "Lee destino").value, by(withData, "Lee destino").formula], ["9", undefined], "the source's figure, as the dialog says");
  assert.ok(by(withData, "Lee dentro").formula, "what it reads comes with it");
  assert.deepEqual((withData.tables[0].rows as unknown as Array<{ cells: unknown }>)[0].cells, { a: { kind: "value", value: "77" } });
  const blank = run(false);
  assert.equal(by(blank, "Lee fuera").formula, undefined);
  assert.ok(by(blank, "Lee destino").formula && by(blank, "Lee dentro").formula);
});

test("names leave a text whatever their accents and capitals, whole words only, and a short single word stays", () => {
  assert.equal(withoutNames("Propiedad de MARIA INVENTADA PEREZ, en Zapopan.", NAMES), `Propiedad de ${NAME_LEFT_OUT}, en Zapopan.`);
  assert.equal(withoutNames("María  Inventada\nPérez y María Inventada Pérezgil", NAMES), `${NAME_LEFT_OUT} y María Inventada Pérezgil`);
  assert.equal(withoutNames("Plano 📐 de María Inventada Pérez", NAMES), `Plano 📐 de ${NAME_LEFT_OUT}`);
  assert.equal(withoutNames("Un banco cerca", ["Banco"]), "Un banco cerca");
  assert.equal(withoutNames("Vivienda (a) de prueba", ["(a) ["]), "Vivienda (a) de prueba");
});

test("the dialog of a template without data says what it has", () => {
  assert.match(importDataOptionTexts("template", false).includeData, /textos de Consideraciones, los del sistema y los que se lleva la plantilla/);
});
