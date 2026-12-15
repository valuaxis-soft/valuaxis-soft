/**
 * Álvaro, 15 Dec 2026: «en los títulos de secciones y bloques, así como en
 * los recuadros de valor» the software refuses to value intangibles too. A
 * title is read narrower than the name of a concluded value: «Marca y modelo»
 * is a heading of any machinery valuation, and only a title that values the
 * trademark is refused. What a document already had is let through.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { initialSectionsFor } from "../src/features/valuations/components/workspace/model/initial-hydration";
import type { AppSection } from "../src/features/valuations/model";
import { valuationSectionRegistry } from "../src/features/valuations/sections/section-registry";
import { baseTemplateSections, storedBaseTemplateFiles, storedBaseTemplateSections } from "../src/features/valuations/services/base-template-document";
import { BASE_TEMPLATE_KEYS } from "../src/features/valuations/services/base-templates";
import {
  INTANGIBLE_REFUSAL_MESSAGE,
  documentTitles,
  mentionsIntangibleValuation,
  mentionsIntangibles,
  newIntangibleTitle,
  titleRefusal,
  withIntangibleTitlesRefused,
} from "../src/features/valuations/services/intangible-labels";

const UNEQUIVOCAL = [
  "Activos intangibles", "INTANGIBLE", "Negocio en marcha", "NEGOCIOS EN MARCHA", "Valor de la empresa", "Valor de empresas", "Valuación de empresas", "VALUACIÓN DE LA EMPRESA", "Avalúo del negocio", "Valoración de negocios",
  "Valor del negocio", "Goodwill", "Good will", "Crédito mercantil", "Plusvalía mercantil", "Derechos de autor",
  "Secreto industrial", "Cartera de clientes", "Acuerdo de no competencia", "Nombre de dominio",
];

const VALUED = [
  "Valor de la marca", "VALOR DE MARCA", "Valor de las marcas", "Valor de una marca", "Valor de su marca", "Valor comercial de la marca",
  "Valor de mercado de las patentes", "Valuación de marca", "Valuación de la franquicia", "Avalúo de la marca", "Avalúo de marca",
  "Valor de la patente", "Valor de la franquicia", "Valor de la concesión", "Valor del software", "Valor del nombre comercial",
  "Valores de marcas y patentes", "CONCLUSIÓN DEL VALOR  DE LA MARCA",
];

/** Ordinary headings of a valuation of tangible goods: an ambiguous word alone, or not as what is valued. */
const HEADINGS = [
  "Marca y modelo", "MARCA DEL EQUIPO", "Marca", "Marcas y modelos", "Valor por marca y modelo", "Valor del equipo de marca Caterpillar",
  "Equipo de cómputo y software", "Software instalado", "Concesión", "Título de concesión", "Patente del vehículo", "Franquicia",
  "Nombre comercial", "Nombre comercial del equipo", "Valor del terreno", "Valor físico", "Valor de mercado", "Valor comercial",
  "Marcador", "Marcos y ventanas", "Empresa valuadora", "Negocio colindante",
];

test("a title or a name of a box: the unequivocal words, and an ambiguous one only as what is valued", () => {
  for (const name of [...UNEQUIVOCAL, ...VALUED]) {
    assert.equal(mentionsIntangibleValuation(name), true, name);
    assert.equal(titleRefusal(name), INTANGIBLE_REFUSAL_MESSAGE, name);
  }
  for (const name of HEADINGS) {
    assert.equal(mentionsIntangibleValuation(name), false, name);
    assert.equal(titleRefusal(name), null, name);
  }
});

test("the name of a concluded value keeps the whole list: there an ambiguous word alone is refused, as since 24 Nov 2026", () => {
  for (const name of [...UNEQUIVOCAL, ...VALUED, "Marca y modelo", "MARCA DEL EQUIPO", "Software", "Concesión", "Patente", "Franquicia", "Nombre comercial"]) {
    assert.equal(mentionsIntangibles(name), true, name);
  }
  for (const name of ["Valor del terreno", "Valor físico", "Marcador", "Marcos y ventanas"]) assert.equal(mentionsIntangibles(name), false, name);
});

test("no title of the system is refused: the registry, a new valuation and the two base templates", () => {
  const documents: Array<[string, AppSection[]]> = [
    ["a new valuation", initialSectionsFor(null)],
    ...BASE_TEMPLATE_KEYS.flatMap((key): Array<[string, AppSection[]]> => {
      const stored = storedBaseTemplateSections(storedBaseTemplateFiles[key]);
      assert.ok(stored?.length, `the stored file of ${key}`);
      return [[`${key} (stored)`, stored], [`${key} (system)`, baseTemplateSections(key, undefined, undefined, null)]];
    }),
  ];
  for (const definition of valuationSectionRegistry) assert.equal(titleRefusal(definition.label), null, definition.label);
  for (const [name, sections] of documents) {
    const titles = documentTitles(sections);
    assert.ok(titles.length > 10, `${name} has titles to read`);
    assert.deepEqual(titles.filter(mentionsIntangibleValuation), [], name);
    assert.equal(newIntangibleTitle(sections, []), null, name);
    // The labels of their sections and the titles of their tables too, though only the titles are checked.
    const others = sections.flatMap((section) => [section.label, ...section.blocks.flatMap((block) => [block, ...block.apartados].flatMap((part) => part.tables.map((table) => table.title)))]);
    assert.deepEqual(others.filter(mentionsIntangibleValuation), [], name);
  }
});

const boxes = (labels: Record<string, string>, own: string[] = []) => ({
  boxLabels: labels,
  boxRows: { "recuadro-1": { extra: own.map((label, index) => ({ id: `propio-${index + 1}`, label, value: "" })) } },
});

const table = (id: string, layout: ReturnType<typeof boxes>, generated = false) => ({
  id, title: "", columns: [], rows: [], version: 2,
  schema: generated ? { zones: [], generated: { layout } } : { zones: [], ownBoxes: layout },
});

type Doc = Array<{ id: string; title: string; blocks: Array<{ id: string; title: string; tables: ReturnType<typeof table>[]; apartados: Array<{ id: string; title: string; tables: ReturnType<typeof table>[] }> }> }>;

const document = (names: { section?: string; block?: string; part?: string; label?: string; own?: string } = {}): Doc => [{
  id: "seccion-1",
  title: names.section ?? "DESCRIPCIÓN DEL EQUIPO",
  blocks: [{
    id: "b1",
    title: names.block ?? "MARCA Y MODELO",
    tables: [table("t1", boxes({ "total.caption": names.label ?? "Valor del terreno" }, [names.own ?? "Valor físico"]))],
    apartados: [{ id: "a1", title: names.part ?? "CARACTERÍSTICAS", tables: [table("t2", boxes({ "fisico.0": "Valor neto de reposición" }), true)] }],
  }],
}];

test("the titles of a document: sections, blocks, subbloques and what was written in the boxes of its tables", () => {
  assert.deepEqual(documentTitles(document()), ["DESCRIPCIÓN DEL EQUIPO", "MARCA Y MODELO", "Valor del terreno", "Valor físico", "CARACTERÍSTICAS", "Valor neto de reposición"]);
  // The saved payload names its subbloques `subBlocks`; concepts, cells and table titles are not titles.
  const payload = [{ id: "s", title: "S", blocks: [{ id: "b", title: "B", concepts: [{ label: "Valor de la marca" }], tables: [{ id: "t", title: "Valor de la marca", rows: [["Intangibles"]] }], subBlocks: [{ id: "a", title: "A" }] }] }];
  assert.deepEqual(documentTitles(payload), ["S", "B", "A"]);
  assert.equal(newIntangibleTitle(payload, []), null);
});

test("the save refuses a title that is new to the document and lets through the ones it had", () => {
  for (const names of [{ section: "Negocio en marcha" }, { block: "VALOR DE LA MARCA" }, { part: "Goodwill" }, { label: "Valor de intangibles" }, { own: "Crédito mercantil" }]) {
    const [name] = Object.values(names);
    assert.equal(newIntangibleTitle(document(names), []), name, name);
    assert.equal(newIntangibleTitle(document(names), documentTitles(document())), name, name);
    // It was there already, however it was written: it keeps saving.
    assert.equal(newIntangibleTitle(document(names), documentTitles(document(names))), null, name);
    assert.equal(newIntangibleTitle(document(names), [` ${name.toLowerCase().replace(/ /g, "  ")} `]), null, name);
  }
  assert.equal(newIntangibleTitle(document(), []), null);
});

test("the editor's net: a refused title goes back to what it was, whatever wrote it, and the rest of the change is kept", () => {
  const before = document();
  assert.deepEqual(withIntangibleTitlesRefused(before, before, "NUEVA SECCIÓN"), { sections: before, refused: false });
  const allowed = document({ block: "MARCA DEL EQUIPO", label: "Valor del terreno y construcciones" });
  assert.equal(withIntangibleTitlesRefused(before, allowed, "NUEVA SECCIÓN").sections, allowed);

  const written = document({ section: "VALOR DE LA MARCA", block: "NEGOCIO EN MARCHA", part: "INTANGIBLES", label: "Valor de intangibles", own: "Goodwill" });
  written[0].blocks[0].apartados[0].tables[0] = table("t2", boxes({ "fisico.0": "Valor de la patente", "fisico.1": "Valor de reposición" }), true);
  const { sections, refused } = withIntangibleTitlesRefused(before, written, "NUEVA SECCIÓN");
  assert.equal(refused, true);
  assert.deepEqual(documentTitles(sections), [...documentTitles(before), "Valor de reposición"]);
  assert.deepEqual(sections[0].blocks[0].apartados[0].tables[0].schema.generated?.layout.boxLabels, { "fisico.0": "Valor neto de reposición", "fisico.1": "Valor de reposición" });

  // New content with such a title comes without it: a pasted block, a new section, a new row of a box.
  const pasted: Doc = [
    { ...before[0], blocks: [...before[0].blocks, { id: "b2", title: "VALOR DE LA FRANQUICIA", tables: [table("t3", boxes({ "x.caption": "Valor del negocio" }, ["Intangibles"]))], apartados: [] }] },
    { id: "seccion-2", title: "NEGOCIO EN MARCHA", blocks: [] },
  ];
  const kept = withIntangibleTitlesRefused(before, pasted, "NUEVA SECCIÓN");
  assert.equal(kept.refused, true);
  assert.equal(kept.sections[0].blocks[0], before[0].blocks[0], "what did not change is the same object");
  assert.equal(kept.sections[0].blocks[1].title, "");
  assert.deepEqual(kept.sections[0].blocks[1].tables[0].schema.ownBoxes, { boxLabels: {}, boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "", value: "" }] } } });
  assert.equal(kept.sections[1].title, "NUEVA SECCIÓN");
});

test("a document that already had such a title keeps it through any other change, and takes none more", () => {
  const before = document({ block: "VALOR DE LA MARCA", own: "Goodwill" });
  // Another title changes; the block moves to a new section; its title is written again as it was.
  const edited = document({ block: "VALOR DE LA MARCA", own: "Goodwill", part: "OBSERVACIONES" });
  assert.equal(withIntangibleTitlesRefused(before, edited, "NUEVA SECCIÓN").sections, edited);
  const moved: Doc = [{ ...before[0], blocks: [] }, { id: "seccion-2", title: "ANEXO", blocks: [{ ...before[0].blocks[0], id: "copia" }] }];
  assert.equal(withIntangibleTitlesRefused(before, moved, "NUEVA SECCIÓN").sections, moved);
  // Another one is new, and goes back.
  const more = document({ block: "VALOR DE LA MARCA", own: "Goodwill", part: "VALOR DE LA PATENTE" });
  const result = withIntangibleTitlesRefused(before, more, "NUEVA SECCIÓN");
  assert.equal(result.refused, true);
  assert.equal(result.sections[0].blocks[0].apartados[0].title, "CARACTERÍSTICAS");
  assert.equal(result.sections[0].blocks[0].title, "VALOR DE LA MARCA");
});
