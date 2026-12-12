/**
 * The Provider's base templates (Términos y condiciones de uso 1.3 and 1.6;
 * Licencia de uso del software 17.3 and 17.6): two of them, only structure,
 * without information, images, values or data; every one adaptable; and a
 * template of the appraiser's own saved without data keeps none of the
 * valuation it came from. Every name and figure here is invented.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { baseTemplateOfStart, startForClass } from "../src/features/valuations/components/create-valuation-form";
import type { Apartado, AppSection, Block } from "../src/features/valuations/model";
import { baseTemplateSections, emptied } from "../src/features/valuations/services/base-template-document";
import { BASE_TEMPLATE_KEYS, BASE_TEMPLATE_NOTICE, BASE_TEMPLATES, baseTemplateForClass } from "../src/features/valuations/services/base-templates";
import { buildDocumentTemplate, stripClientDataFromSections, templateContainsData } from "../src/features/valuations/services/document-template";
import { isGeneratedBlock } from "../src/features/valuations/calculation/market-document";

const containers = (sections: AppSection[]): Array<{ section: AppSection; container: Block | Apartado }> =>
  sections.flatMap((section) => section.blocks.flatMap((block) => [block, ...block.apartados].map((container) => ({ section, container }))));

/** Whatever a base template holds besides its structure: a value, a table cell, a picture or a caption. */
function contentOf(sections: AppSection[]): string[] {
  const found: string[] = [];
  for (const section of sections) {
    if (section.documentTitle || section.workingNotes?.length || section.inheritedTexts) found.push(`${section.id}: datos de la sección`);
  }
  for (const { section, container } of containers(sections)) {
    for (const concept of container.concepts) if (concept.value.trim()) found.push(`${section.id} › ${concept.label}: ${concept.value}`);
    for (const table of container.tables) for (const row of table.rows) for (const cell of row) if (String(cell ?? "").trim()) found.push(`${section.id} › ${table.title}: ${cell}`);
    for (const image of container.images) {
      if (image.src.trim()) found.push(`${section.id} › imagen ${image.title}`);
      if (image.captionText?.trim() || image.captions?.length || image.croquis) found.push(`${section.id} › pie de ${image.title}`);
    }
  }
  return found;
}

const variants = [
  ["TERRENO_URBANO_CONSTRUCCION", undefined, undefined],
  ["TERRENO_URBANO_CONSTRUCCION", "DEPARTAMENTO", "Departamento"],
  ["EQUIPO_MAQUINARIA", undefined, undefined],
  ["EQUIPO_MAQUINARIA", "MAQUINARIA_EQUIPO", "Retroexcavadora"],
  ["EQUIPO_MAQUINARIA", "MAQUINARIA_EQUIPO", "Automóvil"],
] as const;

test("the platform offers two base templates, named as the legal documents name them, with the choice screen's words", () => {
  assert.deepEqual(BASE_TEMPLATES.map((template) => template.name), ["Terreno urbano con construcción", "Equipo y maquinaria"]);
  assert.deepEqual(BASE_TEMPLATES.map((template) => template.key), [...BASE_TEMPLATE_KEYS]);
  assert.equal(BASE_TEMPLATE_NOTICE, "Esta plantilla es solo una estructura para empezar. Adáptela y capture en ella su propia información.");
});

test("no base template holds information, images, values or data: only sections, blocks, concepts and their order", () => {
  for (const [key, kind, essence] of variants) {
    const sections = baseTemplateSections(key, kind, essence);
    assert.deepEqual(contentOf(sections), [], `${key} ${essence ?? ""}`);
    assert.ok(!sections.some((section) => section.blocks.some((block) => isGeneratedBlock(block))), "nothing the calculation writes");
    // A structure, not a blank page: the carátula and the approaches have their blocks and fields.
    const caratula = sections.find((section) => section.id === "caratula")!;
    assert.ok(caratula.blocks.length > 2 && caratula.blocks.every((block) => block.concepts.length > 0), `${key}: the carátula's fields`);
    assert.ok(sections.filter((section) => section.blocks.some((block) => block.concepts.length || block.apartados.length || block.tables.length)).length >= 8, key);
  }
});

test("each base template is the structure of its kind of valuation", () => {
  const land = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION");
  const machinery = baseTemplateSections("EQUIPO_MAQUINARIA");
  const visible = (sections: AppSection[]) => sections.filter((section) => section.enabled).map((section) => section.id);
  assert.ok(visible(land).includes("construccion") && visible(land).includes("terreno"));
  assert.ok(!visible(machinery).includes("construccion") && !visible(machinery).includes("terreno"), "a machine has no land or buildings in view");
  const blockTitles = (sections: AppSection[]) => sections.find((section) => section.id === "caratula")!.blocks.map((block) => block.title);
  assert.ok(blockTitles(machinery).includes("DATOS DEL BIEN A VALUAR"), "the machine's carátula");
  assert.ok(!blockTitles(land).includes("DATOS DEL BIEN A VALUAR"));
  // A kind of the other class builds the template's own.
  assert.deepEqual(visible(baseTemplateSections("EQUIPO_MAQUINARIA", "CASA_HABITACION", "Casa habitación")), visible(machinery));
});

test("a template written with content goes back to its structure before it is a base template", () => {
  const [caratula] = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION");
  const block = caratula.blocks[1];
  const filled: AppSection = {
    ...caratula,
    documentTitle: "Avalúo de la casa inventada",
    blocks: [{
      ...block,
      concepts: block.concepts.map((concept) => ({ ...concept, value: "Calle Inventada 123" })),
      images: [{ id: "foto", title: "Fachada", src: "https://example.com/fachada.jpg", captionText: "Fachada principal" }],
      tables: [{ id: "tabla", title: "Medidas", columns: ["Lado", "Metros"], rows: [["Norte", "12.50"]], enabled: true }],
    }],
  };
  assert.notDeepEqual(contentOf([filled]), []);
  const structure = emptied([filled]);
  assert.deepEqual(contentOf(structure), []);
  assert.deepEqual(structure[0].blocks[0].concepts.map((concept) => concept.label), block.concepts.map((concept) => concept.label), "the fields and their order stay");
  assert.deepEqual(structure[0].blocks[0].tables[0].columns, ["Lado", "Metros"]);
  assert.equal(structure[0].blocks[0].images[0].title, "Fachada", "the place for the picture stays, empty");
});

test("a template of the appraiser's own saved without data keeps nothing of the valuation it came from", () => {
  const sections = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION");
  const captured = sections.map((section) => ({
    ...section,
    blocks: section.blocks.map((block) => ({
      ...block,
      concepts: block.concepts.map((concept, index) => ({ ...concept, value: concept.type === "longText" || concept.type === "paragraph" ? `Texto de Rosa Inventada ${index}` : `Dato inventado ${index}` })),
      tables: block.tables.map((table) => ({ ...table, rows: table.rows.map((row) => row.map(() => "4,321.00")) })),
    })),
  }));
  const template = buildDocumentTemplate(captured, { includeImages: false, includeData: false, personalNames: ["Rosa Inventada"] });
  assert.equal(templateContainsData(template.sections), false);
  const stored = JSON.stringify(template.sections);
  assert.ok(!stored.includes("Dato inventado") && !stored.includes("4,321.00") && !stored.includes("Rosa Inventada"), "no value, figure or name of the source valuation");
  // A valuation made with it reads the same: nothing comes back.
  const started = JSON.stringify(stripClientDataFromSections(template.sections, { includeImages: true, valuationTexts: template.valuationTexts }));
  assert.ok(!started.includes("Dato inventado") && !started.includes("Rosa Inventada"));
});

test("the choice screen keeps the base template of the class, and a template of one's own as chosen", () => {
  assert.equal(baseTemplateForClass("MAQUINARIA"), "EQUIPO_MAQUINARIA");
  assert.equal(baseTemplateForClass("AGROPECUARIO"), "TERRENO_URBANO_CONSTRUCCION");
  assert.equal(startForClass("base:TERRENO_URBANO_CONSTRUCCION", "MAQUINARIA"), "base:EQUIPO_MAQUINARIA");
  assert.equal(startForClass("base:EQUIPO_MAQUINARIA", "INMUEBLE"), "base:TERRENO_URBANO_CONSTRUCCION");
  assert.equal(startForClass("own", "MAQUINARIA"), "own", "one's own template serves any class");
  assert.equal(baseTemplateOfStart("base:EQUIPO_MAQUINARIA")?.name, "Equipo y maquinaria");
  assert.equal(baseTemplateOfStart("own"), null);
});
