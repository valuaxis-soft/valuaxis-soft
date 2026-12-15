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
import { EVERY_SAMPLE_VALUE, sampleValuesOf, withKeptTexts, type SampleValues } from "../src/features/valuations/services/base-template-kept-texts";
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

/** Dots, dashes and blanks: the filler a base template keeps where its source has it. */
const FILLER = /^[\s.·•…_\-–—]*$/;
const header = (name: unknown) => String(name ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** A cell outside the first column that is structure: filler, an abbreviation under «Tipo», a unit under «Unidad»; a mark «X» only when the file says so. */
function isStructureCell(text: string, column: unknown, sample: SampleValues): boolean {
  const name = header(typeof column === "object" && column !== null ? (column as { name?: string }).name : column);
  return FILLER.test(text)
    || (name === "tipo" && /^(\p{Lu}\.){2,4}$/u.test(text.trim()))
    || (name === "unidad" && /^[\p{L}²³./ ]{1,12}$/u.test(text.trim()))
    || (sample.marks && /^[xX]$/.test(text.trim()));
}

/** A value of a concept that is structure: filler in a text, or a short legend without figures. */
function isStructureValue(concept: { value: string; type?: string }): boolean {
  if (FILLER.test(concept.value)) return !concept.type || ["text", "longText", "paragraph"].includes(concept.type);
  const text = concept.value.replace(/<[^>]*>/g, "").trim();
  return concept.type === "paragraph" && text.length <= 120 && !/\d/.test(text);
}

/**
 * The cells of a table that are not structure. A formula that reads other
 * cells is structure, and so is the name of a row, in its first column.
 */
function cellsOf(table: Block["tables"][number], sample: SampleValues): string[] {
  const columns = table.columns as unknown as Array<string | { id: string; name?: string }>;
  const first = columns[0];
  return (table.rows as unknown[]).flatMap((row) => Array.isArray(row)
    ? row.slice(1).map((cell, index) => (isStructureCell(String(cell ?? ""), columns[index + 1], sample) ? "" : String(cell ?? "")))
    : Object.entries((row as { cells?: Record<string, { kind: string; value?: string }> }).cells ?? {})
        .map(([columnId, cell]) => (cell.kind === "value" && !(typeof first === "object" && columnId === first.id)
          && !isStructureCell(cell.value ?? "", columns.find((column) => typeof column === "object" && column.id === columnId), sample) ? cell.value ?? "" : "")));
}

/** The names of the rows of a table of either shape. */
function rowNamesOf(table: Block["tables"][number]): string[] {
  const first = (table.columns as unknown as Array<string | { id: string }>)[0];
  return (table.rows as unknown[]).map((row) => Array.isArray(row)
    ? String(row[0] ?? "")
    : (typeof first === "object" ? (row as { cells: Record<string, { value?: string }> }).cells[first.id]?.value ?? "" : ""));
}

const NO_SAMPLE: SampleValues = { marks: false, notes: false };

/**
 * Whatever a base template holds besides its structure: a value, a table
 * cell, a picture, a caption or a file. `sample`: the marks and notes its
 * file says the operator decided to keep.
 */
function contentOf(sections: AppSection[], sample: SampleValues = NO_SAMPLE): string[] {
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
      if (concept.value.trim() && !isStructureValue(concept)) found.push(`${section.id} › ${concept.label}: ${concept.value}`);
      if (concept.formulaDisplay?.legend) found.push(`${section.id} › ${concept.label}: leyenda de la fórmula`);
    }
    for (const table of container.tables) {
      for (const cell of cellsOf(table, sample)) if (cell.trim()) found.push(`${section.id} › ${table.title}: ${cell}`);
      const schema = (table.schema ?? {}) as { notes?: unknown[]; ownBoxes?: { boxes?: { typed?: unknown } }; summaryBoxes?: Array<{ rows: Array<{ value: string }> }> };
      if ((schema.notes?.length && !sample.notes) || schema.ownBoxes?.boxes?.typed) found.push(`${section.id} › ${table.title}: notas o cifras de sus recuadros`);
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
  assert.deepEqual(structure[0].blocks[0].tables[0].rows, [["Norte", ""]], "the name of the row stays, its figure goes");
  assert.equal(structure[0].blocks[0].images[0].title, "Fachada", "the place for the picture stays, empty");
});

test("the files of the definitive base templates hold only structure, as they are stored", () => {
  // `null` until the client's export arrives; from then on the file itself is checked, not what `emptied` makes of it.
  for (const key of BASE_TEMPLATE_KEYS) {
    const file = storedBaseTemplateFiles[key];
    if (file === null) continue;
    const sample = sampleValuesOf(file);
    assert.deepEqual(contentOf(sectionsInFile(file), sample), [], `${key}: the stored file carries content`);
    assert.deepEqual(JSON.parse(JSON.stringify(emptied(sectionsInFile(file), sample))), sectionsInFile(file), `${key}: the stored file is what the rule leaves`);
    const doubts = (file as { reporte?: { porConsultar?: Array<Record<string, unknown>> } }).reporte?.porConsultar ?? [];
    assert.ok(doubts.every((doubt) => !("texto" in doubt)), `${key}: the texts to ask the client about do not go in the repository`);
    const sections = baseTemplateSections(key);
    assert.deepEqual(contentOf(sections, sample), [], key);
    assert.ok(sections.some((section) => section.id === "caratula"), `${key}: a carátula`);
    assert.ok(sections.filter((section) => section.enabled && !section.removed).length >= 3, `${key}: sections in view`);
  }
});

test("an exported structure is the base template whatever the kind of property, and one with content is refused", () => {
  // The example was exported with the operator's decision to keep the marks «X» and the notes, and says so.
  const sample = sampleValuesOf(exampleFile);
  assert.deepEqual(sample, EVERY_SAMPLE_VALUE);
  assert.deepEqual(contentOf(sectionsInFile(exampleFile), sample), [], "the example is an export: only structure");
  assert.equal(contentOf(sectionsInFile(exampleFile)).length, 4, "its two marks and its two notes are content for a file that does not record the decision");
  const sections = baseTemplateSections("EQUIPO_MAQUINARIA", "MAQUINARIA_EQUIPO", "Automóvil", exampleFile);
  assert.deepEqual(contentOf(sections, sample), []);
  // Loading it changes nothing: what the export kept is what a valuation starts with.
  assert.deepEqual(JSON.parse(JSON.stringify(sections)), sectionsInFile(exampleFile));
  // The client's structure whole: his sections, their order and what he hid, his own section and his carátula.
  assert.deepEqual(sections.map((section) => [section.id, section.title, section.enabled]), sectionsInFile(exampleFile).map((section) => [section.id, section.title, section.enabled]));
  assert.deepEqual(sections, baseTemplateSections("EQUIPO_MAQUINARIA", "CASA_HABITACION", null, exampleFile), "the same for any kind");
  const own = sections.find((section) => section.title === "FICHA TÉCNICA")!;
  assert.equal(own.custom, true);
  assert.deepEqual(own.blocks[0].concepts.map((concept) => [concept.label, concept.value]), [
    ["Marca", ".........."], ["Número de serie", ""], ["", "<b><i>•Bitácora de mantenimiento del equipo</i></b>"], ["", ""], ["Depreciación", ""], ["Estado", ""],
  ]);
  assert.equal(own.blocks[0].pageBreak, "new-page");
  assert.equal(storedBaseTemplateSections(null), null, "no file: the system's structure");
  assert.throws(() => storedBaseTemplateSections({ sections: [] }), /not an export/);

  // A file written by hand with content is told by the check of the stored files, and never reaches a valuation.
  const tampered = structuredClone(exampleFile) as unknown as { valoresDeMuestra?: object; plantilla: { sections: AppSection[] } };
  const block = tampered.plantilla.sections.find((section) => section.title === "FICHA TÉCNICA")!.blocks[0];
  type Rows = Array<{ cells: Record<string, { kind: string; value: string }> }>;
  block.concepts[1].value = "SERIE-INVENTADA-001";
  block.concepts[3].value = "Párrafo inventado con 3 cifras de un bien.";
  block.images[0].src = "https://example.com/foto-inventada.jpg";
  (block.tables[0].rows as unknown as Rows)[0].cells["col-vida"].value = "15 inventado";
  (block.tables[2].rows as unknown as Rows)[0].cells.unidad.value = "3 lotes inventados";
  (block.tables[2].rows as unknown as Rows)[1].cells.estado.value = "Normal";
  assert.equal(contentOf(tampered.plantilla.sections, sample).length, 7, "the value, the paragraph, the picture, its address and the three cells");
  const cleaned = baseTemplateSections("EQUIPO_MAQUINARIA", null, null, tampered);
  assert.deepEqual(contentOf(cleaned, sample), []);
  assert.ok(!/nventad|Normal|example\.com/.test(JSON.stringify(cleaned)));
  // One that no longer records the operator's decision loses the marks and the notes too.
  delete tampered.valoresDeMuestra;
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

test("the tables of a base template keep the names of their rows, and the formulas that read them", () => {
  const cell = (value: string) => ({ kind: "value", value });
  const life = {
    id: "tbl-vida", title: "VIDA ÚTIL DEL BIEN", version: 2, enabled: true,
    columns: [{ id: "col-concepto", name: "Concepto" }, { id: "col-dato", name: "Dato" }],
    rows: [
      { id: "row-edad", cells: { "col-concepto": cell("Edad efectiva"), "col-dato": cell("4 años") } },
      { id: "row-total", cells: { "col-concepto": cell("Vida útil total"), "col-dato": cell("30 años") } },
      { id: "row-relleno", cells: { "col-concepto": cell("."), "col-dato": cell(".") } },
      {
        id: "row-remanente",
        cells: {
          "col-concepto": cell("Vida útil remanente"),
          "col-dato": { kind: "formula", formula: { expression: { type: "binary", operator: "-", left: { type: "operand", operand: { type: "cell", rowId: "row-total", columnId: "col-dato" } }, right: { type: "operand", operand: { type: "cell", rowId: "row-edad", columnId: "col-dato" } } } } },
        },
      },
    ],
  };
  // A table that names no row and has no filler keeps a single blank row.
  const access = { id: "tbl-vias", title: "VÍAS DE ACCESO", version: 2, enabled: true, columns: [{ id: "c1", name: "Vía" }, { id: "c2", name: "Distancia" }], rows: [{ id: "r1", cells: { c1: cell(""), c2: cell("250 m inventados") } }, { id: "r2", cells: { c1: cell(""), c2: cell("1 km inventado") } }] };
  // The settings of a method are not names of rows.
  const method = { id: "tbl-metodo", title: "PONDERACIÓN", version: 2, enabled: true, schema: { settingColumns: ["c1"] }, columns: [{ id: "c1", name: "Peso" }, { id: "c2", name: "Valor" }], rows: [{ id: "r1", cells: { c1: cell("0.25"), c2: cell("1,000.00") } }] };
  const [caratula] = baseTemplateSections("EQUIPO_MAQUINARIA", undefined, undefined, null);
  const section = { ...caratula, id: "datos", title: "DATOS", blocks: [{ ...caratula.blocks[1], id: "inspeccion", concepts: [], apartados: [], images: [], tables: [life, access, method] as unknown as Block["tables"] }] } as AppSection;

  const structure = emptied([section]);
  const [lifeOut, accessOut, methodOut] = structure[0].blocks[0].tables as unknown as Array<{ rows: Array<{ id: string; cells: Record<string, { kind: string; value?: string }> }> }>;
  assert.deepEqual(rowNamesOf(structure[0].blocks[0].tables[0]), ["Edad efectiva", "Vida útil total", ".", "Vida útil remanente"]);
  assert.deepEqual(lifeOut.rows.map((row) => row.id), ["row-edad", "row-total", "row-relleno", "row-remanente"], "the rows a formula reads keep their ids");
  assert.deepEqual(lifeOut.rows.map((row) => row.cells["col-dato"].kind === "formula" ? "fórmula" : row.cells["col-dato"].value), ["", "", ".", "fórmula"], "the figures go; the filler stays where no formula reads it");
  assert.equal(accessOut.rows.length, 1);
  assert.deepEqual(Object.values(methodOut.rows[0].cells).map((item) => item.value), ["", ""]);
  assert.deepEqual(contentOf(structure), []);
  assert.ok(!JSON.stringify(structure).includes("años") && !JSON.stringify(structure).includes("inventad"));
  assert.deepEqual(emptied(structure), structure, "emptying it again changes nothing");
});

/**
 * 15 Dec 2026, the client: «Yo les puse puntitos a los conceptos para que
 * aparezca la estructura, dejarlo con puntitos de favor. En todos los datos y
 * tablas», the legends («ellos deciden si eliminan o no»), «dejar E.A. y
 * unidad en cada tabla» and «dejar X y nota de calificación promedio».
 */
function templateWithFiller(): AppSection {
  const cell = (value: string) => ({ kind: "value", value });
  const reads = (rowId: string, columnId: string) => ({ kind: "formula", formula: { expression: { type: "operand", operand: { type: "cell", rowId, columnId } } } });
  const works = {
    id: "tbl-obras", title: "OBRAS (O.A., O.B.)", version: 2, enabled: true,
    columns: [{ id: "n", name: "#" }, { id: "tipo", name: "Tipo" }, { id: "desc", name: "Descripción" }, { id: "unidad", name: "Unidad" }, { id: "cant", name: "Cant." }, { id: "estado", name: "Conservación" }, { id: "total", name: "Total" }],
    rows: [
      { id: "o1", cells: { n: cell("1"), tipo: cell("O.A."), desc: cell("."), unidad: cell("Pieza"), cant: cell("10"), estado: cell("Nuevo"), total: reads("o1", "cant") } },
      { id: "o2", cells: { n: cell("2"), tipo: cell("O.B."), desc: cell("....."), unidad: cell("m²"), cant: cell("."), estado: cell("Bueno"), total: reads("o2", "cant") } },
      { id: "o3", cells: { n: cell("3"), tipo: cell("Bodega ficticia"), desc: cell("Barda de 30 m"), unidad: cell("3 lotes"), cant: cell("1 "), estado: cell("Normal"), total: cell("") } },
    ],
  };
  const grades = {
    id: "tbl-calificacion", title: "CALIFICACIÓN", version: 2, enabled: true,
    columns: [{ id: "equipo", name: "Equipo" }, { id: "g8", name: "8" }, { id: "g9", name: "9" }, { id: "obs", name: "Observaciones" }],
    rows: [
      { id: "g-motor", cells: { equipo: cell("MOTOR"), g8: cell(""), g9: cell("X"), obs: cell(".") } },
      { id: "g-chasis", cells: { equipo: cell("CHASIS"), g8: cell("x"), g9: cell(""), obs: cell("XX") } },
    ],
    schema: { zones: [], notes: [{ text: "CALIFICACIÓN FICTICIA: 8 (BUENA).", position: "bottom" }] },
  };
  const legacy = { id: "tbl-lados", title: "LADOS", columns: ["Lado", "Unidad", "Metros"], rows: [["Norte", "m", "12.50"], ["Sur", ".", "..."]], enabled: true };
  const [caratula] = baseTemplateSections("EQUIPO_MAQUINARIA", undefined, undefined, null);
  return {
    ...caratula, id: "datos", title: "DATOS",
    blocks: [{
      ...caratula.blocks[1], id: "ficha", apartados: [], images: [],
      concepts: [
        { id: "c-marca", label: "Marca", value: "..........", type: "text", enabled: true },
        { id: "c-modelo", label: "Modelo", value: "Modelo ficticio 3000", type: "text", enabled: true },
        { id: "c-nota", label: "Observaciones", value: "…", type: "longText", enabled: true },
        { id: "c-largo", label: "Descripción", value: "Texto largo ficticio", type: "longText", enabled: true },
        { id: "c-fecha", label: "Fecha", value: ".", type: "date", enabled: true },
        { id: "c-peso", label: "Peso", value: ".", type: "number", enabled: true },
        { id: "c-leyenda", label: "Nuevo concepto", value: "<b><i>•Bitácora de pruebas del equipo</i></b>", type: "paragraph", enabled: true },
        { id: "c-cifra", label: "", value: "Vida útil de 30 años", type: "paragraph", enabled: true },
        { id: "c-relato", label: "", value: `El equipo ficticio ${"se describe con detalle ".repeat(6)}aquí.`, type: "paragraph", enabled: true },
        { id: "c-leido", label: "Horas", value: ".", type: "text", enabled: true },
        { id: "c-doble", label: "Doble", value: "", type: "number", enabled: true, formula: { expression: { type: "operand", operand: { type: "concept", conceptId: "c-leido" } } } },
      ],
      tables: [works, grades, legacy] as unknown as Block["tables"],
    }],
  } as AppSection;
}

const valuesOf = (section: AppSection) => Object.fromEntries(section.blocks[0].concepts.map((concept) => [concept.id, concept.value]));
const gridOf = (table: Block["tables"][number]) => (table.rows as unknown as Array<{ cells: Record<string, { kind: string; value?: string }> } | string[]>)
  .map((row) => (Array.isArray(row) ? row : Object.values(row.cells).map((cell) => (cell.kind === "formula" ? "=" : cell.value ?? ""))));

test("a base template keeps the filler of dots, the short legends and what classifies a row; figures and sample values go", () => {
  const [structure] = emptied([templateWithFiller()]);
  assert.deepEqual(valuesOf(structure), {
    "c-marca": "..........", "c-modelo": "", "c-nota": "…", "c-largo": "",
    // Dots where a date or a number is written are not kept, nor the ones a formula reads (#VALOR!).
    "c-fecha": "", "c-peso": "", "c-leido": "", "c-doble": "",
    "c-leyenda": "<b><i>•Bitácora de pruebas del equipo</i></b>",
    // A paragraph with a figure, or a long one, may be about one asset: emptied.
    "c-cifra": "", "c-relato": "",
  });
  const [works, grades, legacy] = structure.blocks[0].tables;
  assert.deepEqual(gridOf(works), [
    ["1", "O.A.", ".", "Pieza", "", "", "="],
    // The dot in «Cant.» is read by the row's formula: not kept.
    ["2", "O.B.", ".....", "m²", "", "", "="],
    ["3", "", "", "", "", "", ""],
  ]);
  assert.deepEqual(gridOf(grades), [["MOTOR", "", "", "."], ["CHASIS", "", "", ""]], "the marks are sample values");
  assert.equal((grades.schema as { notes?: unknown }).notes, undefined, "and so is the note");
  assert.deepEqual(gridOf(legacy), [["Norte", "m", ""], ["Sur", ".", "..."]]);
  assert.deepEqual(contentOf([structure]), []);
  assert.deepEqual(emptied([structure]), [structure], "emptying it again changes nothing");
  assert.ok(!/ficti|30|12\.50|Nuevo|Bueno|Normal/.test(JSON.stringify([valuesOf(structure), structure.blocks[0].tables.map(gridOf)])), "no sample value stays");
});

test("the marks «X» and the notes of a table stay only by the operator's decision, written in the export file", () => {
  const source = [templateWithFiller()];
  const grades = (sections: AppSection[]) => sections[0].blocks[0].tables[1];
  for (const [sample, marks, notes] of [
    [{ marks: true, notes: false }, [["MOTOR", "", "X", "."], ["CHASIS", "x", "", ""]], undefined],
    [{ marks: false, notes: true }, [["MOTOR", "", "", "."], ["CHASIS", "", "", ""]], [{ text: "CALIFICACIÓN FICTICIA: 8 (BUENA).", position: "bottom" }]],
  ] as const) {
    const structure = emptied(source, sample);
    assert.deepEqual(gridOf(grades(structure)), marks);
    assert.deepEqual((grades(structure).schema as { notes?: unknown }).notes, notes);
    assert.deepEqual(emptied(structure, sample), structure);
    assert.deepEqual(contentOf(structure, sample), []);
    assert.notDeepEqual(contentOf(structure), [], "told as content by a file that does not record the decision");
  }
  // The file says it, and loading it obeys: the same structure without the decision loses them.
  const kept = emptied(source, EVERY_SAMPLE_VALUE);
  const file = (valoresDeMuestra?: object) => ({ exportacion: 1, ...(valoresDeMuestra ? { valoresDeMuestra } : {}), plantilla: { format: 1, includeData: false, includeImages: false, sections: kept } });
  assert.deepEqual(sampleValuesOf(file({ marcas: true, notas: true })), EVERY_SAMPLE_VALUE);
  assert.deepEqual(storedBaseTemplateSections(file({ marcas: true, notas: true })), kept);
  assert.deepEqual(storedBaseTemplateSections(file()), emptied(source));
  assert.deepEqual(storedBaseTemplateSections(file({ marcas: "sí", notas: 1 })), emptied(source), "only an explicit true");
});

test("what a base template keeps written reaches the new valuation's first save, and a template of the firm saved without data keeps none of it", () => {
  const structure = emptied([templateWithFiller()], EVERY_SAMPLE_VALUE);
  // The first save strips every value and cell, as for any template, and puts back what the base template kept.
  const stripped = stripClientDataFromSections(structure, { includeImages: true, valuationTexts: [] });
  assert.equal(valuesOf(stripped[0])["c-marca"], "");
  const started = withKeptTexts(structure, stripped, EVERY_SAMPLE_VALUE);
  assert.deepEqual(valuesOf(started[0]), valuesOf(structure[0]));
  assert.deepEqual(started[0].blocks[0].tables.map(gridOf), structure[0].blocks[0].tables.map(gridOf));
  assert.deepEqual((started[0].blocks[0].tables[1].schema as { notes?: unknown }).notes, [{ text: "CALIFICACIÓN FICTICIA: 8 (BUENA).", position: "bottom" }]);
  // A firm's own template saved «sin datos» is not a base template: dots, units and marks are data of its valuation.
  const own = buildDocumentTemplate([templateWithFiller()], { includeImages: false, includeData: false });
  const text = JSON.stringify([own.sections[0].blocks[0].tables.map(gridOf), valuesOf(own.sections[0])]);
  assert.ok(!text.includes("..........") && !text.includes("Pieza") && !text.includes("O.A.") && !text.includes("\"X\""), text);
});

test("in a table the cost approach captures, a base template keeps the reference, the type and the unit, and no dot that would be captured", () => {
  const cell = (value: string) => ({ kind: "value", value });
  const installations = {
    id: "tbl-instalaciones", title: "INSTALACIONES (E.A., O.C.)", version: 2, enabled: true, schema: { zones: [], capture: { kind: "installations" } },
    columns: [{ id: "numero", name: "#" }, { id: "tipo", name: "Tipo" }, { id: "descripcion", name: "Descripción" }, { id: "unidad", name: "Unidad" }, { id: "cantidad", name: "Cant." }, { id: "edad", name: "Edad" }, { id: "mantenimiento", name: "Mantenimiento" }, { id: "propia", name: "Notas" }],
    rows: [{ id: "i1", cells: { numero: cell("1"), tipo: cell("E.A."), descripcion: cell("."), unidad: cell("Pieza"), cantidad: cell("1"), edad: cell("."), mantenimiento: cell("Bueno"), propia: cell(".") } }],
  };
  const [caratula] = baseTemplateSections("TERRENO_URBANO_CONSTRUCCION", undefined, undefined, null);
  const section = { ...caratula, id: "construccion", title: "CONSTRUCCIÓN", blocks: [{ ...caratula.blocks[1], id: "obras", concepts: [], apartados: [], images: [], tables: [installations] as unknown as Block["tables"] }] } as AppSection;
  const [structure] = emptied([section]);
  assert.deepEqual(gridOf(structure.blocks[0].tables[0]), [["1", "E.A.", "", "Pieza", "", "", "", "."]]);
  assert.deepEqual(emptied([structure]), [structure]);
});
