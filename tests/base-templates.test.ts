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
import { baseTemplateSections, emptied, storedBaseTemplateFiles, storedBaseTemplateSections } from "../src/features/valuations/services/base-template-document";
import { BASE_TEMPLATE_KEYS, BASE_TEMPLATE_NOTICE, BASE_TEMPLATES, baseTemplateForClass } from "../src/features/valuations/services/base-templates";
import { buildDocumentTemplate, stripClientDataFromSections, templateContainsData } from "../src/features/valuations/services/document-template";
import { isGeneratedBlock } from "../src/features/valuations/calculation/market-document";
import exampleFile from "./fixtures/plantilla-base-ejemplo.json";

const containers = (sections: AppSection[]): Array<{ section: AppSection; container: Block | Apartado }> =>
  sections.flatMap((section) => section.blocks.flatMap((block) => [block, ...block.apartados].map((container) => ({ section, container }))));

/** An address, a file or a storage key, wherever it is written. */
const FILE_LIKE = /(https?:|data:|blob:|s3:|\/api\/|\/uploads\/|amazonaws|\.(jpe?g|png|webp|gif|heic|pdf|kmz)\b)/i;

const textsOf = (value: unknown): string[] => typeof value === "string" ? [value]
  : Array.isArray(value) ? value.flatMap(textsOf)
    : typeof value === "object" && value !== null ? Object.values(value).flatMap(textsOf) : [];

/** The written cells of a table of either shape; a formula that reads other cells is structure. */
function cellsOf(table: Block["tables"][number]): string[] {
  return (table.rows as unknown[]).flatMap((row) => Array.isArray(row)
    ? row.map((cell) => String(cell ?? ""))
    : Object.values((row as { cells?: Record<string, { kind: string; value?: string }> }).cells ?? {}).map((cell) => (cell.kind === "value" ? cell.value ?? "" : "")));
}

/** Whatever a base template holds besides its structure: a value, a table cell, a picture, a caption or a file. */
function contentOf(sections: AppSection[]): string[] {
  const found: string[] = [];
  for (const section of sections) {
    if (section.documentTitle || section.workingNotes?.length || section.inheritedTexts) found.push(`${section.id}: datos de la sección`);
    for (const block of section.blocks) {
      if (isGeneratedBlock(block)) found.push(`${section.id} › ${block.title}: página del cálculo`);
      if (block.valueTitle || block.coverImageRemoved || block.coverImageCaptions || block.headerData?.own?.length || block.headerData?.nombre || block.headerData?.rfc) found.push(`${section.id} › ${block.title}: datos del encabezado`);
      if (block.headerFields?.some((field) => field.value.trim())) found.push(`${section.id} › ${block.title}: datos extra del encabezado`);
    }
    // The name the registry gives the section («CARATULA.pdf») is the system's.
    for (const text of textsOf({ ...section, sourceFile: "" })) if (FILE_LIKE.test(text)) found.push(`${section.id}: archivo o dirección «${text}»`);
  }
  for (const { section, container } of containers(sections)) {
    for (const concept of container.concepts) {
      if (concept.value.trim()) found.push(`${section.id} › ${concept.label}: ${concept.value}`);
      if (concept.formulaDisplay?.legend) found.push(`${section.id} › ${concept.label}: leyenda de la fórmula`);
    }
    for (const table of container.tables) {
      for (const cell of cellsOf(table)) if (cell.trim()) found.push(`${section.id} › ${table.title}: ${cell}`);
      const schema = (table.schema ?? {}) as { notes?: unknown[]; ownBoxes?: { boxes?: { typed?: unknown } }; summaryBoxes?: Array<{ rows: Array<{ value: string }> }> };
      if (schema.notes?.length || schema.ownBoxes?.boxes?.typed) found.push(`${section.id} › ${table.title}: notas o cifras de sus recuadros`);
      if (schema.summaryBoxes?.some((box) => box.rows.some((row) => row.value.trim()))) found.push(`${section.id} › ${table.title}: cifras de sus recuadros`);
    }
    for (const image of container.images) {
      if (image.src.trim()) found.push(`${section.id} › imagen ${image.title}`);
      if (image.captionText?.trim() || image.captions?.length || image.croquis) found.push(`${section.id} › pie de ${image.title}`);
    }
  }
  return found;
}

/** The sections of an export file exactly as it holds them, before anything empties them again. */
const sectionsInFile = (file: unknown) => (file as { plantilla: { sections: AppSection[] } }).plantilla.sections;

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

test("no base template of the system holds information, images, values or data: only sections, blocks, concepts and their order", () => {
  for (const [key, kind, essence] of variants) {
    const sections = baseTemplateSections(key, kind, essence, null);
    assert.deepEqual(contentOf(sections), [], `${key} ${essence ?? ""}`);
    assert.ok(!sections.some((section) => section.blocks.some((block) => isGeneratedBlock(block))), "nothing the calculation writes");
    // A structure, not a blank page: the carátula and the approaches have their blocks and fields.
    const caratula = sections.find((section) => section.id === "caratula")!;
    assert.ok(caratula.blocks.length > 2 && caratula.blocks.every((block) => block.concepts.length > 0), `${key}: the carátula's fields`);
    assert.ok(sections.filter((section) => section.blocks.some((block) => block.concepts.length || block.apartados.length || block.tables.length)).length >= 8, key);
  }
});

test("without a stored file, each base template is the system's structure of its kind of valuation", () => {
  const land = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION", undefined, undefined, null);
  const machinery = baseTemplateSections("EQUIPO_MAQUINARIA", undefined, undefined, null);
  const visible = (sections: AppSection[]) => sections.filter((section) => section.enabled).map((section) => section.id);
  assert.ok(visible(land).includes("construccion") && visible(land).includes("terreno"));
  assert.ok(!visible(machinery).includes("construccion") && !visible(machinery).includes("terreno"), "a machine has no land or buildings in view");
  const blockTitles = (sections: AppSection[]) => sections.find((section) => section.id === "caratula")!.blocks.map((block) => block.title);
  assert.ok(blockTitles(machinery).includes("DATOS DEL BIEN A VALUAR"), "the machine's carátula");
  assert.ok(!blockTitles(land).includes("DATOS DEL BIEN A VALUAR"));
  // A kind of the other class builds the template's own.
  assert.deepEqual(visible(baseTemplateSections("EQUIPO_MAQUINARIA", "CASA_HABITACION", "Casa habitación", null)), visible(machinery));
});

test("a template written with content goes back to its structure before it is a base template", () => {
  const [caratula] = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION", undefined, undefined, null);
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

test("the files of the definitive base templates hold only structure, as they are stored", () => {
  // `null` until the client's export arrives; from then on the file itself is checked, not what `emptied` makes of it.
  for (const key of BASE_TEMPLATE_KEYS) {
    const file = storedBaseTemplateFiles[key];
    if (file === null) continue;
    assert.deepEqual(contentOf(sectionsInFile(file)), [], `${key}: the stored file carries content`);
    const doubts = (file as { reporte?: { porConsultar?: Array<Record<string, unknown>> } }).reporte?.porConsultar ?? [];
    assert.ok(doubts.every((doubt) => !("texto" in doubt)), `${key}: the texts to ask the client about do not go in the repository`);
    const sections = baseTemplateSections(key);
    assert.deepEqual(contentOf(sections), [], key);
    assert.ok(sections.some((section) => section.id === "caratula"), `${key}: a carátula`);
    assert.ok(sections.filter((section) => section.enabled && !section.removed).length >= 3, `${key}: sections in view`);
  }
});

test("an exported structure is the base template whatever the kind of property, and one with content is refused", () => {
  assert.deepEqual(contentOf(sectionsInFile(exampleFile)), [], "the example is an export: only structure");
  const sections = baseTemplateSections("EQUIPO_MAQUINARIA", "MAQUINARIA_EQUIPO", "Automóvil", exampleFile);
  assert.deepEqual(contentOf(sections), []);
  // The client's structure whole: his sections, their order and what he hid, his own section and his carátula.
  assert.deepEqual(sections.map((section) => [section.id, section.title, section.enabled]), sectionsInFile(exampleFile).map((section) => [section.id, section.title, section.enabled]));
  assert.deepEqual(sections, baseTemplateSections("EQUIPO_MAQUINARIA", "CASA_HABITACION", null, exampleFile), "the same for any kind");
  const own = sections.find((section) => section.title === "FICHA TÉCNICA")!;
  assert.equal(own.custom, true);
  assert.deepEqual(own.blocks[0].concepts.map((concept) => concept.label), ["Marca", "Número de serie", "", "Depreciación", "Estado"]);
  assert.equal(own.blocks[0].pageBreak, "new-page");
  assert.equal(storedBaseTemplateSections(null), null, "no file: the system's structure");
  assert.throws(() => storedBaseTemplateSections({ sections: [] }), /not an export/);

  // A file written by hand with content is told by the check of the stored files, and never reaches a valuation.
  const tampered = structuredClone(exampleFile) as unknown as { plantilla: { sections: AppSection[] } };
  const block = tampered.plantilla.sections.find((section) => section.title === "FICHA TÉCNICA")!.blocks[0];
  block.concepts[1].value = "SERIE-INVENTADA-001";
  block.images[0].src = "https://example.com/foto-inventada.jpg";
  (block.tables[0].rows as unknown as Array<{ cells: Record<string, { kind: string; value: string }> }>)[0].cells["col-estado"].value = "Nuevo inventado";
  assert.equal(contentOf(tampered.plantilla.sections).length, 4, "the value, the picture, its address and the cell");
  assert.deepEqual(contentOf(baseTemplateSections("EQUIPO_MAQUINARIA", null, null, tampered)), []);
});

test("a template of the appraiser's own saved without data keeps nothing of the valuation it came from", () => {
  const sections = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION", undefined, undefined, null);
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
